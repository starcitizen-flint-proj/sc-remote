> 类型：权威契约说明
> 权威范围：浏览器 ↔ 服务端 JSON 契约的通用语义、缺失与清除规则、单位/时间/序列化、版本与重连规则、场景扩展字段与本地化约定
> 失效条件：契约版本、字段语义或序列化规则变化时
> 最后修改：2026-12-28

# 浏览器契约

首版消息 schema 位于 [`v1/messages.schema.json`](v1/messages.schema.json)，示例位于 [`v1/examples/`](v1/examples/)；
预设 schema 位于 [`presets/v1/preset.schema.json`](presets/v1/preset.schema.json)，示例位于 [`presets/v1/examples/`](presets/v1/examples/)。
Source/Replay 帧格式由后续阶段文档定义，不在本文重复。

## 1. 消息信封

- 每条消息都是 JSON object，`schema_version` 固定为整数 `1`，`type` 为消息类型。
- 浏览器遇到未知 `schema_version` 或未知 `type` 时不得猜测字段含义，应提示并停止应用状态增量。
- 消息类型：`pair.request`、`pair.pending`、`pair.result`、`session.state`、`snapshot.request`、`snapshot`、`delta`、`context.changed`、`action.command`、`action.result`、`error`。
- 契约字段严格（schema 中 `additionalProperties: false`）；新增必填或改变语义必须升 `schema_version`。
- 完整校验入口为 [Python `validate_message`](../server/src/sc_remote/contracts.py) 和 [浏览器 `isContractMessage`](../web/src/validation.ts)。其他实现应启用 `date-time`、`uint64-decimal`、`int64-decimal` 格式检查，并在 Schema 校验后检查版本差和会话时间顺序。仅按 Draft 2020-12 默认配置读取 Schema 可能会忽略 `format`。

## 2. 身份与版本

| 标识 | 含义 | 变化规则 |
| --- | --- | --- |
| `game_connection_id` | 一次游戏 gRPC 连接 | 每次新建游戏连接都生成新值；断线重连即更换 |
| `state_version` | 该游戏连接内规范化状态的版本 | 从 1 开始，每次状态实际变化加 1；新游戏连接重新从 1 开始。`base_version` 和 `state_version` 上限均为 `9007199254740991` |
| 浏览器会话 | `HttpOnly` Cookie 对应的服务端会话 | 会话标识不进入契约消息、URL、日志或录制；配对获准时及 `session.state` 中仅传递会话摘要 |
| `pairing_id` / `request_id` | 幂等与关联句柄 | 非认证凭据，不写入日志；日志/审计只能引用脱敏后的客户端标识 |

- `snapshot` 建立 `(game_connection_id, state_version)` 基准并整体替换浏览器本地状态。
- `delta` 只能在 `game_connection_id` 相同且 `base_version == 当前版本` 且 `state_version == base_version + 1` 时应用。
- 合帧导致版本跳号时，发送最新完整快照。
- 连接标识变化、版本不连续、尚无基准快照或状态消息校验失败时，保留原状态、连接标识和版本，通过 `snapshot.request` 请求新快照。等待期间拒绝所有增量，包括与旧版本连续的增量；只有合法快照才能恢复更新。
- 上下文事件 `context.changed` 只描述场景，不携带动作触发能力；动作结果按 `request_id` 对应到发起客户端。

## 3. 缺失、显式清除与增量

- `snapshot.state` 中**缺失字段表示未知或不适用**，不得用零值、空字符串或空对象补齐。
- `delta.changes` 中：
  - **省略的字段表示未变化**；
  - 普通 object 表示对其子字段做递归合并；
  - `{"$clear": true}` 只能独立出现，表示删除可选字段或可选子树；`frame` 及其必填字段 `received_at`、`duplicate`、`stale` 禁止清除；
  - 路径及值类型与 `snapshot.state` 一致，标量整体替换。每层变更对象均须非空；v1 未定义数组字段；
  - 任何以 `$` 开头的业务字段名保留给契约，规范化状态中禁止使用。
- 清除不存在的路径按无操作处理（幂等），不创建空的父对象。浏览器先校验增量，再合并到状态副本；副本通过 `normalizedState` 校验后，才一起提交状态和版本。
- `delta` 不携带 `null` 作为清除值；状态中也不使用 `null`。

## 4. 单位、时间与序列化

