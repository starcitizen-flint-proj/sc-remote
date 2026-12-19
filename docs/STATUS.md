> 类型：状态
> 权威范围：当前已完成阶段、已验收结果、阻塞项与待确认里程碑
> 失效条件：阶段推进、验收结论变化或出现新的阻塞时
> 最后修改：2026-12-20

# 开发状态

## 当前阶段

**Phase 0（地基与契约）已完成，停在进入 Phase 1A 前的确认里程碑。**

- Phase 0 交付：目录与工具链（uv/Python 3.14、TypeScript/Vite、ruff/mypy/pytest、pre-commit、CI）；`contracts/v1/` 首版 schema 与示例；`TelemetrySource`、Mock、JSONL 步进回放、规范化状态与快照/增量生成；浏览器 `NormalizedStateStore`；会话权限判定与游戏动作状态映射。
- 本地检查结果：Python 侧 lint、format、mypy strict、pytest 覆盖率门槛全部通过；前端 typecheck 与 Vitest 全部通过。具体数量与覆盖率以本地命令输出和 CI 为准，不在本文手写。
- 共享样本：`contracts/v1/examples/source-frames.jsonl` 与 `phase0-expected.json` 同时被 Python（Mock 与回放）与浏览器 Store 消费，得到一致终态。

## 待确认里程碑（进入 Phase 1A 前）

1. 确认 `contracts/v1/messages.schema.json` 首版契约口径（字段、显式清除 `$clear`、`snapshot.request`、错误码与动作 outcome）可作为后续冻结基线。
2. 确定 Phase 1A 浏览器 UI 框架（当前仅建立无框架的 TypeScript + Vite 骨架与状态 Store）。

## 已知缺口 / 未开始

- Phase 1A 及之后全部未开始：本机管理入口、局域网监听与启动提示、HTTP/WS、设备配对流程运行时、多客户端广播、`GameLink` 真实 gRPC 接入、显示组件与预设。
- 规范化状态目前只覆盖游戏、载具与角色的最小示例子域；武器、事件、契约缓存、炮塔、力反馈等子域留待后续契约扩展。
- 尚无真实游戏连接、录制功能与游戏动作调用实现；Phase 0 仅在契约层验证权限判定与状态映射。
