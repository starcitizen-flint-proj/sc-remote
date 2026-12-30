> 类型：过程（P0 加载验证结论与基线报告，未冻结契约）
> 权威范围：sc-remote 组件外观包 P0 阶段的格式选择、运行时入口、预算与基线数据
> 失效条件：P1 启动后由正式 `CONTRACT_UI_PACKS.md` 与 SDK 文档接管
> 最后修改：2026-12-30

# 组件外观包 P0 报告

依据 `worklog/IMPL_261230_ScRemoteUiPacks.md` 的 P0 章节，在 `d0035b4` 基础上完成独立原型验证；原型位于 `web/pack-poc/` 与 `web/src/poc/ui-packs/`，不进入正式面板构建。

## 1. 结论（通过）

- **唯一推荐格式：IIFE 单文件**。`pack.js` 由独立 Vite 构建产出，`vue` 外置到宿主全局 `__SC_REMOTE_UI_PACK_RUNTIME__`；未触发 ESM + import map 路线。
- 同一份独立产物在 **Vite 开发页**与 **FastAPI 提供的生产构建**中均可替换并恢复单个组件（`value@1`、模拟 `confirm@1`），无第二份 Vue、无残留样式、无未处理异常。
- 生产宿主构建经 `import * as Vue from "vue"` + `Object.assign` 暴露命名空间，实测模板所需的 `openBlock`、`createElementBlock`、`createElementVNode`、`toDisplayString` 等 10 个辅助函数全部存在（`missingRuntimeHelpers=[]`）。
- P0 测试结果：Playwright **17 passed**（Vite 开发 / FastAPI 生产各 8 个行为用例 + 1 个性能基线）；Vitest 新增 7 个 POC 单测通过；Python POC 单测 9 passed。

## 2. 复查与基线

- 组件键：`title@1`、`text@1`、`icon@1`、`line@1`、`value@1`、`progress_bar@1`、`progress_segmented@1`、`progress_fill@1`、`progress_circle@1`、`progress_circle_segmented@1`、`trace@1`、`lamp@1`、`tap@1`、`hold@1`、`timed_hold@1`、`confirm@1`、`switch@1`，共 17 个；默认预设 9 套覆盖全部 17 键（`reports/recon.json`）。
- 改动前基线：`web` 类型检查通过，Vitest 24 文件 / 279 用例通过；UI 样式矩阵 Playwright 17 用例通过；Python 276 用例通过，覆盖率 86.92%。
- 改动前正式构建体积：`web/dist` 5 文件，1,620,232 B（gzip 413,755 B）；其中主 JS 774,866 B（gzip 206,360 B），Lucide 懒加载 chunk 727,097 B（gzip 183,430 B）。详见 `reports/build-baseline.json`。
- 冻结条件：Chromium `156.0.8078.4`、视口 `1100×900`、`deviceScaleFactor=1`、`locale=zh-CN`、`timezone=Asia/Shanghai`、`colorScheme=dark`、UI 字体 Microsoft YaHei、等宽回退 DejaVu Sans Mono。
- 同状态流基准（120 次更新，3 次取中位数，`reports/performance.json`）：

| 环境 | 内置首帧 | 外部包首帧 | 内置平均更新 | 外部包平均更新 | 加载就绪中位数 |
| --- | --- | --- | --- | --- | --- |
| Vite 开发页 | 3.6 ms | 4.0 ms | 0.254 ms | 0.184 ms | 90.3 ms |
| FastAPI 生产宿主 |2.6 ms | 11.4 ms | 0.207 ms | 0.199 ms | 45.7 ms |

## 3. P0 定案项

