> 类型：状态
> 权威范围：当前已完成阶段、已验收结果、阻塞项与已确认决策
> 失效条件：阶段推进、验收结论变化或出现新的阻塞时
> 最后修改：2026-12-24

# 开发状态

## 当前阶段

**Phase 1A 已完成（离线检查、实际进程冒烟、Windows 宿主机联调与浏览器验收均已确认通过）；Phase 1B 已落地（服务端 Action Guard、权限降权、最小审计与前端保护盖动作交互，实机动作按钮导入确认可用）；Phase 2 界面架构方向与初版通用组件清单已确认（见 `docs/UI_ARCHITECTURE.md`、`docs/UI_COMPONENTS.md`），视觉风格已开始收敛（深色-only、默认主题色值、厂商颜色主题与按钮已确认配色、按下态及横向文本溢出规则见 `docs/UI_STYLE.md`），其余视觉细则与组件配置细则待确认，Phase 2 尚未开始实现。**

- Phase 0：目录与工具链、`contracts/v1/` 契约与跨语言校验用例、`TelemetrySource`、Mock、JSONL 回放、规范化状态与快照/增量生成、浏览器 `NormalizedStateStore`、会话权限判定与动作状态映射。
- Phase 1A：Vue 3 + TypeScript + Vite 前端骨架与配对流程、WebSocket 连接 Store、四种只读显示组件与组件注册表、预设 schema/存储/导入导出；服务端管理入口、配对与会话、HTTP/WS、实时广播、录制、真实 `GameLink` 与启动器。
- Phase 1B 服务端核心（离线可测）：
  - `ActionGuard` 为游戏动作唯一入口；每次执行前复核当前会话状态与控制权限，降权/撤销/过期立即拒绝；
  - 回放、Mock、未连接实时游戏或非 live 模式一律拒绝且不调用游戏；未注册实时白名单动作返回 `unknown_action`；非 `holdable` 动作带 `hold_ms` 返回 `hold_not_allowed`；
  - 按 `(会话, request_id)` 去重，重复提交返回缓存结果且不重复调用游戏；
  - 同一游戏连接下按动作名共享 200 ms 限流与挂起的按住状态；连接变化重置限流状态；
  - 游戏业务状态映射为契约 outcome；动作请求发出后传输失败返回 `result_unknown`，不自动重试；
  - 最小内存审计记录时间、不可逆短 `client_ref`、`request_id`、动作、`hold_ms`、outcome 与错误码，不含口令、会话标识或 Cookie；
  - `GameLink` 支持 `TriggerGameAction`（3 秒超时、Bearer 元数据、错误分类）并暴露实时动作规格；
  - 本机管理入口支持修改活动会话权限（授权控制/降权只读），变更通过 `session.state` 立即推送给已连接客户端；新增 `/api/audit` 查询最小审计。
- Phase 1B 前端显式交互（按用户确认的保护盖方案）：
  - 预设 schema 增加可选 `action` 绑定；新增 `action_button` 组件，只读显示组件禁止绑定动作；
  - 保护盖确认：首次点击只进入确认状态，`confirm_window_ms` 内第二次点击才发送一次动作；超时只取消、绝不自动触发；
  - `tap` 第二下发送无 `hold_ms` 命令；`hold` 第二下发送预设 `hold_ms`（默认保护盖窗口 3000 ms）；
  - 仅 Controller + 活动会话 + WS 已连接时可操作；Viewer、降权、会话失效、断线禁用并取消已打开的保护盖；
  - 按 `request_id` 处理动作结果并展示中文提示；5 秒无结果或发送中断线标记 `result_unknown`，不自动重试；新操作生成新 `request_id`。
  - 启动前预检：`run.py --check` 校验游戏端点仅回环、口令已配置且隐藏显示、面板/管理端口可用、前端构建与局域网地址候选；管理入口 `/api/status` 与页面展示当前实时动作白名单（动作名/分类/是否可按住），连接成功时日志记录白名单数量。
  - 管理页新增“动作审计”区域，自动读取 `/api/audit` 展示时间、不可逆 `client_ref`、`request_id`、动作、`hold_ms`、outcome 与错误码。
  - 规范化状态补齐契约详情缓存：`actor.state.tracked_contract` 支持 `revision`、`details`、`details_revision`、`pending`；新修订详情迟到时保留旧详情并标记 `pending`，详情到达后更新并清除 `pending`；取消跟踪时显式清除；同步扩展消息与增量 schema、Python/浏览器共享校验用例。
