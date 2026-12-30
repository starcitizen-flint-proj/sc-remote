> 类型：权威契约说明
> 权威范围：浏览器 ↔ 服务端 JSON 契约的通用语义、缺失与清除规则、单位/时间/序列化、版本与重连规则、描述符派生状态树、事件通道与本地化约定
> 失效条件：契约版本、字段语义或序列化规则变化时
> 最后修改：2026-12-29

# 浏览器契约

当前消息 schema 位于 [`v2/messages.schema.json`](v2/messages.schema.json)，示例位于 [`v2/examples/`](v2/examples/)；
旧版 `v1/` 仅作历史契约保留，服务端与浏览器当前只使用 v2；
预设 schema 位于 [`presets/v1/preset.schema.json`](presets/v1/preset.schema.json)，示例位于 [`presets/v1/examples/`](presets/v1/examples/)。
Source/Replay 帧格式由后续阶段文档定义，不在本文重复。

## 1. 消息信封

- 每条消息都是 JSON object，`schema_version` 固定为整数 `2`，`type` 为消息类型。
- 浏览器遇到未知 `schema_version` 或未知 `type` 时不得猜测字段含义，应提示并停止应用状态增量。
- 消息类型：`pair.request`、`pair.pending`、`pair.result`、`session.state`、`snapshot.request`、`snapshot`、`delta`、`game.events`、`context.changed`、`action.command`、`action.result`、`error`。
- 消息信封与非状态消息保持字段严格（`additionalProperties: false`）；规范化状态树由 proto 描述符派生并对未知未来字段前向兼容（已知消息的未知字段按通用 JSON 值保留，字段名不得以 `$` 开头）。新增必填或改变语义必须升 `schema_version`。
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

## 3. 缺失、默认值、显式清除与增量

- 规范化状态树从官方 proto 描述符派生，不再逐字段手工维护白名单：`game`、`vehicle`（取 `VehicleFrame.state`）、`actor`、`weapons`、`turret`、`force_feedback` 等域按各自 proto 消息投影；`frame` 为服务端状态元数据。
- **字段 presence 口径**：
  - proto3 **无 presence** 的字段（非 `optional` 标量、枚举、`repeated`、`map`）在父消息存在时总是出现，缺失按协议默认值补齐（`0`、`false`、`""`、`"0"`、空数组、空对象、枚举 0 值名称）；
  - **有 presence** 的字段（`optional` 标量/枚举与子消息）缺失即**省略**，表示未知或不适用，不得用零值、空字符串或空对象补齐；
  - 顶层状态域仅在帧中存在对应子帧时出现；消失时整域通过 `$clear` 清除。
- 显式覆盖层（仅此两处，不扩展成逐字段白名单）：
  - `vehicle.manufacturer` 为空串时按“无厂商”省略；
  - `actor.state.tracked_contract` 保留第 9 节的详情缓存、`details_revision` 与 `pending` 语义，而不是直接透传 proto 形状。
- `delta.changes` 中：
  - **省略的字段表示未变化**；
  - 普通 object 表示对其子字段做递归合并；
  - **数组整值替换**：repeated 字段出现时以新数组整体替换旧值（含空数组 `[]`），不做元素级合并；
  - `{"$clear": true}` 只能独立出现，只能删除**有 presence 的 optional 字段/子消息**或顶层可选域；无 presence 字段（例如 `game.menu_open`、`vehicle.lights_enabled`、`actor.state.uec_balance`）禁止 `$clear`，父消息整体消失时清除父对象；`frame` 及其必填字段 `received_at`、`duplicate`、`stale` 禁止清除；
  - 路径及值类型与 `snapshot.state` 一致，标量整体替换；每层变更对象均须非空；未知未来字段允许按通用 JSON 值/通用变更对象出现；
  - 任何以 `$` 开头的业务字段名保留给契约，规范化状态中禁止使用。
- 清除不存在的路径按无操作处理（幂等），不创建空的父对象。浏览器先校验增量，再合并到状态副本；副本通过 `normalizedState` 校验后，才一起提交状态和版本。
- `delta` 不携带 `null` 作为清除值；状态中也不使用 `null`。

