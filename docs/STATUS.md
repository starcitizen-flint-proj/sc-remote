> 类型：状态
> 权威范围：当前已完成阶段、已验收结果、阻塞项与已确认决策
> 失效条件：阶段推进、验收结论变化或出现新的阻塞时
> 最后修改：2026-12-31

# 开发状态

## 当前阶段

**Phase 1A 已完成（离线检查、实际进程冒烟、Windows 宿主机联调与浏览器验收均已确认通过）；Phase 1B 已落地（服务端 Action Guard、权限降权、最小审计与前端保护盖动作交互，实机动作按钮导入确认可用）；Phase 2 界面架构方向与初版通用组件清单已确认（见 `docs/UI_ARCHITECTURE.md`、`docs/UI_COMPONENTS.md`），视觉风格已收敛到通用输入组件（按钮 / 开关）、全部通用显示组件（`value`、进度条、环形进度条、`trace`、`lamp`、`title`、`text`）与通用静态组件（`icon`、`line`）视觉规范（深色-only、默认主题色值、厂商颜色主题、按下态、横向与纵向布局、宽高两套尺寸档位、文本溢出、开关状态、禁用透明度、数值组件尺寸与配色排版回退、进度条排版与填充规则、标题 / 文本排版、文本溢出配置以及 hold / timed_hold / confirm 状态动效等见 `docs/UI_STYLE.md`）；视觉规范与组件配置 schema 已收敛（含 Availability 四态：`switch` 与输入组件绑定新增可选 `enabled_path` + `enabled_cases`）；Phase 2 通用组件 UI 的 17 个通用组件、界面级弹框与非法配置/未注册占位已全部落地，新预设 schema、组件 manifest/注册表、面板基础渲染、常驻栏（顶部/左侧自适应）/画布缩放适配、多预设与上下文自动切换/钉住、编辑模式、正式主题设置界面、预设语义目录/状态路径目录/静态动作目录与编辑器两层配置帮助已落地，实时动作规格推送与 `holdable` 处理已落地；Phase 2 前置轨道 A（规范化字段与契约扩展 A1–A6，含本地化与显示文本约定）与轨道 B（服务端 Context Engine 与内置 8 个上下文）已落地；Phase 2 前置轨道 C 的色卡整理、服务端主题目录加载/接口与前端主题目录解析、设置持久化、跟随厂商匹配及最浅面板槽位变量接入已落地（正式主题设置界面已在后续设置抽屉落地），正式默认预设集合、使用指南与开发者扩展组件示例已落地，Phase 2 完整画布与面板功能尚未全部实现。**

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
- Phase 2 前置轨道 A（已完成）：
  - 规范化状态新增可选字段：`vehicle.manufacturer`、`vehicle.master_mode`、`vehicle.quantum_travel`（含 `destination` / `eta_seconds` / `remaining_distance_m`）、`actor.state.locomotion`、`actor.state.operator_mode` 与顶层 `turret.light_amplification`；
  - `contracts/v1/messages.schema.json` 同步快照与增量定义，示例、跨语言校验用例和规范化测试补齐出现 / 缺失 / `$clear` / 未知枚举整数场景；不升 `schema_version`，既有 Phase 0 样本不变；
  - 契约说明增加场景扩展字段与本地化约定：稳定标识与协议枚举用于逻辑，游戏本地化文本仅透传展示，`manufacturer` 空串省略且不作为稳定键，`destination.id` 用于逻辑、`display_name` 仅展示。
- Phase 2 前置轨道 C（服务端加载链已完成，前端选择待 Phase 2 面板）：
  - 当前生效色卡整理：带年份版本改名转正为 `RSI` / `MRAI` / `ORIG` / `GAMA`，原不带年份的旧配色移入 `themes/v1/archive/` 归档；
  - 服务端启动时扫描校验内置色卡与用户目录（默认 `themes/user/`，`SC_REMOTE_THEME_DIR` 可覆盖），生成内存主题目录；用户色卡只需 `id` 与颜色字段，支持只写部分槽位并按同 ID 内置色卡或 `DEFAULT` 继承，`DEFAULT` 适用统一覆盖规则；无效用户色卡跳过并记录警告，运行期不热加载；
  - 面板新增受会话保护的 `GET /api/themes`（`Viewer` / `Controller` 可读，`Cache-Control: no-store`），返回精简槽位、厂商元数据与厂商主题映射；
  - 前端主题解析与设置已落地：解析校验 `/api/themes` 目录，本地保存跟随厂商/指定主题两个独立设置，按 `vehicle.manufacturer` 中英文别名匹配厂商主题，未知厂商或不在载具内回退指定主题、指定主题不可用回退 `DEFAULT`；面板最浅接入槽位 CSS 变量（`--sc-<slot-kebab>`）与 Naive 临时适配，配对页/未授权页面固定使用本地基线，接口失败回退本地 `DEFAULT` 基线；正式主题设置界面已在设置抽屉落地。
- Normalization v2 契约升版（已完成）：
  - 消息契约升至 `schema_version: 2`，新增 `contracts/v2/messages.schema.json` 与 `v2/examples/` 共享样本；v1 目录仅作历史保留；
  - 规范化层改为从 `proto/types.proto` 描述符派生通用状态树，覆盖 `game`（含 `debug`）、`vehicle`（含 `doors`、`annunciators`、`flight.settings`、`g_meter`、`power`、`shields` 等）、`actor`（完整 `vitals`/`state`/`environment`）、`weapons`、`turret`、`force_feedback`，不再手工维护逐字段白名单；
  - presence 口径：无 presence 字段在父消息存在时补协议默认值，optional/子消息缺失保持缺失；`int64`/`uint64` 输出十进制字符串，枚举保留名称或未知整数；
  - 增量支持数组整值替换，`$clear` 仅用于有 presence 字段/子消息或顶层可选域；未知未来字段前向兼容且禁止 `$` 开头字段；
  - 上游 `events` 走独立 `game.events` 消息（非重复帧产出，不进入快照/状态树，遗漏晚加入者），顺序为状态消息 → `game.events` → 同帧 `context.changed`；
  - `tracked_contract` 详情缓存与 `vehicle.manufacturer` 空串省略作为显式覆盖层保留；`tools/gen_messages_schema.py` 从描述符生成状态/增量 schema，契约测试校验已有 schema 与描述符一致。
