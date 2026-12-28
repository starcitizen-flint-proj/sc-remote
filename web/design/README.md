# web/design

本目录存放**当前已确定的设计**的可视化对照页面；规则以 `docs/UI_STYLE.md` 为准。

- 本目录（`web/design/`）：当前确定的设计，可直接作为实现对照。
- `web/design/demo/`：探索中的概念稿、方案对比与效果尝试，不作为最终规范（本地草稿，不纳入版本控制）。

## 页面

- [`buttons.html`](buttons.html)：按钮设计——按钮类型与副文本（含右上角类型标记）、色彩变体、尺寸档位、文本溢出处理、按下态、组件外边框、悬停与键盘焦点、禁用态、输入组件状态动效、动作请求反馈（发送中 / 结果图标）、开关型按钮（switch）以及横向 / 纵向布局。
- [`components.html`](components.html)：通用组件 standard 总览——17 个已定稿通用组件（显示 / 静态 / 输入）、无有效数据与非法配置占位；共用样式见 `components-base.css` 与 `components-base.js`（仅负责主题色板切换）。
- [`components_showcase.html`](components_showcase.html)：通用组件 standard 紧凑展示页——17 个已定稿通用组件的纯展示，无规则说明与脚注，支持主题色板切换与按钮 / 开关交互。
- [`dialogs.html`](dialogs.html)：界面级弹框——限流、未知结果、发送失败、不可用提示四类场景与 5s 自动关闭、淡入淡出过渡演示。
- [`hud-reference.html`](hud-reference.html)：厂商 HUD 色板参考。