## 4. 单位、时间与序列化

- JSON 必须为 UTF-8，禁止 `NaN`、`±Infinity`；数值必须有限，负零归一化为 `0`。
- 时间戳统一为 UTC、毫秒精度、带 `Z` 后缀的字符串：`YYYY-MM-DDTHH:MM:SS.mmmZ`，必须对应真实日期和时间。
- `frame.sequence` 是 `uint64`（0 到 2⁶⁴−1），`frame.game_time_unix_ms` 是 `int64`（−2⁶³ 到 2⁶³−1）。两者均传 **ASCII 十进制字符串**，禁止前导零、正号和 `-0`。`schema_version`、`state_version`、`base_version`、`hold_ms`、`priority` 用 JSON number。
- 原始协议单位直接沿用并在字段名中体现，不做显示层换算：`speed` 为 m/s，`altitude`/`radar_altitude` 为米，`heading` 为度，`hydrogen_fuel`/`quantum_fuel`/`health`/`boost.*` 为 0..1 比例（或原协议单位），`heart_rate` 为次/分；显示单位换算属于组件层。
- 所有 `int64`/`uint64` 协议字段（如 `uec_balance`、`ends_at_unix_ms`、`debug.universe_time_unix_ms`）统一输出十进制字符串；`uint32`/`int32` 输出 JSON number。
- 颜色/枚举：已知枚举为原协议字符串名称；未知枚举保留其原始整数值，不得回落到 `UNSPECIFIED` 的显示文本。

## 5. 规范化状态的重复帧与 STALE

- `frame.sequence` 优先按 `header.sequence` 判断重复帧（相同值视为同一帧重发）；没有 `header.sequence` 时按除 `game.debug` 外的子帧内容判断。
- `frame.duplicate` 表示当前帧与上一帧是同一帧。
- `frame.stale` 仅在 `game.state == GAME_STATE_IN_GAME` 且菜单未打开时统计：同一帧身份持续达到 5 秒置为 `true`；新帧或离开游戏/打开菜单即清除。
- 重复帧不改变既有默认值/缺失语义；状态版本只在规范化状态实际变化时递增；重复帧不重发 `game.events`。

## 6. 配对、会话与动作语义

- 配对流程：`pair.request` → `pair.pending`（六位核对码 + 过期时间）→ `pair.result`；只有 `approved` 携带权限与 `session` 摘要。
- 获准配对时 `permission` 必须等于 `session.permission`，且 `session.state` 必须为 `active`。所有会话摘要的 `expires_at` 都必须晚于 `issued_at`。`active` 不带 `reason`；失效原因可省略，提供时 `expired` 只允许 `expired`，`revoked` 只允许 `host_revoked`、`server_restart` 或 `lan_disabled`。
- 默认权限为 `viewer`；`controller` 需玩家在游戏机本机管理入口显式授予。权限与失效通过 `session.state` 下发，失效后服务端停止推送并断开连接。
- 动作命令 `action.command` 必须来自玩家明确操作；`hold_ms` 为游戏按压释放时长（1..10000 ms），危险动作确认由浏览器交互层单独处理。
- `action.result.outcome` 映射：`ok` / `unknown_action` / `map_inactive` / `rate_limited` / `failed` / `hold_not_allowed` / `filtered` 对应游戏业务状态；`result_unknown` 表示已发出但无法确认结果，任何一方不得自动重发；`rejected` 表示 Action Guard 在调用前拒绝（`error.code` 说明原因）。
- `ok` 禁止携带 `error`，`rejected` 必须携带 `error`。其余结果可省略 `error`，提供时 `error.code` 必须符合 [Schema 的 `actionResult` 分支](v2/messages.schema.json)，例如 `result_unknown` 对应 `action_result_unknown`。
- `message` 与 `error.message` 不得包含口令、会话标识或核对码。

## 7. 示例与 Phase 0 一致性样本