- Phase 2 前置轨道 B（已完成）：
  - 新增纯领域模块 `context.py`（`ContextRule`、`ContextEngine`）与 `context_rules.py`（8 个内置上下文 ID、优先级与阈值配置）；引擎不依赖 Web 框架与动作链路，支持注册/替换自定义规则；
  - 内置上下文：`menu_loading`、`turret`、`quantum_travel`、`mining`、`salvage`、`ship_combat`、`ship_flight`、`on_foot`；判定只读规范化状态，取最高优先级候选，判据与阈值集中维护；
  - 状态机实现进入防抖、最小保持、优先级抢占与挂起/恢复、无候选保持当前；切换原因 `initial` / `priority` / `restored` / `entered`（`debounced` 保留不产出）；时间基准使用帧 `received_at`，回放与 Mock 可重现；
  - `RemoteService` 在规范化后逐帧观察并将通过契约校验的 `context.changed` 交由 `RealtimeHub` 广播，同帧状态消息先于上下文事件；连接断开清空上下文与计时器，新连接首帧以 `initial` 建立；
  - 新订阅/重连在完整快照后只向该订阅者补发当前上下文的 `initial` 事件；上下文判定与 `context.changed` 语义已写入 `contracts/README.md` 第 13 节与 `docs/ARCHITECTURE.md` 第 3.3 / 3.6 节。
- 组件外观包轨道（P0–P5 文档，2026-12-30）：
  - P0 加载验证原型与基线已完成（IIFE 单文件、共享宿主 Vue 单例、包级 CSS 作用域、独立参数/修订号、故障清理与性能基线，原型不进入正式面板产物）；
  - P1 默认包与 12 个只读视图已迁移为只读视图模型与按键解析器；P2 五个输入视图与宿主 `InputController` 已落地，视图只消费模型与宿主事件处理器，旧输入组件改为兼容包装并移除重复状态机；
  - P3 服务端完成用户目录扫描、清单/资源/参数校验、内存快照、修订号、受会话保护的 `/api/ui-packs` 只读路由与预检报告；前端完成本机选择存储、外部包按需加载、强制内置恢复（`?ui-pack=builtin`）、设置抽屉选包与外部视图回退，并补多设备独立选包 E2E；
  - P4 独立 `web/pack-sdk/` 提供构建、校验、参数示例、离线预览与示例包；基于同一默认视图源码独立构建 17 键默认包并验证可在正式面板加载；局部示例包仅替换 `value@1`/`confirm@1`；CI、便携包 spec/build/smoke 已接入外观包集成；Linux 侧 PyInstaller 冒烟通过（Windows 实机验收待补）。
  - P5 契约与使用文档已完成；`catalog/ui-packs/v1/` 已整理外观包机制简介、已有包时的使用方法、开发与打包指南，以及由内置默认包总结的字号与排版推荐（推荐而非硬性要求，不参与校验），供后续发布版知识库组装。
