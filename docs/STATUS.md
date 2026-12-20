> 类型：状态
> 权威范围：当前已完成阶段、已验收结果、阻塞项与已确认决策
> 失效条件：阶段推进、验收结论变化或出现新的阻塞时
> 最后修改：2026-12-20

# 开发状态

## 当前阶段

**Phase 0 已完成；契约 v1 基线已确认；Phase 1A 进行中——服务端配对/会话、HTTP/WS 面板、管理入口、真实 `GameLink` 与启动器已落地，前端配对与显示组件尚未接入。**

- Phase 0：目录与工具链、`contracts/v1/` 契约与跨语言校验用例、`TelemetrySource`、Mock、JSONL 回放、规范化状态与快照/增量生成、浏览器 `NormalizedStateStore`、会话权限判定与动作状态映射。
- Phase 1A 前端骨架：Vue 3 + TypeScript + Vite、Naive UI 暗色主题与自定义样式、Pinia `session` / `normalizedState` Store、Vue Router 面板与配对占位页、VueUse。
- Phase 1A 服务端核心（离线可测）：
  - 本机回环管理入口：监听范围与启动提示、配对窗口开关、配对确认/拒绝、会话列表与撤销、局域网访问开关；Host/Origin 校验与管理接口隔离。
  - 面板 HTTP/WS 应用：配对请求/结果轮询、`HttpOnly`/`SameSite=Strict` 会话 Cookie、会话状态查询、来源校验、快照/增量推送、`snapshot.request` 响应；Phase 1A 所有 `action.command` 均被拒绝且不调用游戏。
  - 内存会话管理：两分钟配对窗口、六位核对码、会话签发/过期/撤销、关闭局域网时取消待配对请求并撤销会话、失效通知断开对应连接。
  - 实时广播：独立有界队列、晚加入/重连客户端先收到当前快照、慢客户端队列满即断开且不阻塞其他客户端。
  - 录制：规范化前的来源事件独立写入本地 JSONL，可由 JSONL 回放源重放。
  - 真实 `GameLink`：从 `proto/` 生成 gRPC 桩代码；仅允许回环端点；`authorization: Bearer` 元数据；连接时调用 `ListTriggerableActions` 获取实时白名单；流读取转成来源事件；按状态分类（认证失败停止重连、限流等待 1 秒、其余退避 1–30 秒并抖动）；口令封装隐藏显示、不进入日志。
  - 启动器：`.env` / 环境变量配置（环境变量优先，口令只进内存）；启动管理入口与面板回环监听；运行中在回环与局域网绑定之间切换面板监听并输出一次提示；关闭局域网时撤销会话；按配置启动 `GameLink` 任务与 JSONL 录制。
- 前端配对与显示组件（离线可测）：
  - 配对页真实流程：发起 `pair.request`、显示六位核对码、轮询 `pair.result`、批准后刷新会话并进入面板；未配对访问面板自动跳转配对页。
  - WebSocket 连接 Store：消费快照/增量、会话状态与错误消息，版本不连续/连接变化时发送 `snapshot.request`，断线退避重连，会话失效时跳转配对页。
  - 组件契约与注册表：`value_text`、`progress_bar`、`status_indicator`、`boolean_indicator` 四种只读显示组件；按组件 manifest 校验配置，缺失组件或非法配置显示占位。
  - 预设：`contracts/presets/v1/preset.schema.json` 版本化 schema、默认预设、本地存储读写、导入/导出、版本拒绝与实例 id 唯一性检查。
  - 管理页补齐待确认配对列表的批准只读/批准控制/拒绝按钮与会话撤销按钮。
- 本地检查结果：Python 侧 lint、format、mypy strict、pytest 覆盖率门槛全部通过；前端 typecheck、Vitest 与生产构建通过。具体数量与覆盖率以本地命令输出和 CI 为准，不在本文手写。

## 已确认决策

1. 采用 `contracts/v1/messages.schema.json` 作为当前契约基线。
2. Phase 1A 浏览器技术栈：Vue 3 + TypeScript + Vite；Naive UI + 自定义 CSS；Pinia + Vue Router + VueUse；Vitest + `@vue/test-utils` + happy-dom。
3. 游戏口令来源：环境变量或本机私有 `.env`（`SC_REMOTE_GAME_PASSPHRASE`，兼容 `SC_TELEMETRY_PASSPHRASE`）；自动读取游戏 `attributes.xml` 后续再定。
4. 局域网监听切换：重启面板监听器在回环与局域网绑定之间切换；不自动修改防火墙。

## 已知缺口 / 未开始

- 真实游戏主机侧端到端验证未完成：需要在本机 Windows 启动 Star Citizen 并开启 Game Telemetry，填写口令后验证真实 gRPC 连接、认证失败/重连、局域网第二设备配对与防火墙放行。
- 真实浏览器端到端测试尚未落地：配对页、WebSocket 多客户端与预设导入导出目前由单元/组件测试与离线模拟覆盖。
- 契约详情修订缓存（详情迟到时标记 `pending`）尚未进入规范化状态契约与实现；规范化状态目前只覆盖游戏、载具与角色的最小子域。
- 上下文自动切换（Phase 2）、录制管理/回放切换与真实游戏动作调用（Phase 1B）未开始。