- [`v2/examples/`](v2/examples/) 为每种消息提供一份合成示例（含 `game.events.json`）。
- [跨语言校验用例](../tests/fixtures/v2-message-cases.json) 用 `fields` 覆盖指定示例的顶层字段，Python 与浏览器均按 `valid` 校验接受或拒绝的结果；覆盖数组整值替换、presence 清除、未知字段前向兼容与 `$` 保留键。
- [`v2/examples/source-frames.jsonl`](v2/examples/source-frames.jsonl) 与 [`v2/examples/phase0-expected.json`](v2/examples/phase0-expected.json) 是 Phase 0 共享样本：Python 侧依次用 Mock 与 JSONL 回放得到同一组 `messages` 与 `final_state`，浏览器状态 Store 消费同一组消息得到相同终态。
- `v2/messages.schema.json` 的状态/增量定义由 `tools/gen_messages_schema.py` 从 proto 描述符生成；测试校验已提交 schema 与描述符派生结果一致。

## 8. 预设 schema

- 预设是浏览器本地保存、导出、导入的版本化 JSON 文件；首版为 `schema_version: 1`，由 [`presets/v1/preset.schema.json`](presets/v1/preset.schema.json) 校验，组件配置、状态绑定与动作绑定口径见 [`docs/UI_SCHEMA.md`](../docs/UI_SCHEMA.md)。
- 预设包含名称、可选说明与 `context_id`、全局 `style`（`border` / `background`）、网格 `layout`（`columns` / `rows` / `cell_size`）以及组件实例（`id`、`component`、`component_version`、网格 `placement`、可选 `config`、可选只读 `binding`、输入组件必填 `action`），不包含可执行代码。
- 预设 schema 覆盖 17 个通用组件的 `config` / `binding` / `action`，并为未注册的 `component` 保留占位分支（按未知组件处理，不使整个预设失败）。schema 通过后，浏览器还会检查组件实例 `id` 唯一、网格越界、数值组件 `min < max`、`multiply` 与 `show_percentage` 互斥，并压实 `style` / `layout` 默认值。
- 组件注册表按 manifest 映射通用组件并复用同一份 schema 校验组件实例；未知组件或非法配置显示占位与提示，不让同一预设中的其他组件失败。
- 内置通用组件（`component_version: 1`）：显示与静态组件 `title`、`text`、`icon`、`line`、`value`、`progress_bar`、`progress_segmented`、`progress_fill`、`progress_circle`、`progress_circle_segmented`、`trace`、`lamp`；输入组件 `tap`、`hold`、`timed_hold`、`confirm`、`switch`。示例见 [`presets/v1/examples/default.json`](presets/v1/examples/default.json) 与 [`presets/v1/examples/action-buttons.json`](presets/v1/examples/action-buttons.json)。
- 正式默认预设集合位于 [`presets/v1/defaults.json`](presets/v1/defaults.json)，格式为 `{ "version": 1, "presets": [{ "id", "preset" }] }`：包含未绑定上下文的通用预设「竖屏总览」与 8 个内置上下文（`menu_loading`、`ship_flight`、`ship_combat`、`quantum_travel`、`on_foot`、`turret`、`mining`、`salvage`）各自对应的场景预设；当前集合按 16 寸竖屏副屏重排为 16×24 网格 / `cell_size: 60`（组件位于上半屏第 0–11 行，下半屏留空；覆盖全部 17 个通用组件，`switch` 的 `enabled_path` / `enabled_cases` 留空以保持可用）；浏览器首次启动与「恢复默认」加载该集合，集合中 `context_id` 必须唯一且全部通过预设校验。
- 代码级扩展组件示例见 [`presets/v1/examples/custom-component.json`](presets/v1/examples/custom-component.json)（`speed_kmh@1`），通过 schema 的未知组件分支进入预设；注册与校验接口见 [`docs/UI_COMPONENTS.md`](../docs/UI_COMPONENTS.md) 第 4 节。
- 动作绑定 `action`：
  - `action_name`：引擎动作 ID，格式同消息契约 `actionName`，运行时由服务端实时白名单最终校验；
  - `tap`：输出 `{ action_name }`；`hold`：输出 `{ action_name }`（按住时长由手势给出）；`timed_hold`：输出 `{ action_name, hold_ms }`（`hold_ms` 必填，发送预设固定时长）；`confirm`：输出 `{ action_name, confirm_window_ms }`（`confirm_window_ms` 必填，窗口内二次点击才发送）；
  - `switch`：固定为 `on` / `off` 两个动作字段，按当前状态选择发送方向，不做客户端乐观翻转；`binding` 可用成对可选字段 `enabled_path` + `enabled_cases` 表达 `Availability` 四态，规则见 `docs/UI_SCHEMA.md` 第 15 / 16 节；
  - 状态变化、组件挂载、预设切换和遥测更新均不触发动作；权限不足、连接断开、绑定不可用或过程态期间不发送。
  - 浏览器端 5 秒未收到结果或发送中连接断开时标记 `result_unknown`，不自动重发；新的明确操作使用新的 `request_id`。