- Phase 2 设计提案（仅提案，未实现）：
  - 首批上下文依赖的规范化字段与 8 个上下文的判定已由 Phase 2 前置轨道 A/B 落地；界面架构方向已确认：常驻顶栏 + 全区域网格画布、运行态锁定/显式编辑模式、全局缩放与适应屏幕；通用组件分层（外观 + 只读状态条件列表 + 条件动作绑定）、特化组件保留独立组件 id；钉住状态跨刷新持久化、手动切换预设自动钉住、同上下文多预设按匹配度选择；详见 `docs/UI_ARCHITECTURE.md`。
  - 初版通用组件清单已确认（详见 `docs/UI_COMPONENTS.md`）：显示组件 `title`、`text`、`value`、`progress_bar`、`progress_segmented`、`progress_fill`、`progress_circle`、`trace`、`lamp`；输入组件 `tap`、`hold`、`timed_hold`、`confirm`、`switch`；进度条按独立组件 id 拆分为连续条、分段条、填充条、环形条；组件之间不设共享外壳。
  - 视觉风格已确认部分：初版仅深色；厂商 HUD 色板作为可选颜色主题，支持固定选择与跟随载具自动应用，离开载具或未知厂商回落默认主题；主题只换颜色，不改字体/边框/圆角/间距等非颜色风格；主题键采用官方 17 个槽位标签，默认主题色值已确认并同步到 [`themes/v1/palettes/DEFAULT.json`](../themes/v1/palettes/DEFAULT.json) 与预览色卡（口径见 `docs/UI_STYLE.md` 第 2.2 节）；主题存放与生成位置及已确认按钮配色见 `docs/UI_STYLE.md`。
  - 按钮状态与横向文本溢出已确认（见 `docs/UI_STYLE.md` 第 3.2 节）：按下态为 80ms 简单背景渐变（主题色 20% 派生 → 30% 派生），只改按钮面背景，不使用 ripple；横向主文本溢出按「换行 → 降一级字号 → 隐藏副文本 → 截断」处理，降一级取档位表上一档主字号、图标不缩、最多降一级，截断接受多行 `line-clamp` 行为；横向按钮垂直定位与间距已确认（内容区 flex 垂直居中，主文本再上移最终字号 5%，图标间距为档位主字号 50%，副文本间距 8px）；界面文字描述统一使用“文本”而非“文案”。
  - 按钮纵向布局与尺寸档位已确认（见 `docs/UI_STYLE.md` 第 3.2.1 节）：`orientation` 默认 `auto`，实际组件高度 ≥ 宽度 × 1.2 时纵向且方向仅在编辑态变化；纵向内容图标向上对齐、主文本居中、副文本向下对齐（横向主文本左起点不受副文本影响），图标上方与副文本下方各保留单侧水平内边距间距，主文本区设置 `min-width: min-content`；每个纵向按钮固定保留副文本槽位（副字号高度 + 8px 间距），`tap` 或副文本宽度不足隐藏时槽位仍占位，保证主文本垂直位置不受副文本存在与否影响；纵向按宽度七档（<48 / 48–55 / 56–63 / 64–71 / 72–87 / 88–95 / ≥96px），单侧水平内边距为 `round(主字号 × 0.25)`，升档宽度按 `switch` 容纳两个全宽汉字的最小宽度向上取整到 8px 的倍数；纵向高度溢出按「换行 → 降一级字号 → 隐藏图标 → 截断」处理。
  - 右上角类型标记已确认（见 `docs/UI_STYLE.md` 第 3.2.1 节）：`hold` 为右上角切角，`timed_hold`（DELY）为 50% 混合细边色三角形，`confirm`（CONF）为主题色三角形；直角边长随底边厚度联动（4px → 12px，2–3px → 8px），`tap` 无标记。
  - 开关型按钮（`switch`）已确认（见 `docs/UI_STYLE.md` 第 3.2.2 节）：沿用按钮规则，加厚边移到左侧；左侧加厚边与图标颜色统一表示状态（关 `Critical` / 开 `Positive` / 正在开与正在关 `Moderate`，过渡态使用 Lucide `refresh-cw` / `refresh-ccw` 图标并叠加顺/逆时针旋转动画）；副文本为 `OFF` / `ON` / `BUSY`，颜色跟随按钮主题色 80% 派生（`80% 按钮主题色 + 20% 页面背景`）；按钮主题色默认跟随状态，可通过预设指定固定主题色覆盖（按 3.1.3 完整配置配色集合）。
  - 禁用状态已确认（见 `docs/UI_STYLE.md` 第 3.1.3 / 3.2 节）：不切换禁用主题色，保留组件自身主题色与配色（含变体、switch 状态色或固定主题色），对整个组件统一叠加 `opacity: 0.5`，暗色背景上表现为整体变暗；禁用时不可交互、不触发按下态与动作；色板中的 `Disabled` 槽位可作为可配置配色使用（与禁用态 `opacity: 0.5` 语义区分）；权限类与动作条件类不可操作暂统一归一化为该禁用态（只读展示不算禁用、过程态不套用），后期可考虑按原因细化。
  - 输入组件状态动效已确认（见 `docs/UI_STYLE.md` 第 3.2.1 节）：`hold` 按住期间背景保持 active 30% 派生、图标替换为 Lucide `refresh-cw` 并叠加顺时针 1.2s 线性旋转并在松开 / 取消后恢复；`timed_hold` 按下后以 50% 派生从左到右线性覆盖，覆盖满后 160ms 渐变回 20% 派生，冷却期间不可重复触发；`confirm` 首次点按后背景保持 active 30% 派生、50% 派生加载条满格从右向左按 `confirm_window_ms` 耗尽、图标替换为 Lucide `pointer` 食指提示图标并按 0.8s 周期缩放（缩 120ms / 放 120ms / 停 560ms），耗尽或取消时 160ms 恢复，窗口内再次点按瞬间填满后 160ms 恢复并立即恢复原图标。
  - 悬停与键盘操作已确认（见 `docs/UI_STYLE.md` 第 3.2.1 / 3.2.2 节）：普通按钮与 `switch` 的 1px 细边框在鼠标悬停时由 `50% 按钮主题色 + 50% 页面背景` 提亮为 `67% 按钮主题色 + 33% 页面背景`，过渡 `80ms ease-out`；仅细边框变化，加厚边、按钮面、图标、文本、副文本与类型标记不变；禁用态不响应。当前版本不专门支持键盘操作：不设 `:focus-visible` 焦点态、不实现键盘触发（已删除原焦点样式规则）。
  - 输入组件图标已确认：预设未配置图标时使用 Lucide `circle`（`switch` 状态图标除外，见 `docs/UI_STYLE.md` 第 3.2.1 节）；图标清单与选择方式已定为全量 Lucide 英文名、首次渲染时懒加载单个全量图标包、选择器常用分组 + 中英文搜索，见 `docs/UI_STYLE.md` 第 3.13 节。
  - 动作请求反馈已确认（见 `docs/UI_STYLE.md` 第 3.2.1 节）：发送中仅图标颜色由 100% 按钮主题色瞬切为 50% 派生（无过渡）；结果反馈在图标位以双图标叠放交叉淡化显示 Lucide `check`（成功）/ `x`（失败）/ `question-mark`（`result_unknown`，无圆圈版本），`50ms` 淡入 + `100ms` 静态显示 + `50ms` 淡出还原（总计 200ms），其余视觉不变；`hold` 松开发送、`confirm` 再次点按发送，不与自身动效冲突；`switch` 不显示成功结果图标（成功由遥测驱动的过渡态承接），失败与未知走 3.3 弹框（点击 → 发送中 → 成功过渡态 / 失败或未知弹框）；演示位于 `web/design/buttons.html`。`switch` 同时支持单动作切换与拆分开 / 关两动作，具体配置随 schema 确定。
  - 界面级弹框已确认（见 `docs/UI_STYLE.md` 第 3.3 节）：直角不切边；按钮面 20% 派生、四边 1px 50% 派生细边；16px 字号与左侧图标（图标 100% 主题色），右侧 50% 派生 `x` 图标点击提前关闭；背景 30% 派生进度条按剩余时间从右向左减少并在 5s 后自动关闭；进入 / 退出仅以 `opacity` 淡入淡出 `120ms ease-out`。场景：限流 `Moderate` + `triangle-exclamation-point` +「操作过于频繁，请稍后再试」；未知结果（`result_unknown`）`Critical` + `question-mark` +「操作结果未知，请确认后再试」；发送失败 `Critical` + `x` +「操作发送失败，请重试」。演示位于 `web/design/dialogs.html`。
  - 数值显示组件（`value`）已确认（见 `docs/UI_STYLE.md` 第 3.4 节）：按实际高度分 `small / standard / large / xlarge` 四档（不设 `display`），标签字号为主字号 − 6px（`small` 下与单位统一为 − 2px）、单位为主字号 − 2px；说明文本与单位使用 `Base 80% 派生`（`80% Base + 20% 页面背景`），数值使用 `Bright`；支持横排 / 上标下值 / 三行三种排版，三部分视作同一矩形内容块左对齐并整体垂直居中，标签与下一行间距 6px、三行时数值与单位间距 2px；尺寸足够时按排版 1 → 2 → 3 优先级选择，均放不下时逐级降字号档位（最低 `small`）重试，仍放不下则保留纵向放得下的最小字号组合并标记溢出；可选右侧状态色警示灯（宽 = 档位按钮底边厚度 × 2，`small` 6px / 其余 8px，上、下、右各距内边框 6px，可用 3.1.3 完整配置配色集合），存在警示灯时自适应排版以文本与警示灯左侧留 3px 不冲突为前提，再按 1 → 2 → 3 优先级尽可能保留靠前排版与较大字号。
  - 进度条组件已确认（见 `docs/UI_STYLE.md` 第 3.5 / 3.6 节）：`progress_bar` / `progress_segmented` / `progress_fill` 共用 `value` 的尺寸档位、最小高度、参考尺寸、字号与内边距；说明文本 `Bright`、数值主题色（3.1.3 完整配置配色集合）、单位 `Bright 80% 派生`，派生色与页面背景混合；bar / segmented 宽时为两行（左文本、右数值 + 单位，第二行条体），窄时数值 + 单位整体换行左对齐、条体变第三行，标题区与条体整体垂直居中；`progress_bar` 条体高度 `small 6 / standard 8 / large 10 / xlarge 12px`，`progress_segmented` 每档 +2px（8 / 10 / 12 / 14px）、段间距 2.5px、余数格按 `20% + 80% × 余数` 在未点亮与完全点亮间混合；`progress_fill` 不设独立轨道与条体行，填充层为 20% 主题色派生、横向右边界 / 纵向上边界加 2px 50% 派生描边，仅 fill 支持 `auto` / 横向 / 纵向布局。`progress_circle` / `progress_circle_segmented` 按短边套用同四档，非正方形时按短边正方形居中绘制；环边框 `6 / 8 / 10 / 12px`，文字继承同档字号并在放不下时逐级降档、`small` 仍放不下才隐藏；`progress_circle` 为完整圆环平头 + 前沿 2px `Bright` 描边；`progress_circle_segmented` 段间隙 2.5px、不加厚、余数段混色；环形进度条仅保留这两种风格，其余探索风格不引入。
  - 数值趋势曲线（`trace`）已确认（见 `docs/UI_STYLE.md` 第 3.7 节）：当前采用面积折线风格；图表铺满整个内框（含标题文字区域，文字叠在曲线上方），折线与面积贴合内框四边；尺寸档位与字号沿用 `value` 四档，说明文本 `Bright`、数值与折线主题色、单位 `Bright 80% 派生`，数值外加 `0.3px` 描边（组件背景开启时取组件背景色，关闭时取页面背景色），面积填充为主题色 20% 派生（与页面背景混合）；数据按 `0–100%` 映射到内框高度，折线 `2px`、无采样点 / 末端圆点与坐标轴网格；采样数据与窗口长度作为后续 schema 配置的一部分，不在视觉规范定死。
  - 状态灯（`lamp`）已确认（见 `docs/UI_STYLE.md` 第 3.8 节）：实心警示灯方块 + 主文本 + 右对齐提示文字（默认示例 `开` / `关`）；可选配色按 3.1.3 完整配置配色集合，方块 100% 配色，主文本 `Bright` / 700 / 行高 1.05，提示文字 80% 配色 + 20% 页面背景 / 700 / 行高 1 / 字距 0.06em；尺寸沿用显示组件四档（small / standard / large / xlarge，最小高度 32px），主文本与提示文字同字号（16 / 18 / 22 / 26px），文本右侧内边距 8 / 12 / 14 / 16px，方块左侧固定 12px、与文本间距固定 8px；方块高 = 主文本行高（字号 × 1.05），宽 = 主文本行高 × 0.618 固定不变；默认单行提示右对齐，宽度不足时提示换行到主文本下方并与主文本左对齐，方块高度扩展为两行文字总高、宽度不变；动态缩放与溢出兜底沿用数值组件规则；不设状态切换过渡、闪烁、呼吸等动效，始终静态显示。
  - 静态标题（`title`）已确认（见 `docs/UI_STYLE.md` 第 3.9 节）：只读单行标题，支持左 / 中 / 右三种对齐；配色支持 3.1.3 完整配置配色集合（默认 `Bright`）；主文本与 1px 分界线同色，分界线自动填充未显示文字区域（左右按对齐方向单侧填充、居中两侧等分），文字与分界线间距为同档主字号 50%；支持 `small / standard / large / xlarge / display` 五档尺寸（最小高度 32px，display ≥ 120px 不设上限；字号 16 / 20 / 24 / 28 / 32px，左右内边距 8 / 10 / 12 / 14 / 16px）；单行超长省略号截断，分界线收缩至 0 宽时隐藏。
  - 文本（`text`）已确认（见 `docs/UI_STYLE.md` 第 3.10 节）：只读文本，顶部左对齐、自动换行、不限行数；支持显式 `\n` 换行与英文常规断词；支持 `small / standard / large / xlarge` 四档（最小高度 32px，字号 14 / 16 / 20 / 24px，行高 1.4，字重 400，内边距上下左右 3/8、2/10、4/12、6/14px）；颜色与 `title` 相同，支持 3.1.3 完整配置配色集合（默认 `Bright`）；空文本时居中显示所选配色 50% 派生的 `<EMPTY>`；文本作为特例，缩放处理（`自动降尺寸` 逐 1px 降至下限 12px / `锁定尺寸`）与溢出处理（`滚动条` / `自动滚动`）为两个独立配置，仅在缩放后仍超出内框高度时触发；滚动条宽 6px、滑块为 50% 文字色派生、轨道透明（当前形态先定下，后续可调整）；自动滚动 24px/s 向上循环、首尾各停顿 900ms、不显示滚动条；自动滚动时按住 / 触摸或滚轮暂停，松开 / 停止 900ms 后从当前位置继续。
  - 通用静态组件（`icon` / `line`）已确认（见 `docs/UI_STYLE.md` 第 3.11 / 3.12 节）：`icon` 支持按钮七档尺寸（micro / compact / small / standard / large / xlarge / display，图标边长对应主字号 12 / 14 / 16 / 20 / 24 / 28 / 32px），Lucide 线性图标、2px 描边、圆头圆角、组件内居中，默认配色 `Bright`，非法 / 缺失图标回退 `circle`，外边框沿用 3.1.2；`line` 固定 1px 线宽，无背景，按高 ≥ 宽 × 1.2 自动判定竖线否则横线，无显式方向覆盖，主题色走完整配置配色集合（默认 `Base`），仅支持 20% / 50% / 80% / 100% 派生强度（默认 50%），无尺寸档位。
  - 组件背景开关已确认（见 `docs/UI_STYLE.md` 第 2.3 / 3.1.2 节）：使用 `Background + (14, 14, 14)` 的组件（`value`、进度条、环形进度条、`trace`、`lamp`、`title`、`text`、`icon`）默认填充该背景，并支持配置关闭；关闭后直接露出页面背景；所有派生色规则固定以页面背景为混合基底，不随背景开关变化。
  - 不可用原因提示已确认：运行态轻点被禁用的输入组件时，以界面级弹框（`Moderate` + Lucide `ban`）提示具体原因，不发送动作；过程态不提示（见 `docs/UI_STYLE.md` 第 3.2.1 / 3.3 节）。
  - 普通按钮（`tap` / `hold` / `timed_hold` / `confirm`）只绑定一个固定动作，不随状态切换动作；`switch` 例外，支持单动作切换与拆分开、关两动作（动作结构统一为 `on` / `off` 两字段）。状态映射（简化版）覆盖主文本、图标、`color`、可用性与固定不可用原因，按条件列表顺序第一条命中生效（见 `docs/UI_COMPONENTS.md` 第 1.4 节、`docs/UI_ARCHITECTURE.md` 第 3.1 节与 `docs/UI_SCHEMA.md`）。
  - 通用组件配置与绑定 schema 已定（见 `docs/UI_SCHEMA.md`）：预设顶层全局 `style`、网格布局与 `placement`、`title` / `text` 单字符串绑定、显示与静态组件、进度条系列、`value` / `warning_lamp`、`lamp`、`trace`、输入组件与 `switch` 的 `config` / `binding` / `action`；数值显示组件提供 `multiply` 线性显示缩放，复杂单位换算交给特化组件；绑定可用性拆分（可选成对字段 `enabled_path` + `enabled_cases`）与 Availability 四态映射见该文档第 15 / 16 节。
  - 画布缩放与适配已定（见 `docs/UI_ARCHITECTURE.md` 第 2.3 节）：`zoom_mode: "manual" | "fit"` + `zoom`，手动范围 `50%..200%`、步进 `5%`、默认 `100%`；`fit` 按视口可用宽高计算并夹取到 `50%..200%`，视口变化时自动重算，手动调整切回 `manual` 保留当前比例；画布小于视口居中、超出滚动；全局浏览器本地持久化，不写入预设。
  - 面板编辑与切换规则已定（见 `docs/UI_ARCHITECTURE.md` 第 2.2 / 4 节）：初版编辑模式支持完整编辑并与 JSON 导入导出互通；同一 `context_id` 仅唯一绑定一个预设，额外手动页面不填 `context_id`；钉住状态按浏览器本地 `{ active_preset_id, pinned }` 持久化；初版仅实现 17 个通用组件，特化组件后置；组件不声明最小尺寸。
  - 已定：重复 `context_id` 保存/导入直接拒绝并提示冲突；`switch` 与输入组件绑定新增可选成对字段 `enabled_path` + `enabled_cases`（不写保持原行为），`Availability` 四态映射见 `docs/UI_SCHEMA.md` 第 15 / 16 节（日志实测 `ifcs_coupled` 四种 `(enabled, active)` 组合均出现，`ifcs_cruise_mode` 现有日志恒为 `(false, false)`）。