| 议题 | P0 定案 |
| --- | --- |
| 加载格式 | 单文件 IIFE；构建 `external: ["vue"]`，全局映射 `vue -> __SC_REMOTE_UI_PACK_RUNTIME__`；运行时在 `script` 执行期间单次注册 |
| Vue 版本矩阵 | 实测宿主与包均使用 Vue **3.5.48**；清单元数据 `vue` 使用 `^major.minor.patch`，P0 校验 `^3.5.0` 兼容 3.5.48、拒绝 `^4.0.0`。P4 发布前需补齐/冻结更多版本矩阵 |
| 运行时导出 | 全局对象 = 完整 Vue 运行时命名空间（SFC 编译辅助函数齐全）+ `__scRemoteUiPack: { apiVersion: 1, register(payload), icons: { load(name) } }` |
| 注册导出 | `{ id, version, api_version, components: Record<"id@version", Component> }`；身份必须与清单一致，`components` 键集合必须与清单精确相等；一次加载只接受一次注册 |
| 输入入口 | 视图 props 含只读 `model`；输入模型提供宿主生成的原生事件处理器 `events`（如 `onClick`），包只绑定到一个可聚焦交互根元素，不接收 `holdMs`/方向/动作名/已确认标志 |
| 参数文件契约 | 独立 `ui-pack-settings/<id>.json` 语义在 P0 夹具验证：JSON 对象、按键校验、类型/范围/枚举/颜色错误按键回退默认并记录原因码，未知键忽略；整份非法 JSON 采用全部默认 |
| 修订号 | `revision = sha256(canonical({ manifest, settings: 有效合并值, files: { 相对路径: sha256 } }))[:12]`；有效参数或任意文件变化都会换修订号；回退到同一有效参数时修订号相同 |
| 等待上限 | 单包加载硬上限 **5000 ms**（覆盖清单、样式、脚本与注册等待）；P0 实测本地中位数 17–90 ms（Vite 首次预构建波动较大） |
| 文件预算 | 入口 `pack.js ≤ 256 KiB`；样式 `pack.css ≤ 128 KiB`；单资源 `≤ 512 KiB`；资源数 `≤ 64`；单包总计 `≤ 2 MiB` |
| 体积实测 | 原型包 6 文件共 **23,788 B**（gzip 13,881 B）：JS 6,195 B / CSS 7,025 B / 字体 9,028 B / 纹理 83 B / SVG 341 B / 清单 1,116 B；17 键默认包预计 JS+CSS 约 80–180 KiB，待 P4 复核 |
| 性能回归预算 | 外部包首帧 `≤ max(3× 内置首帧, 内置 + 30 ms)`；平均更新 `≤ max(3× 内置更新, 内置 + 1 ms)`；目标加载中位数本地 `≤ 1000 ms`、硬上限 `5000 ms`；实测外部包与内置基本持平 |
| 样式作用域 | 构建期所有规则前缀 `[data-sc-ui-pack="<id>@<version>"]`；`@keyframes`/`animation` 名统一加 `<id>-` 前缀；`@font-face` 字体名必须以 `<id>-` 开头；只允许 `./` 相对资源 URL，禁止 `@import`、全局选择器与远程 URL |
| 默认包交付与来源 | 保持实施计划：`builtin:default` 静态内置、`external:default` 仅用户目录；P0 用独立原型包验证外部路径，默认包双产物留待 P1/P4 |
| 提交与复用策略 | 样式用 `<link>` 加载以保留 CSS 相对目录，失败/超时/恢复时移除；脚本无法撤销副作用，切换包仍要求完整刷新页面 |

## 4. 行为与故障证据

- 共享单例：宿主 `provide` 的响应式值在外部组件内 `inject` 可见并随宿主更新；同一模拟状态流同时驱动内置 `UiValue` 与外部翻牌读数（含缺失、STALE、警示灯色角色）。
- 生命周期：卸载/重挂计数增加，重新挂载后视图与响应式继续正常；恢复内置后 `link[data-sc-ui-pack]`、脚本节点、作用域实例归零，宿主探针 `.poc-value` 不命中包样式。
- 表达自由度：翻牌读数保留精度、单位、缺值 `--` 与单位隐藏；`confirm` 用进度光束/环表达倒计时且禁用时明确显示「需要控制权限」；图标经宿主 `icons.load("triangle-alert")` 加载 Lucide 组件。
- 离线资源：同一包内相对字体（WOFF2 子集）、8×8 PNG 纹理、白名单 SVG 通过 `./assets/...` 成功请求；字体路由 404 时回退 `DejaVu Sans Mono` 且文本仍显示；受限 SVG 白名单拒绝 script、事件属性、href/style、foreignObject、DOCTYPE、外部 `url(...)` 等（单测覆盖）。
- 故障隔离（两种环境均验证）：缺少样式（不发脚本请求）、错误注册（`identity_mismatch`，清理样式）、Vue 版本冲突（`vue_version_incompatible`，不发资源）、超时与 1200 ms 迟到注册（清样式、迟到注册静默忽略、无未处理异常）、单实例 `setup` 抛错（错误边界回退内置，宿主继续可用）。
- 输入模拟：仅可信 `click` 驱动宿主假控制器，首次点击进入确认态、窗口内第二次才使假发送计数 +1，超时恢复为 0；合成不可信点击被忽略；页面无 `/ws` 或 action 请求，不接真实发送链路。

## 5. 原型边界与 P1 前注意

- 原型使用 P0 专用夹具端点与页面，不是正式面板；`panel_app.py`、组件注册表与既有面板链路尚未改动。
- `web/src/poc/ui-packs/` 的 `loader.ts`/`runtime.ts` 是协议原型；P1/P3 应把公开类型迁入正式 `web/src/packs/` 并补正式清单/服务端校验，不直接复制本原型目录。
- 现有 `UI_ARCHITECTURE.md` / `UI_STYLE.md` 写明不实现键盘触发，而实施计划 P2 提到原生键盘点击；原型根元素虽为原生 `<button>`，宿主假控制器只接受 `isTrusted` 点击，P2 开始前按「先固化现有行为、冲突单独登记」处理该差异。
- 原型未验证：Windows 实机、真实 PyInstaller 发行目录路径、并发包切换、完整 17 键默认包独立构建；这些属于 P1/P3/P4 范围。