- 预设版本迁移框架位于浏览器 `web/src/presets/schema.ts` 的 `migratePreset`：按版本号逐级执行迁移表并校验每一步把 `schema_version` 更新到下一版本；当前首版为 `v1`，迁移表为空，高于当前版本或缺步进迁移时在导入阶段以 `E_MIGRATION` 明确拒绝，版本缺失/非整数仍按 schema 结构错误处理。后续升版按版本逐级登记迁移函数与共享测试向量。

## 9. 契约详情缓存（`tracked_contract`）

- 规范化状态 `actor.state.tracked_contract` 表示上游 `ActorState.tracked_contract`（覆盖层投影，`details` 内字段遵循第 3 节默认值口径）：
  - `revision`：最近一帧观察到的修订号（uint32）；
  - `details`：最近一次收到的契约详情（可能属于旧修订）；
  - `details_revision`：`details` 对应的修订号，尚无详情时省略；
  - `pending`：`true` 表示当前 `revision` 的详情尚未到达，此时保留旧 `details`/`details_revision` 供区分新旧；详情到达后更新为当前修订并置 `false`；
  - 同一修订后续帧缺少 `details` 时沿用已缓存详情，不重复标记 `pending`；
  - 帧中不再出现 `tracked_contract` 时显式清除 `actor.state`。
- `contract_details` 字段：`contract_id`、`title`、`giver_name`、可选 `current_objective.text`、`objectives_completed`、`objectives_total`、可选 `ends_at_unix_ms`（int64 十进制字符串）；缺失字段保持缺失。
- 增量 schema 对 `actor.state.tracked_contract` 提供字段级变更与 `$clear` 支持；契约修订切换与详情到达均按快照/增量版本规则下发。

## 10. 描述符派生状态域

v2 状态树覆盖 proto 全部数据域：`game`（含 `debug`）、`vehicle`（含 `doors`、`annunciators`、`flight.settings`/`instruments.g_meter`、`power`、`shields`、`master_mode`、`quantum_travel`）、`actor`（完整 `vitals`、`state` 含 `location`/`crew_role`/`seat_name` 等、`environment`）、`weapons`（`settings`、`preset_*`、`weapons[]`、`countermeasures[]`）、`turret` 与 `force_feedback`；`events` 不进状态树（见第 14 节）。旧 Phase 2 场景字段路径保持兼容：

| 规范化路径 | 形态 | 语义与清除规则 |
| --- | --- | --- |
| `vehicle.manufacturer` | string（可省略） | 上游本地化的厂商显示名；空串按无厂商省略，不写 `""`；字段消失时 `$clear` |
| `vehicle.master_mode` | 可选对象 `{mode, spooled}` | 无 presence 字段补默认值；整块消失时 `$clear` |
| `vehicle.quantum_travel` | 可选对象 `{state, spool_ratio, calibration_ratio, destination?, eta_seconds?, remaining_distance_m?}` | `destination` 为 `{id, display_name}`；可选子字段消失时各自 `$clear`；整块消失时 `$clear` |
| `actor.state.locomotion` | enum | 协议枚举名或未知整数；无 presence，父对象存在时出现 |
| `actor.state.operator_mode` | 可选 enum | 缺失保持缺失；字段消失时 `$clear` |
| `turret`（顶层） | 可选对象 `{light_amplification}` | 仅在上游 `TurretFrame` 子帧存在时出现；子帧消失时 `$clear` |