- Phase 2 通用组件 UI（17 个通用组件已实现，源码位于 `web/src/ui/`）：
  - 基础层已落地：Lucide 图标按需懒加载（`UiIcon`）、尺寸档位/主题变量/元素尺寸观察工具、进度与配色区间工具、按钮布局与溢出计算、预览页 `web/ui-preview.html`（已覆盖全部组件、弹框与占位）；
  - 通用显示组件：`title`、`text`、`value`、`progress_bar`、`progress_segmented`、`progress_fill`、`progress_circle`、`progress_circle_segmented`、`trace`、`lamp`，覆盖视觉档位、背景/外边框、配色与 `color_range`、无有效数据占位、`multiply`、分段余数混色、横 / 纵方向、环形按短边绘制与文字降档隐藏、曲线窗口与断点、警示灯、文本降尺寸/滚动等规则；
  - 通用静态组件：`icon`、`line`，图标缺失/非法统一回退 `circle`；
  - 通用输入组件：`tap`、`hold`、`timed_hold`、`confirm`、`switch`，覆盖横向 / 纵向两套尺寸档位、文本溢出处理与类型标记、禁用态与不可用原因事件、发送中与结果图标反馈、`hold` 按住旋转、`timed_hold` 冷却覆盖、`confirm` 确认窗口与外部取消、`switch` 状态配色 / 过渡态 / 固定主题色以及 `on` / `off` 动作选择；仅发出浏览器显式手势事件，不直接调用游戏；
  - 界面级弹框（`UiNotice`，四类场景 / 5s 自动关闭 / 淡入淡出）与非法配置 / 未注册占位（`UiPlaceholder`，含窄宽退化）已实现；
  - 组件测试位于 `web/tests/uiTitle.test.ts`、`uiIcons.test.ts`、`uiBasics.test.ts`、`uiProgress.test.ts`、`uiTrace.test.ts`、`uiButtons.test.ts`、`uiChrome.test.ts`；
  - 已落地新预设 schema 与面板基础渲染：
    - `contracts/presets/v1/preset.schema.json` 按 `docs/UI_SCHEMA.md` 替换：覆盖 17 个通用组件 config / binding / action、网格 `placement`、全局 `style`、`layout` / `style` 默认值补齐与未知组件占位分支；语义校验含重复实例 id、网格越界、`min`/`max`、`multiply` 与 `show_percentage` 互斥；`enabled_path` + `enabled_cases` 成对与互斥规则已进入 schema；
    - 契约示例 `default.json`、`action-buttons.json` 更新为新组件；旧 Phase 1A 组件实现移除；
    - 组件 manifest / 注册表 `web/src/components/registry.ts` 接入 17 个 manifest，使用共享 schema 校验组件配置与实例；未知组件 / 非法配置显示 `UiPlaceholder`；
    - 面板基础渲染 `PresetRenderer` / `ComponentRenderer` / `BoundTrace` / `BoundInput` 按 `layout` 与 `placement` 绝对定位，覆盖 17 个组件状态绑定、`switch` 四态、`value` 警示灯与 `trace` 采样；输入组件经现有连接与 `actionRuntime` 发送动作，含权限 / 连接门控、不可用提示、发送中与结果反馈、5 秒结果未知标记与界面级弹框；
    - 面板壳与画布：常驻栏展示连接/权限/上下文（自动或已钉住）、预设切换与钉住按钮、编辑布局与设置入口；常驻栏按视口宽高比在顶部横栏与左侧竖栏间自适应切换（进入左栏 1.25、退回顶部 1.15 滞回；左侧竖栏默认收起为约 60px 仅图标栏，展开约 184px 显示图标+完整文字，状态经 `sc-remote.rail-settings.v1` 持久化；收起态预设图标先展开侧栏，钉住/编辑/设置保持 40px 高图标按钮并保留可访问名称），抽屉遮罩、提示与视口测量以常驻栏以外内容区域为锚点；设置抽屉提供画布缩放（`manual | fit`、50%–200%、5% 步进、视口变化重算、`sc-remote.canvas-settings.v1` 本地持久化）与预设导入/导出/恢复默认/删除；
    - 多预设与上下文：本地预设集合持久化、`context.changed` 消费与 `context_id` 映射自动切换、无匹配回退手动预设、手动切换/钉住、`{ active_preset_id, pinned }` 本地持久化与失效回退、重复 `context_id` 拒绝；连接断开清空上下文；
    - 编辑模式：顶栏编辑开关与编辑抽屉；画布拖动/缩放按整数格吸附、最小 `1×1` 格、选中高亮与缩放手柄、编辑态拦截组件动作；新增组件默认尺寸（静态/输入 `2×1`、显示 `4×2`）放首个空位，无空位拒绝并提示；组件上移/下移、删除、placement 数值编辑；预设元数据/`style`/`layout` 编辑；`SchemaForm` 按 schema 生成 17 个组件的 `config` / `binding` / `action` 结构化表单（含条件列表增删与可用性拆分切换）并提供 JSON 编辑切换；每次有效修改即时校验保存，撤销/重做按编辑会话维护；
    - 测试位于 `web/tests/features.test.ts`（已更新）、`web/tests/presetBinding.test.ts`、`web/tests/panelShell.test.ts`、`web/tests/railPlacement.test.ts`、`web/tests/railLayout.test.ts`、`web/tests/railSettings.test.ts`，前端 typecheck、Vitest 与生产构建通过。
    - 主题设置：设置抽屉新增「主题」分区，支持跟随厂商 / 指定主题模式切换与色卡下拉（带色块预览），即时生效并持久化；
    - 全局提示：新增 `notices` Store 与 `PanelNotices`，同一时刻只显示一条 `UiNotice`，重复提示去重并按队列顺序展示（上限排队），WS 连接建立/断开时清空；`BoundInput` 不再各自渲染弹框，改为上报全局队列。
  - 预设帮助与语义资产（已落地）：
    - 语义目录 `catalog/presets/v1/`：17 个通用组件的职责、适用/不适用、字段语义、可校验示例与易错点，通用概念条目 `concepts.json`，诊断规则 `validation-rules.json`；覆盖率测试约束 schema 每个配置字段必须有说明、无多余字段、与注册表一致、示例全部通过预设校验；
    - 独立状态路径目录 `catalog/paths/v1/`：人工语义覆盖层按领域分文件，`tools/gen_path_catalog.py` 从 v2 状态 schema 派生路径/类型/presence 并合并生成 `paths.json`，一致性测试校验产物与源同步；当前仅标注常用路径（含全部 IFCS Availability 成对字段并覆盖 8 个内置上下文），未标注路径仍列出但不阻断使用；
    - 预设校验诊断：`validatePreset` 返回 `errors` 与 `warnings`（稳定代码、JSONPath 位置与说明），区间非严格递增与未知状态路径只告警不阻断；`validatePresetCollection` 校验跨预设 `context_id` 唯一；共享测试向量位于 `tests/fixtures/preset-validation-cases.json`；
    - 静态动作目录 `catalog/actions/v1/actions.json`：常用动作子集（标签、说明、关联状态路径），不固化实时白名单与 `holdable`；
    - 编辑器帮助接入：新建组件选择菜单显示职责与适用/不适用提示；`SchemaForm` 按语义目录与概念条目显示中文字段标题、逐项说明与示例；绑定/动作区域提供折叠说明；`path` / `enabled_path` 改为状态路径选择器（中文标签、类型、单位、当前值、搜索选择与未知路径告警）；测试位于 `web/tests/presetCatalog.test.ts`、`web/tests/pathCatalog.test.ts`、`web/tests/presetValidation.test.ts`、`web/tests/actionCatalog.test.ts`、`web/tests/presetHelpUi.test.ts` 与 `tests/test_path_catalog.py`。
  - 实时动作规格推送：`contracts/v2/messages.schema.json` 新增 `action.specs`（`action_name` / `category` / `holdable`，可选 `game_connection_id`）；服务端在实时游戏连接建立/断开时广播并经 `RealtimeHub` 保存最新快照，新订阅在快照与上下文补发后收到；浏览器新增 `actionSpecs` Store，`BoundInput` 对 `tap` / `confirm` 在 `holdable` 时发送 `hold_ms: 50`，`hold` / `timed_hold` 已知非 holdable 禁用，`switch` 任一动作已知 holdable 禁用；WS 断开/换连接清空规格；
  - 默认预设、使用文档与扩展组件示例（已落地）：
    - 正式默认预设集合 [`contracts/presets/v1/defaults.json`](../contracts/presets/v1/defaults.json) 覆盖通用只读预设「竖屏总览」与 8 个内置上下文场景预设，首次启动与「恢复默认」加载整个集合，上下文自动切换直接命中对应场景预设；默认集合按 16 寸竖屏副屏重排为 16×24 网格 / `cell_size: 60`（组件位于上半屏第 0–11 行，下半屏第 12–23 行留空；覆盖全部 17 个通用组件，含环形 / 分段进度与 hold / timed_hold 测试组件；所有 `switch` 的 `enabled_path` / `enabled_cases` 留空以保持可用），`web/tests/features.test.ts` 同步校验；
    - 使用指南 [`docs/USAGE.md`](USAGE.md) 覆盖启动预检、本机管理、设备配对、面板操作、默认预设、动作安全、编辑与主题、开发者扩展组件与常见排障；
    - 代码级扩展组件示例 `speed_kmh@1`（`web/src/examples/` + `contracts/presets/v1/examples/custom-component.json` + `web/tests/extensionComponent.test.ts`）：注册表新增 `registerComponent` / `unregisterComponent` 与统一扩展组件属性，渲染器动态渲染扩展组件并复用占位/非法配置机制，`main.ts` 启动时注册示例；
  - UI 样式测试轮（已落地）：
    - 新增测试专用组件矩阵页 `web/ui-matrix.html`（Vite 测试服务提供，不进入发布版 dist）与 Playwright 用例 `web/e2e/ui-style.spec.ts`：按精确像素渲染全部通用组件、占位、弹框与档位边界用例，自动检查档位、组件外框尺寸、文本越界/裁剪、文本与警示灯重叠、环形圆环边长与中心文字是否显示；
    - 面板场景覆盖 960×1440 竖屏副屏（含 150% 缩放）、1440×900 / 1920×1080 桌面宽屏、800×1200 移动端与设置抽屉、`cell_size=36` 细网格预设（24×40 网格、开启外边框）与编辑网格；截图与审计 JSON 输出到 `web/test-results/ui-review/`（已忽略），已结合多模态截图走查；
    - 修复两处真实浏览器布局缺陷：`useElementSize` / `useElementHeight` 改用含 padding / 外边框的布局尺寸（`offsetWidth` / `offsetHeight`）替代 ResizeObserver `contentRect`，修复档位边界（如 44/60/80/120px）在真实浏览器中被扣掉 6–8px 后判档偏小、环形圆环被二次扣除外沿而偏小的问题；`UiProgressCircle` / `UiProgressCircleSegmented` 将中心文字适配测量的 ref 从覆盖整圆的 `.ui-progress-circle__center` 改到实际文字块 `.ui-progress-circle__text`，修复中心文字在所有尺寸下恒被隐藏的问题（135×150 等尺寸现按规范降档显示）；
    - 规范空白已定稿并落地（2026-12-30，见 `docs/UI_STYLE.md` 3.2.1 / 3.4.5 / 3.5.1 / 3.8.3）：`progress_bar` / `progress_segmented` 高度不足兜底按「压缩间距与内边距（标题区间距、标题区行间距压至 2px，其余到 0）→ 隐藏单位 → 隐藏说明文本」逐级尝试并保持数值与进度条本体可见；输入组件最小实际高度为 `20px`（`micro` 档实际覆盖 `20–23px`），预设校验新增 `E_INPUT_MIN_HEIGHT` 并登记到校验规则目录与共享测试向量，编辑态拖动缩放与新增组件按 `ceil(20 / cell_size)` 格限制最小高度；`value` / `lamp` 溢出兜底在内容区右侧显示 `Bright 50% 派生` 省略号 `…`（`value` 带警示灯时位于警示灯左侧 3px 外）并遮住被裁切文本。
    - 交互态测试补全与悬停修复（2026-12-30）：`web/e2e/ui-style.spec.ts` 新增交互态用例，覆盖悬停 / 按下 / 禁用悬停、`hold` 图标替换与旋转及移出取消、`timed_hold` 覆盖层推进与 160ms 恢复、`confirm` 倒计时 / 二次确认 / 超时取消、发送中图标变色与成功 / 失败 / 未知结果图标 200ms 反馈时序；测试发现按钮悬停细边提亮因 `--ui-btn-thin` 来自根节点内联变量而无法被同名 CSS 变量覆盖，改为直接覆盖 `::before` 细边颜色并保持 `switch` 左侧粗边状态色不变，已写入 `button.css` 并覆盖切换按钮回归断言；
    - CI 已接入真实浏览器 E2E 与 UI 样式矩阵（`.github/workflows/ci.yml`）：安装 Playwright Chromium 与 `fonts-noto-cjk`，运行 `npx playwright test`（仅几何与样式断言，不启用截图基线），并上传 `web/test-results/ui-review/` 走查产物；
    - 按钮纵向布局竖排文本探针（测试用，未改生产布局逻辑）：`web/src/ui/matrix/orientationProbe.ts` **仅评估 auto 判定为纵向布局的按钮**，在相同纵向按钮尺寸 / 档位 / 图标与副文本槽位约束下，模拟文本改为竖排（字步进 = 字号、列宽 = 字号 × 1.1，按可用高度分列）；**只认单列结果**：竖排文本如果触发多列换行，一律不计入更优或修复截断。矩阵页 `?suite=orientationProbe` 对照渲染当前纵向按钮与测试模拟竖排文本，报告输出 `web/test-results/ui-review/orientation-probe.json`。已验证 tap / hold / timed_hold / confirm / switch：此前 80×160「投放干扰弹」等提升字号或 120×200 switch 28→32px 的用例均需 2 列，按单列口径全部排除；当前用例集中没有任何单列竖排能放得下且字号大于横排文本，单列竖排（如 tap 28×69「外部灯」、28×81「锁定目标」）只修复截断、字号不变，不算更优；副文本槽位（HOLD / DELY / CONF / ON）在竖排模拟中仍保留并可见。
  - 真实浏览器 E2E、预设版本迁移框架与连接诊断 / 管理入口增强（已落地）：
    - Playwright 真实浏览器 E2E（`web/playwright.config.ts`、`web/e2e/`）：夹具服务 `web/e2e/server.py` 启动真实面板 / 管理入口 / WebSocket 服务并注入可控合成遥测与 FakeActionTransport；覆盖配对核对码 / 授权期限 / 设备标签 / 权限升降与撤销、8 个上下文自动切换与钉住、设置抽屉缩放 / 主题 / 连接诊断与刷新持久化、编辑模式位移保存 / 撤销重做 / 动作拦截、移动端竖屏常驻栏、动作成功 / 限流 / 失败提示与审计筛选；
    - 预设版本迁移框架（`web/src/presets/schema.ts`）：`migratePreset` 按版本逐级迁移并校验步进结果，高于当前版本或缺步迁移在导入时报 `E_MIGRATION`，补齐迁移链单测与拒绝未知版本基线；
    - 面板连接诊断：设置抽屉汇总遥测连接 / 重连 / 会话权限与到期 / 游戏连接与状态版本 / 快照 / 上下文原因与优先级 / 实时动作规格 / 当前预设与钉住状态；
    - 管理入口增强：批准配对时可选单会话授权期限（60 秒–24 小时，默认取服务端配置，Cookie 有效期跟随本次期限）、活动会话展示设备标签（配对请求 `device_label`，不进入会话契约）、审计接口与页面支持按动作名 / outcome / `client_ref` / limit 筛选；WebSocket 拒绝握手改为接受后以 4401/4403 关闭，使浏览器能识别会话失效并回到配对页；
  - Windows 便携试用包（已落地）：
    - 产品版本独立为 `server/src/sc_remote/version.py`（当前 `0.1.0-alpha.1`），`run.py --version` 与管理入口 `/api/status` 暴露版本与冻结包标记；`websockets` 移入运行时依赖；
    - 新增 `server/src/sc_remote/paths.py` 统一源码 / PyInstaller 冻结包资源与数据路径：运行时资源取冻结包 `_internal`，`.env` 与相对录制 / 用户色卡路径相对 exe 同目录，用户色卡默认 `exe 目录/themes/user`；
    - `tools/build_package.py` 用 `packaging/sc-remote.spec` 生成 PyInstaller onedir 便携包并打包为 `dist/sc-remote-<版本>-win-x64.zip` 与 `.sha256`，附带 `start.bat`、`check.bat`、`README.txt`、`USAGE.md`、`licenses/` 与 `build-info.json`；
    - `tools/smoke_test_package.py` 对解压后的包执行 `--version`、`--check`、真实启动、面板与管理入口 HTTP、未授权 WebSocket 4401 与口令不泄漏检查；`.github/workflows/release.yml` 在 Windows runner 上手工或 `v*` tag 构建并上传产物；新增 `tests/test_paths.py`；
  - 发布版 Agent 知识库与随包校验器（已实现，Windows 打包与烟测待实机/CI 验证）：
    - `catalog/agent/v1/entry.json` 维护入口模板；`tools/export_agent_kb.py` 从 `catalog/`（含 `ui-packs/v1/`）、契约与共享测试向量生成自包含知识库到 `build/agent-knowledge-base/`（产物不入仓，`--check` 防漂移），生成内容与确定性由 `tests/test_agent_kb.py` 约束；契约见 `docs/CONTRACT_AGENT_KB.md`；
    - 独立 Go module `tools/presetcheck/` 构建 Windows 单文件校验器 `sc-remote-preset-check.exe`，运行时从 `../data/` 读取 schema 与路径目录，规则对齐前端并与共享测试向量逐例对拍；
    - `tools/build_package.py` 把 `agent-knowledge-base/` 放进主包 exe 同级并另出 `dist/sc-remote-agent-kit-<版本>-win-x64.zip` 与 `.sha256`；`tools/smoke_test_package.py` 校验主包与独立包的知识库文件并运行校验器样例；CI 接入 Go 测试与导出检查，发布工作流接入 Go 构建与两个包的烟测/上传；
  - 剩余：特化组件与录制管理等按需推进（`ifcs_cruise_mode` 的实机行为已在 `sc-data-interface-test` / `sc-data-interface-docs` 项目中记录，不再列为待补测）；真实 Windows 游戏机 / 手机平板触摸 / 长时间运行的 M7 发布验收尚未按清单完成；Agent 知识库与校验器的 Windows 实机打包/烟测结果仍待在 Windows runner 或宿主机确认（WSL 侧导出、Go 单测与共享向量校验已通过）。
