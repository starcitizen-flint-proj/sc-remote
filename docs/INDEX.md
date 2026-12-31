> 类型：入口
> 权威范围：本仓库文档地图、阅读顺序与文档分工
> 失效条件：文档或阅读顺序变化时
> 最后修改：2026-12-31

# 文档地图

先读本页，再决定读什么。

| 我想知道 | 读这份 |
| --- | --- |
| 这个项目是什么、怎么部署、边界在哪 | [ARCHITECTURE.md](ARCHITECTURE.md) |
| 现在做到哪一步、有什么缺口 | [STATUS.md](STATUS.md) |
| 怎么启动、配对、使用默认预设与扩展组件 | [USAGE.md](USAGE.md) |
| 局域网访问、启动提醒、设备配对与可选 HTTPS | [架构第 2 节](ARCHITECTURE.md#2-部署与信任边界) |
| 分层模块、数据流、多客户端与扩展模型 | [ARCHITECTURE.md](ARCHITECTURE.md) |
| 动作触发与外部扩展的合规边界 | [ARCHITECTURE.md](ARCHITECTURE.md) |
| 面板顶栏/画布、组件分层与钉住语义 | [UI_ARCHITECTURE.md](UI_ARCHITECTURE.md) |
| 初版通用组件清单、进度条组件与方向、输入组件语义 | [UI_COMPONENTS.md](UI_COMPONENTS.md) |
| 预设顶层结构、全局外观、组件 config / binding / action schema | [UI_SCHEMA.md](UI_SCHEMA.md) |
| 视觉风格、颜色主题与厂商色板、按钮已确认配色 | [UI_STYLE.md](UI_STYLE.md) |
| 组件外观包清单/参数/注册协议/视图模型/路由/信任边界 | [CONTRACT_UI_PACKS.md](CONTRACT_UI_PACKS.md) |
| 发布版 Agent 知识库目录、manifest、随包校验器与交付物 | [CONTRACT_AGENT_KB.md](CONTRACT_AGENT_KB.md) |
| 技术选型、阶段划分、Python 转 Go 的策略 | [DEVELOPMENT.md](DEVELOPMENT.md) |
| 从 Phase 0 开始实现，各阶段如何验收 | [开发路线第 3 节](DEVELOPMENT.md#3-阶段划分) |
| 测试、录制与回放要求 | [开发路线第 5 节](DEVELOPMENT.md#5-测试与回放要求) |

## 上游资料

本项目的游戏接口口径来自工作区内的 [sc-data-interface-docs](../../sc-data-interface-docs/README.md)；
[sc-data-interface-test](../../sc-data-interface-test/README.md) 是前期测试用界面与原型参考。
本仓库文档不复制协议字段与取值规则，需要时直接查阅上游文档。