- 枚举与数值清理沿用第 4 节；子帧或整块消失由增量生成器统一产生 `$clear`，不新建清除机制。
- 未来 proto 新增字段只要描述符更新即自动进入状态树；旧 schema 对未知字段前向兼容保留。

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
  - `debounced`：保留枚举值，服务端不产出。
- 新订阅（首次连接、重连或刷新复用会话）：服务端先下发完整快照；若已有当前上下文，紧接只向该订阅者补发一条 `reason: "initial"` 的 `context.changed`，不带 `previous_context_id`，`state_version` 与 `occurred_at` 取快照的状态版本与 `sent_at`；不广播给其他客户端。
- 首批内置上下文 ID 与优先级见 [`../docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md) 第 3.3 节；具体判定与阈值由服务端配置维护，不开放用户自定义规则 DSL。

## 14. 离散事件通道（`game.events`）

- 上游 `EventsFrame` 不进入规范化状态树，也不参与快照或状态版本 diff；`Normalizer` 在帧包含非空事件且该帧**不是重复帧**时，先产出该帧的 `snapshot`/`delta`，再产出独立的 `game.events` 消息。
- 消息字段：`schema_version`（2）、`type: "game.events"`、`game_connection_id`、`state_version`（应用本帧状态后的当前版本）、`occurred_at`（该帧 `received_at`）、`events`（非空 `GameEvent` 投影数组，元素为 `{type: 枚举名或未知整数, ...}`，未知未来字段保留）。`schema_version`、`game_connection_id`、`state_version`、`occurred_at`、`events` 必填。
- 同一帧身份（`header.sequence` 或内容哈希）重发时跳过事件，避免重传重复触发提示；空事件数组不产出消息。
- 事件消息只实时广播给当前已连接客户端，不进入快照、不补发给晚加入者；投递顺序为状态消息 → `game.events` → 同帧 `context.changed`。事件只作展示/提示数据，不驱动任何游戏动作。

## 15. 实时动作规格（`action.specs`）

- 服务端在实时游戏连接建立并读取 `ListTriggerableActions` 后，通过 WebSocket 向浏览器广播 `action.specs` 消息；示例见 [`v2/examples/action.specs.json`](v2/examples/action.specs.json)。
- 消息字段：`schema_version`（2）、`type: "action.specs"`、`sent_at`（时间戳）、`actions`（`{ action_name, category, holdable }` 数组，可为空），有实时游戏连接时带 `game_connection_id`；不带 `state_version`，不进入状态树、录制或回放。`actions` 由服务端按 `action_name` 排序以稳定输出。
- 连接建立时广播完整规格快照；游戏连接断开时广播 `actions: []` 且省略 `game_connection_id` 的清空消息。新订阅（首次连接、重连或刷新复用会话）在完整快照与当前上下文的 `initial` 补发之后，收到最新一份 `action.specs` 快照；没有 live 动作规格时不补发。
- 浏览器收到后整体替换本地规格表（`action.specs` 为权威快照）；收到空 `actions`、WebSocket 断开/会话失效或快照切换到不同 `game_connection_id` 时清空，直到收到新规格。
- 输入组件运行时按规格处理：`tap` / `confirm` 在动作 `holdable: true` 时发送 `hold_ms: 50`，否则不带 `hold_ms`；`hold` / `timed_hold` 在市场规格已知且 `holdable: false` 时禁用并提示「当前状态不可操作」；`switch` 的 `on` / `off` 任一动作已知 `holdable: true` 时禁用；未知动作按无规格处理，交给服务端 Action Guard 校验。规格表不扩大可执行范围，动作名仍须命中实时白名单并通过权限、去重与限流。