- 本地检查结果：Python 侧 lint、format、mypy strict、pytest 覆盖率门槛全部通过；前端 typecheck、Vitest 与生产构建通过。具体数量与覆盖率以本地命令输出和 CI 为准，不在本文手写。

## 已确认决策

1. 采用 `contracts/v2/messages.schema.json` 作为当前契约基线（Normalization v2：描述符派生通用状态树、`schema_version: 2`、独立 `game.events` 通道），`contracts/v1/` 仅作历史保留；预设 schema 位于 `contracts/presets/v1/preset.schema.json`。
2. Phase 1A 浏览器技术栈：Vue 3 + TypeScript + Vite；Naive UI + 自定义 CSS；Pinia + Vue Router + VueUse；Vitest + `@vue/test-utils` + happy-dom。
3. 游戏口令来源：环境变量或本机私有 `.env`（`SC_REMOTE_GAME_PASSPHRASE`，兼容 `SC_TELEMETRY_PASSPHRASE`）；自动读取游戏 `attributes.xml` 后续再定。
4. 局域网监听切换：重启面板监听器在回环与局域网绑定之间切换；不自动修改防火墙。
5. 当前前端 UI 仅作 Phase 1A 验证用，不作为后续设计方向；后续界面/组件设计前先向用户确认。
6. 面板界面架构采用「常驻顶栏 + 全区域画布 + 通用组件 / 特化组件分层」，约定见 `docs/UI_ARCHITECTURE.md`；视觉语言当前进展见 `docs/UI_STYLE.md`（通用输入组件与数值显示组件基础规范已收敛）。
7. 初版通用组件为显示组件 `title`、`text`、`value`、`progress_bar`、`progress_segmented`、`progress_fill`、`progress_circle`、`progress_circle_segmented`、`trace`、`lamp`，静态组件 `icon`、`line`，输入组件 `tap`、`hold`、`timed_hold`、`confirm`、`switch`（共 17 个）；不设统一组件外壳，仅共享 1px 边框与基础背景填充，约定见 `docs/UI_COMPONENTS.md`。
8. 视觉风格初版仅深色主题，且颜色主题只影响面板（配对/管理页固定基线主题）；厂商 HUD 色板作为颜色主题、支持固定与跟随载具两种模式，非颜色视觉风格不随厂商变化，约定见 `docs/UI_STYLE.md`。
9. 不做 `prefers-reduced-motion` 的动效降级响应：游戏本身的动态反馈更多，界面单独降级意义有限；输入组件动效按 `docs/UI_STYLE.md` 既定规则实现。
10. 输入组件可用性绑定支持可选成对字段 `enabled_path` + `enabled_cases`（不写保持原行为），`switch` 以 `path`（`.active`）与 `enabled_path`（`.enabled`）表达 `Availability` 四态，规则见 `docs/UI_SCHEMA.md` 第 15 / 16 节。
11. 配置帮助与 Agent 辅助：页面内帮助分两层（新建组件选择提示、配置项逐项说明与路径选择器）；语义目录、状态路径目录、静态动作目录与校验规则/测试向量为语言无关共享资产，页面与发布版 Agent 知识库共用，不另写第二份文案；暂不做内置 Agent；发布版知识库须自包含并兼容通用 Agent，只产出/修改预设 JSON，不提供动作触发能力，也不固化实时白名单。
12. 发布版 Agent 知识库交付形态：统一由 `tools/export_agent_kb.py` 生成 `agent-knowledge-base/`（`AGENTS.md` + `manifest.json` + `reference/` + `data/` + `bin/`），生成物不入仓；随主包放在 exe 同级并另出独立包 `sc-remote-agent-kit-<版本>-win-x64.zip`；随包校验器用 Go 独立 module 只出 Windows 单文件，运行时从 `../data/` 读取 schema 与路径目录；不做运行时导出端点，知识库随仓库版本发布。

