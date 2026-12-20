> 类型：状态
> 权威范围：当前已完成阶段、已验收结果、阻塞项与已确认决策
> 失效条件：阶段推进、验收结论变化或出现新的阻塞时
> 最后修改：2026-12-20

# 开发状态

## 当前阶段

**Phase 0 已完成；契约 v1 基线已确认，前端技术栈已确定；Phase 1A 进行中（浏览器应用骨架已搭建，游戏侧与网络功能尚未开始）。**

- Phase 0 交付：目录与工具链（uv/Python 3.14、TypeScript/Vite、ruff/mypy/pytest、pre-commit、CI）；`contracts/v1/` 契约 schema、示例与跨语言校验用例（Python 与浏览器 Ajv 校验一致）；`TelemetrySource`、Mock、JSONL 步进回放、规范化状态与快照/增量生成；浏览器 `NormalizedStateStore`；会话权限判定与游戏动作状态映射。
- Phase 1A 已落地的前端骨架：Vue 3 + TypeScript + Vite（`@vitejs/plugin-vue`、`vue-tsc`）、Naive UI 暗色主题与自定义样式基础、Pinia `session` / `normalizedState` Store、Vue Router 面板与配对占位页、VueUse；`NormalizedStateStore` 与 Ajv 校验仍保持框架无关。
- 本地检查结果：Python 侧 lint、format、mypy strict、pytest 覆盖率门槛全部通过；前端 typecheck、Vitest 与生产构建通过。具体数量与覆盖率以本地命令输出和 CI 为准，不在本文手写。
- 共享样本：`contracts/v1/examples/source-frames.jsonl` 与 `phase0-expected.json` 同时被 Python（Mock 与回放）与浏览器 Store 消费，得到一致终态。

## 已确认决策

1. 采用 `contracts/v1/messages.schema.json` 作为当前契约基线（含字段级增量、`$clear`、快照请求、错误码、会话与动作分支约束）。
2. Phase 1A 浏览器技术栈：Vue 3 + TypeScript + Vite；Naive UI + 自定义 CSS；Pinia + Vue Router + VueUse；Vitest + `@vue/test-utils` + happy-dom。

## 已知缺口 / 未开始

- Phase 1A 其余功能未开始：本机管理入口、局域网监听与启动提示、HTTP/WS 服务、设备配对流程运行时、多客户端广播、`GameLink` 真实 gRPC 接入、显示组件、组件注册表、预设 JSON 读写与断线恢复。
- 规范化状态目前只覆盖游戏、载具与角色的最小示例子域；武器、事件、契约缓存、炮塔、力反馈等子域留待后续契约扩展。
- 尚无真实游戏连接、录制功能与游戏动作调用实现；当前仅在契约层验证权限判定与状态映射。
- 自动化测试尚未覆盖真实浏览器端到端流程；`web/` 的构建产物尚未由服务端托管。