- JSON 必须为 UTF-8，禁止 `NaN`、`±Infinity`；数值必须有限，负零归一化为 `0`。
- 时间戳统一为 UTC、毫秒精度、带 `Z` 后缀的字符串：`YYYY-MM-DDTHH:MM:SS.mmmZ`，必须对应真实日期和时间。
- `frame.sequence` 是 `uint64`（0 到 2⁶⁴−1），`frame.game_time_unix_ms` 是 `int64`（−2⁶³ 到 2⁶³−1）。两者均传 **ASCII 十进制字符串**，禁止前导零、正号和 `-0`。`schema_version`、`state_version`、`base_version`、`hold_ms`、`priority` 用 JSON number。
- 原始协议单位直接沿用并在字段名中体现，不做显示层换算：`speed` 为 m/s，`altitude`/`radar_altitude` 为米，`heading` 为度，`hydrogen_fuel`/`quantum_fuel`/`health`/`boost.*` 为 0..1 比例（或原协议单位），`heart_rate` 为次/分；显示单位换算属于组件层。
- 颜色/枚举：已知枚举为原协议字符串名称；未知枚举保留其原始整数值，不得回落到 `UNSPECIFIED` 的显示文本。

## 5. 规范化状态的重复帧与 STALE

- `frame.sequence` 优先按 `header.sequence` 判断重复帧（相同值视为同一帧重发）；没有 `header.sequence` 时按除 `game.debug` 外的子帧内容判断。
- `frame.duplicate` 表示当前帧与上一帧是同一帧。
- `frame.stale` 仅在 `game.state == GAME_STATE_IN_GAME` 且菜单未打开时统计：同一帧身份持续达到 5 秒置为 `true`；新帧或离开游戏/打开菜单即清除。
- 重复帧不把缺失字段补零；状态版本只在规范化状态实际变化时递增。

## 6. 配对、会话与动作语义

- 配对流程：`pair.request` → `pair.pending`（六位核对码 + 过期时间）→ `pair.result`；只有 `approved` 携带权限与 `session` 摘要。
- 获准配对时 `permission` 必须等于 `session.permission`，且 `session.state` 必须为 `active`。所有会话摘要的 `expires_at` 都必须晚于 `issued_at`。`active` 不带 `reason`；失效原因可省略，提供时 `expired` 只允许 `expired`，`revoked` 只允许 `host_revoked`、`server_restart` 或 `lan_disabled`。
- 默认权限为 `viewer`；`controller` 需玩家在游戏机本机管理入口显式授予。权限与失效通过 `session.state` 下发，失效后服务端停止推送并断开连接。
- 动作命令 `action.command` 必须来自玩家明确操作；`hold_ms` 为游戏按压释放时长（1..10000 ms），危险动作确认由浏览器交互层单独处理。
- `action.result.outcome` 映射：`ok` / `unknown_action` / `map_inactive` / `rate_limited` / `failed` / `hold_not_allowed` / `filtered` 对应游戏业务状态；`result_unknown` 表示已发出但无法确认结果，任何一方不得自动重发；`rejected` 表示 Action Guard 在调用前拒绝（`error.code` 说明原因）。
- `ok` 禁止携带 `error`，`rejected` 必须携带 `error`。其余结果可省略 `error`，提供时 `error.code` 必须符合 [Schema 的 `actionResult` 分支](v1/messages.schema.json)，例如 `result_unknown` 对应 `action_result_unknown`。
- `message` 与 `error.message` 不得包含口令、会话标识或核对码。

## 7. 示例与 Phase 0 一致性样本

- [`v1/examples/`](v1/examples/) 为每种消息提供一份合成示例。
- [跨语言校验用例](../tests/fixtures/v1-message-cases.json) 用 `fields` 覆盖指定示例的顶层字段，Python 与浏览器均按 `valid` 校验接受或拒绝的结果。
- [`v1/examples/source-frames.jsonl`](v1/examples/source-frames.jsonl) 与 [`v1/examples/phase0-expected.json`](v1/examples/phase0-expected.json) 是 Phase 0 共享样本：Python 侧依次用 Mock 与 JSONL 回放得到同一组 `messages` 与 `final_state`，浏览器状态 Store 消费同一组消息得到相同终态。

## 8. 预设 schema

