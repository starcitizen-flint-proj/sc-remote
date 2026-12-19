> 类型：权威契约说明
> 权威范围：浏览器 ↔ 服务端 JSON 契约的通用语义、缺失与清除规则、单位/时间/序列化、版本与重连规则
> 失效条件：契约版本、字段语义或序列化规则变化时
> 最后修改：2026-12-20

# 浏览器契约

首版 schema 位于 [`v1/messages.schema.json`](v1/messages.schema.json)，示例位于 [`v1/examples/`](v1/examples/)。
组件配置、预设与 Source/Replay 帧格式分别由后续阶段文档定义，不在本文重复。

## 1. 消息信封

- 每条消息都是 JSON object，`schema_version` 固定为整数 `1`，`type` 为消息类型。
- 浏览器遇到未知 `schema_version` 或未知 `type` 时不得猜测字段含义，应提示并停止应用状态增量。
- 消息类型：`pair.request`、`pair.pending`、`pair.result`、`session.state`、`snapshot.request`、`snapshot`、`delta`、`context.changed`、`action.command`、`action.result`、`error`。
- 契约字段严格（schema 中 `additionalProperties: false`）；新增必填或改变语义必须升 `schema_version`。

## 2. 身份与版本

| 标识 | 含义 | 变化规则 |
| --- | --- | --- |
| `game_connection_id` | 一次游戏 gRPC 连接 | 每次新建游戏连接都生成新值；断线重连即更换 |
| `state_version` | 该游戏连接内规范化状态的版本 | 从 1 开始，每次状态实际变化加 1；新游戏连接重新从 1 开始 |
| 浏览器会话 | `HttpOnly` Cookie 对应的服务端会话 | 不进入契约消息、URL、日志或录制；只通过 `session.state` 暴露权限和有效期 |
| `pairing_id` / `request_id` | 幂等与关联句柄 | 非认证凭据，不写入日志；日志/审计只能引用脱敏后的客户端标识 |

- `snapshot` 建立 `(game_connection_id, state_version)` 基准并整体替换浏览器本地状态。
- `delta` 只能在 `game_connection_id` 相同且 `base_version == 当前版本` 且 `state_version == base_version + 1` 时应用。
- 连接标识变化、基准版本不匹配或尚未收到基准快照时：**不得应用增量**，停止本地状态更新并通过 `snapshot.request` 请求新快照；收到新快照后恢复。
- 上下文事件 `context.changed` 只描述场景，不携带动作触发能力；动作结果按 `request_id` 对应到发起客户端。

## 3. 缺失、显式清除与增量

- `snapshot.state` 中**缺失字段表示未知或不适用**，不得用零值、空字符串或空对象补齐。
- `delta.changes` 中：
  - **省略的字段表示未变化**；
  - 普通 object 表示对其子字段做递归合并；
  - `{"$clear": true}` 表示删除该字段（显式清除）；`$clear` 只能作为独立对象出现；
  - 标量与数组是原子值：出现即整体替换，数组不做逐项合并；
  - 任何以 `$` 开头的业务字段名保留给契约，规范化状态中禁止使用。
- 清除不存在的路径按无操作处理（幂等）；对非 object 目标写入嵌套 object 变更时先替换为空 object 再应用子字段。
- `delta` 不携带 `null` 作为清除值；状态中也不使用 `null`。

## 4. 单位、时间与序列化

- JSON 必须为 UTF-8，禁止 `NaN`、`±Infinity`；数值必须有限，负零归一化为 `0`。
- 时间戳统一为 UTC、毫秒精度、带 `Z` 后缀的字符串：`YYYY-MM-DDTHH:MM:SS.mmmZ`。
- 跨越语言精度边界的大整数（`uint64`/`int64`，如 `sequence`、`game_time_unix_ms`）统一编码为**十进制字符串**；本服务自有且有界的小整数（`schema_version`、`state_version`、`hold_ms`、`priority`）用 JSON number。
- 原始协议单位直接沿用并在字段名中体现，不做显示层换算：`speed` 为 m/s，`altitude`/`radar_altitude` 为米，`heading` 为度，`hydrogen_fuel`/`quantum_fuel`/`health`/`boost.*` 为 0..1 比例（或原协议单位），`heart_rate` 为次/分；显示单位换算属于组件层。
- 颜色/枚举：已知枚举为原协议字符串名称；未知枚举保留其原始整数值，不得回落到 `UNSPECIFIED` 的显示文本。

## 5. 规范化状态的重复帧与 STALE

- `frame.sequence` 优先按 `header.sequence` 判断重复帧（相同值视为同一帧重发）；没有 `header.sequence` 时按除 `game.debug` 外的子帧内容判断。
- `frame.duplicate` 表示当前帧与上一帧是同一帧。
- `frame.stale` 仅在 `game.state == GAME_STATE_IN_GAME` 且菜单未打开时统计：同一帧身份持续达到 5 秒置为 `true`；新帧或离开游戏/打开菜单即清除。
- 重复帧不把缺失字段补零；状态版本只在规范化状态实际变化时递增。

## 6. 配对、会话与动作语义

- 配对流程：`pair.request` → `pair.pending`（六位核对码 + 过期时间）→ `pair.result`；只有 `approved` 携带权限与 `session` 摘要。
- 默认权限为 `viewer`；`controller` 需玩家在游戏机本机管理入口显式授予。权限与失效通过 `session.state` 下发，失效后服务端停止推送并断开连接。
- 动作命令 `action.command` 必须来自玩家明确操作；`hold_ms` 为游戏按压释放时长（1..10000 ms），危险动作确认由浏览器交互层单独处理。
- `action.result.outcome` 映射：`ok` / `unknown_action` / `map_inactive` / `rate_limited` / `failed` / `hold_not_allowed` / `filtered` 对应游戏业务状态；`result_unknown` 表示已发出但无法确认结果，任何一方不得自动重发；`rejected` 表示 Action Guard 在调用前拒绝（`error.code` 说明原因）。
- `message` 与 `error.message` 不得包含口令、会话标识或核对码。

## 7. 示例与 Phase 0 一致性样本

- [`v1/examples/`](v1/examples/) 为每种消息提供一份合成示例。
- [`v1/examples/source-frames.jsonl`](v1/examples/source-frames.jsonl) 与 [`v1/examples/phase0-expected.json`](v1/examples/phase0-expected.json) 是 Phase 0 共享样本：Python 侧依次用 Mock 与 JSONL 回放得到同一组 `messages` 与 `final_state`，浏览器状态 Store 消费同一组消息得到相同终态。