## 已知缺口 / 未开始

- Phase 1B 实机动作按钮导入已确认可用；完整异常结果码、限流与断线重试场景的实机覆盖可按需补验。
- Phase 2 前置轨道 A、B 与轨道 C 服务端加载链及前端主题解析/Store 已落地；通用组件 UI（17 个通用组件、界面级弹框与占位）、新预设 schema、组件 manifest/注册表、面板基础渲染、常驻栏（顶部/左侧自适应，左侧可收起/展开）、画布缩放/适配、多预设与上下文自动切换/钉住、编辑模式、正式主题设置界面、实时动作规格推送与 `tap` / `confirm` 的 `holdable` 处理、预设语义目录/状态路径目录/静态动作目录、校验诊断与共享向量、编辑器两层帮助与路径选择器、正式默认预设集合、使用指南与开发者扩展组件示例、发布版 Agent 知识库与随包校验器已实现；剩余特化组件与按需推进项（`ifcs_cruise_mode` 已不在此列）按 `docs/UI_ARCHITECTURE.md`、`docs/UI_COMPONENTS.md`、`docs/UI_STYLE.md` 与 `docs/UI_SCHEMA.md` 实施。
- 通用输入组件视觉基础规范与交互态已收敛（含禁用透明度、hold / timed_hold / confirm 动效、悬停与键盘焦点细边框、发送中与结果图标反馈）；数值显示（`value`）、进度条（`progress_bar` / `progress_segmented` / `progress_fill`）、环形进度条（`progress_circle` / `progress_circle_segmented`，含 `reverse` 逆向填充与始终显示的前沿 Bright 指示条）、数值趋势曲线（`trace`）、状态灯（`lamp`）、静态标题（`title`）、文本（`text`）、图标（`icon`）与分隔线（`line`）视觉规范均已收敛；无有效数据（缺失 / 非数值 / STALE）占位与非法配置 / 未注册组件占位规则已确认（见 `docs/UI_STYLE.md` 3.1.4）；编辑模式网格边界描边与数值组件表单 / 路径选择器编辑修正已落地。
- 契约详情规范化缓存已实现，但前端尚无契约详情显示组件；后续按组件契约与用户 UI 方向扩展。
- `ifcs_cruise_mode` 的实机行为已在接口测试 / 接口文档相关项目中测试记录，结论已同步到接口文档（`03-Flight.md`、`CHANGES.md`、`fields-registry.md`），父仓库过程计划 `PLAN_261229_IfcsCruiseFieldwork.md` 已结案归档。
- 组件外观包轨道 Windows 宿主机便携包实机验收（非 exe 工作目录启动、真实字体/样式与编辑操作、升级保留用户目录和参数文件、恢复内置）尚未执行，不能用 WSL/Linux 结果替代；发布确认后还需按流程归档预评估/实施计划并同步工作区根文档仓库。
- 录制管理/回放切换、HTTPS/WSS 等后续阶段未开始。