- 预设是浏览器本地保存、导出、导入的版本化 JSON 文件；首版为 `schema_version: 1`，由 [`presets/v1/preset.schema.json`](presets/v1/preset.schema.json) 校验。
- 预设只描述名称、可选绑定上下文、网格布局、组件实例（`id`、`component`、`component_version`、`config`、`binding.path`、可选 `action`），不包含可执行代码；动作只以声明式绑定表达，不能嵌入脚本。
- 预设 schema 校验通过后，浏览器还会检查组件实例 `id` 唯一，并由组件注册表按 manifest 校验各自 `config` 与 `action`；未注册组件或非法配置显示占位与提示，不让整个预设失败。
- 首版内置显示组件：`value_text`、`progress_bar`、`status_indicator`、`boolean_indicator`（均为 `component_version: 1`），均为只读组件，禁止绑定动作；示例见 [`presets/v1/examples/default.json`](presets/v1/examples/default.json)。
- 首版内置显式交互组件：`action_button`（`component_version: 1`），必须绑定 `action`；示例见 [`presets/v1/examples/action-buttons.json`](presets/v1/examples/action-buttons.json)。
- 动作绑定 `action`：
  - `action_name`：引擎动作 ID，格式同消息契约 `actionName`，运行时由服务端实时白名单最终校验；
  - `mode: "tap"`：第二下确认后发送不带 `hold_ms` 的动作命令；`confirm_window_ms` 缺省 0（不启用保护盖）；
  - `mode: "hold"`：必须提供 `hold_ms`（1..10000），第二下确认后发送该 `hold_ms`；`confirm_window_ms` 缺省 3000；
  - **保护盖确认**：`confirm_window_ms > 0` 时首次点击只进入确认状态，不发送动作；在窗口内第二次明确点击才发送一次；超时只取消、绝不自动触发；降权、会话失效、断线、组件卸载均取消确认。
  - 浏览器端 5 秒未收到结果或发送中连接断开时标记 `result_unknown`，不自动重发；新的明确操作使用新的 `request_id`。
- 未知 `schema_version` 在导入时明确拒绝；后续版本迁移在浏览器预设模块中按版本逐步实现。

## 9. 契约详情缓存（`tracked_contract`）

- 规范化状态 `actor.state.tracked_contract` 表示上游 `ActorState.tracked_contract`：
  - `revision`：最近一帧观察到的修订号（uint32）；
  - `details`：最近一次收到的契约详情（可能属于旧修订）；
  - `details_revision`：`details` 对应的修订号，尚无详情时省略；
  - `pending`：`true` 表示当前 `revision` 的详情尚未到达，此时保留旧 `details`/`details_revision` 供区分新旧；详情到达后更新为当前修订并置 `false`；
  - 同一修订后续帧缺少 `details` 时沿用已缓存详情，不重复标记 `pending`；
  - 帧中不再出现 `tracked_contract` 时显式清除 `actor.state`。
- `contract_details` 字段：`contract_id`、`title`、`giver_name`、可选 `current_objective.text`、`objectives_completed`、`objectives_total`、可选 `ends_at_unix_ms`（int64 十进制字符串）；缺失字段保持缺失。
- 增量 schema 对 `actor.state.tracked_contract` 提供字段级变更与 `$clear` 支持；契约修订切换与详情到达均按快照/增量版本规则下发。

## 10. 场景扩展字段（A1–A6）

以下可选字段用于 Phase 2 上下文与跟随载具主题；只新增可选字段，`schema_version` 保持 `1`，旧快照与增量仍合法。

| 规范化路径 | 形态 | 语义与清除规则 |
| --- | --- | --- |
| `vehicle.manufacturer` | string | 上游本地化的厂商显示名；空串按无厂商省略，不写 `""`；字段消失时 `$clear` |
| `vehicle.master_mode` | 可选对象 `{mode?, spooled?}` | `mode` 为协议枚举名或未知整数，`spooled` 为布尔；子字段缺失保持缺失；整块消失时 `$clear` |
| `vehicle.quantum_travel` | 可选对象 `{state?, spool_ratio?, calibration_ratio?, destination?, eta_seconds?, remaining_distance_m?}` | `destination` 为 `{id?, display_name?}`；可选子字段消失时各自 `$clear`；整块消失时 `$clear` |
| `actor.state.locomotion` | enum | 协议枚举名或未知整数；字段缺失保持缺失；字段消失时 `$clear` |
| `actor.state.operator_mode` | enum | 协议枚举名或未知整数；字段缺失保持缺失；字段消失时 `$clear` |
| `turret`（顶层） | 可选对象 `{light_amplification?}` | 仅在上游 `TurretFrame` 子帧存在时出现；子帧消失时 `$clear` |