- Phase 2 设计提案（仅提案，未实现）：
  - 首批 8 个上下文：`menu_loading`、`turret`、`quantum_travel`、`mining`、`salvage`、`ship_combat`、`ship_flight`、`on_foot`，含优先级与 `enter_debounce_ms` / `min_hold_ms` 默认建议；
  - 首批需扩展规范化字段：`actor.state.locomotion`、`actor.state.operator_mode`、`vehicle.state.quantum_travel.state`、`turret` 子帧存在性/`light_amplification`、可选 `vehicle.state.master_mode.mode`；
  - 界面架构方向已确认：常驻顶栏 + 全区域网格画布、运行态锁定/显式编辑模式、全局缩放与适应屏幕；通用组件分层（外观 + 只读状态条件列表 + 条件动作绑定）、特化组件保留独立组件 id；钉住状态跨刷新持久化、手动切换预设自动钉住、同上下文多预设按匹配度选择；详见 `docs/UI_ARCHITECTURE.md`；概念稿位于 `web/design/demo/ui-concept.html`。
  - 初版通用组件清单已确认（详见 `docs/UI_COMPONENTS.md`）：显示组件 `title`、`text`、`value`、`progress`（普通条 / 分段条 / 填充条，支持横竖与按宽高比自动切换）、`trace`、`lamp`；输入组件 `tap`、`hold`、`timed_hold`、`confirm`、`switch`；组件之间不设共享外壳。
  - 视觉风格已确认部分：初版仅深色；厂商 HUD 色板作为可选颜色主题，支持固定选择与跟随载具自动应用，离开载具或未知厂商回落默认主题；主题只换颜色，不改字体/边框/圆角/间距等非颜色风格；主题键采用官方 17 个槽位标签，默认主题色值已确认并同步到 [`themes/v1/palettes/DEFAULT.json`](../themes/v1/palettes/DEFAULT.json) 与预览色卡（口径见 `docs/UI_STYLE.md` 第 2.2 节）；主题存放与生成位置及已确认按钮配色见 `docs/UI_STYLE.md`。
  - 按钮状态与文本溢出已确认（见 `docs/UI_STYLE.md` 第 3.2 节）：按下态为 80ms 简单背景渐变（主题色 20% 派生 → 30% 派生），只改按钮面背景，不使用 ripple；横向主文本溢出按「换行 → 降一级字号 → 隐藏副文本 → 截断」处理，降一级取档位表上一档主字号、图标不缩、最多降一级，截断接受多行 `line-clamp` 行为；按钮垂直定位与间距已确认（内容区 flex 垂直居中，主文本再上移最终字号 5%，图标间距为档位主字号 50%，副文本间距 8px）；界面文字描述统一使用“文本”而非“文案”。
  - 右上角类型标记已确认（见 `docs/UI_STYLE.md` 第 3.2.1 节）：`hold` 为右上角切角，`timed_hold`（DELY）为 50% 混合细边色三角形，`confirm`（CONF）为主题色三角形；直角边长随底边厚度联动（4px → 12px，2–3px → 8px），`tap` 无标记。
  - 开关型按钮（`switch`）已确认（见 `docs/UI_STYLE.md` 第 3.2.2 节）：沿用按钮规则，加厚边移到左侧；左侧加厚边与图标颜色统一表示状态（关 `Critical` / 开 `Positive` / 正在开与正在关 `Moderate`，过渡态为顺/逆时针 loader）；副文本为 `OFF` / `ON` / `BUSY`，颜色跟随按钮主题色 70% 派生；按钮主题色默认跟随状态，可通过预设指定固定主题色覆盖（`Base` / `Accent1` / `Positive` / `Moderate` / `Critical`）。
  - 待确认：映射表剩余项、按钮纵向排版、按钮之外组件外观、网格与缩放具体参数、各组件配置字段与条件/多绑定完整 schema、内置图标明细、特化组件清单、可视化编辑范围、同上下文多预设匹配度细则及缩放持久化粒度。
- 本地检查结果：Python 侧 lint、format、mypy strict、pytest 覆盖率门槛全部通过；前端 typecheck、Vitest 与生产构建通过。具体数量与覆盖率以本地命令输出和 CI 为准，不在本文手写。

## 已确认决策

1. 采用 `contracts/v1/messages.schema.json` 作为当前契约基线；预设 schema 位于 `contracts/presets/v1/preset.schema.json`。
2. Phase 1A 浏览器技术栈：Vue 3 + TypeScript + Vite；Naive UI + 自定义 CSS；Pinia + Vue Router + VueUse；Vitest + `@vue/test-utils` + happy-dom。
3. 游戏口令来源：环境变量或本机私有 `.env`（`SC_REMOTE_GAME_PASSPHRASE`，兼容 `SC_TELEMETRY_PASSPHRASE`）；自动读取游戏 `attributes.xml` 后续再定。
4. 局域网监听切换：重启面板监听器在回环与局域网绑定之间切换；不自动修改防火墙。
5. 当前前端 UI 仅作 Phase 1A 验证用，不作为后续设计方向；后续界面/组件设计前先向用户确认。
6. 面板界面架构采用「常驻顶栏 + 全区域画布 + 通用组件 / 特化组件分层」，约定见 `docs/UI_ARCHITECTURE.md`；视觉语言尚未确定。
7. 初版通用组件为显示组件 `title`、`text`、`value`、`progress`、`trace`、`lamp` 与输入组件 `tap`、`hold`、`timed_hold`、`confirm`、`switch`；不设统一组件外壳，仅共享 1px 边框与基础背景填充，约定见 `docs/UI_COMPONENTS.md`。
8. 视觉风格初版仅深色主题，且颜色主题只影响面板（配对/管理页固定基线主题）；厂商 HUD 色板作为颜色主题、支持固定与跟随载具两种模式，非颜色视觉风格不随厂商变化，约定见 `docs/UI_STYLE.md`。

## 已知缺口 / 未开始

- Phase 1B 实机动作按钮导入已确认可用；完整异常结果码、限流与断线重试场景的实机覆盖可按需补验。
- Phase 2 未开始实现：按 `docs/UI_ARCHITECTURE.md` 与 `docs/UI_COMPONENTS.md` 落地上下文引擎、遥测字段扩展、通用组件与特化组件、前端自动切换/钉住；视觉语言与未定细则确认后实施。
- 契约详情规范化缓存已实现，但前端尚无契约详情显示组件；后续按组件契约与用户 UI 方向扩展。
- 真实浏览器端到端自动化测试、录制管理/回放切换、HTTPS/WSS 等后续阶段未开始。
