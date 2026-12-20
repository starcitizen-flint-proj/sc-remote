> 类型：状态
> 权威范围：当前已完成阶段、已验收结果、阻塞项与已确认决策
> 失效条件：阶段推进、验收结论变化或出现新的阻塞时
> 最后修改：2026-12-20

# 开发状态

## 当前阶段

**Phase 0 已完成；契约 v1 基线已确认；Phase 1A 进行中——服务端配对/会话、HTTP/WS 面板、管理入口和广播核心已落地，真实 `GameLink` 与前端显示组件尚未接入。**

- Phase 0：目录与工具链、`contracts/v1/` 契约与跨语言校验用例、`TelemetrySource`、Mock、JSONL 回放、规范化状态与快照/增量生成、浏览器 `NormalizedStateStore`、会话权限判定与动作状态映射。
- Phase 1A 前端骨架：Vue 3 + TypeScript + Vite、Naive UI 暗色主题与自定义样式、Pinia `session` / `normalizedState` Store、Vue Router 面板与配对占位页、VueUse。
- Phase 1A 服务端核心（离线可测）：
  - 本机回环管理入口：监听范围与启动提示、配对窗口开关、配对确认/拒绝、会话列表与撤销、局域网访问开关；Host/Origin 校验与管理接口隔离。
  - 面板 HTTP/WS 应用：配对请求/结果轮询、`HttpOnly`/`SameSite=Strict` 会话 Cookie、会话状态查询、来源校验、快照/增量推送、`snapshot.request` 响应；Phase 1A 所有 `action.command` 均被拒绝且不调用游戏。
  - 内存会话管理：两分钟配对窗口、六位核对码、会话签发/过期/撤销、关闭局域网时取消待配对请求并撤销会话、失效通知断开对应连接。
  - 实时广播：独立有界队列、晚加入/重连客户端先收到当前快照、慢客户端队列满即断开且不阻塞其他客户端。
  - 录制：规范化前的来源事件独立写入本地 JSONL，可由 JSONL 回放源重放。
- 本地检查结果：Python 侧 lint、format、mypy strict、pytest 覆盖率门槛全部通过；前端 typecheck、Vitest 与生产构建通过。具体数量与覆盖率以本地命令输出和 CI 为准，不在本文手写。

## 已确认决策

1. 采用 `contracts/v1/messages.schema.json` 作为当前契约基线。
2. Phase 1A 浏览器技术栈：Vue 3 + TypeScript + Vite；Naive UI + 自定义 CSS；Pinia + Vue Router + VueUse；Vitest + `@vue/test-utils` + happy-dom。

## 已知缺口 / 未开始

- 真实 `GameLink`（本机游戏 gRPC 连接、认证、重连退避、实时动作白名单读取）尚未实现；当前服务端通过来源事件 API 接入离线/测试数据。
- 实际启动器尚未实现：启动管理入口与面板监听、运行中切换局域网监听的实际套接字管理、接入真实来源线程与录制文件路径。
- 前端配对流程与显示组件未接入：配对页仍为占位，尚无真实组件注册表、预设 JSON 读写/迁移与显示组件。
- 契约详情修订缓存（详情迟到时标记 `pending`）尚未进入规范化状态契约与实现；规范化状态目前只覆盖游戏、载具与角色的最小子域。
- 录制管理/回放切换、真实游戏动作调用（Phase 1B）与上下文引擎（Phase 2）未开始。