- 枚举与数值清理沿用第 4 节；子帧或整块消失由增量生成器统一产生 `$clear`，不新建清除机制。
- `crew_role`、`seat_name`、`weapons`、`events`、`power`、`shields` 等其它字段不在此列，后续按需扩展。

## 11. 本地化与显示文本

- 规范化状态与契约不保存界面文案；枚举只使用协议名或未知整数，由浏览器展示层映射为当前界面语言的文本。
- 逻辑判断只使用稳定标识与枚举（如 `destination.id`、`contract_id`、协议枚举名）；游戏提供的本地化文本（`manufacturer`、`display_name`、`title`、`giver_name`、`current_objective.text` 等）仅作展示透传，其语言跟随游戏客户端而非浏览器。
- `vehicle.manufacturer` 不是厂商稳定键：跟随载具主题按厂商多语言别名集合匹配，未知时回退指定主题或 `DEFAULT`；新增语言只扩别名表，不改契约。
- 本地化显示文本变化按普通字符串增量处理（例如 `destination.display_name` 改变不影响以 `id` 为准的业务判断）。
- 浏览器自有界面文本默认中文，后续按消息键提供英文等语言；用户输入文本原样保存。

## 12. 主题目录 HTTP 接口

- `GET /api/themes` 位于面板应用，要求有效面板会话 Cookie（`sc_remote_session`）；`Viewer` 与 `Controller` 均可读取，未配对或会话失效返回 `401` 错误消息（`code: "unauthenticated"`）。
- 响应带 `Cache-Control: no-store`，内容为服务端启动时加载的内存主题目录：

```json
{
  "default": "DEFAULT",
  "themes": [
    {
      "id": "AEGS",
      "slots": {
        "Base": "#6cb8c7",
        "...": "其余 16 个槽位"
      },
      "manufacturer": {
        "code": "AEGS",
        "name_zh": "圣盾动力",
        "name_en": "Aegis Dynamics"
      },
      "source": "builtin"
    }
  ],
  "manufacturer_themes": {
    "AEGS": "AEGS"
  }
}
```

- `themes` 始终包含 `DEFAULT` 与全部当前生效主题（含用户新增）；每个主题的 `slots` 为完整 17 个槽位 `name → #rrggbb`；`source` 为 `builtin` 或 `user`；只有厂商主题带 `manufacturer`。
- `manufacturer_themes` 为内置厂商码到当前生效四字母主题 ID 的映射；独立自定义主题不进入该映射。
- 主题选择模式（跟随厂商 / 指定主题）与指定主题保存在浏览器本地，不写入本接口或 WebSocket 契约。

## 13. 上下文事件语义（`context.changed`）

- 上下文由服务端 Context Engine 根据规范化状态推导；浏览器只消费事件并做“上下文 → 预设”映射，不重复解析遥测字段。上下文只描述场景，不携带动作触发能力。
- 同一帧内先下发 `snapshot` / `delta`，再下发 `context.changed`；`state_version` 取该帧规范化后的当前版本（无状态变化的帧沿用当前版本），`occurred_at` 使用该帧 `received_at`；防抖与最小保持同样按帧 `received_at` 计时，不使用墙钟，回放与 Mock 可重现。
- 每帧取匹配规则中优先级最高的目标（同优先级按注册顺序）；无候选时保持当前上下文且不产生事件；连接断开清空当前上下文、挂起栈与计时器且不发事件，新连接首帧重新以 `initial` 建立。
- 从当前上下文切换到不同目标需同时满足：目标连续保持其 `enter_debounce_ms`，且当前上下文已满足 `min_hold_ms`（或目标规则声明可越过最小保持）。目标中途消失则清空待定计时。
- `reason` 取值语义：
  - `initial`：连接内首次建立上下文，或向新订阅者补发当前上下文；
  - `priority`：目标优先级高于当前上下文时的抢占，当前上下文压入挂起栈；
  - `restored`：目标等于挂起栈顶，恢复此前被抢占的上下文并出栈；
  - `entered`：其它正常切换，清空挂起栈；
  - `debounced`：v1 保留枚举值，服务端不产出。
- 新订阅（首次连接、重连或刷新复用会话）：服务端先下发完整快照；若已有当前上下文，紧接只向该订阅者补发一条 `reason: "initial"` 的 `context.changed`，不带 `previous_context_id`，`state_version` 与 `occurred_at` 取快照的状态版本与 `sent_at`；不广播给其他客户端。
- 首批内置上下文 ID 与优先级见 [`../docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md) 第 3.3 节；具体判定与阈值由服务端配置维护，不开放用户自定义规则 DSL。
