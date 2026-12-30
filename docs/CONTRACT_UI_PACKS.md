> 类型：权威契约
> 权威范围：组件外观包 v1 的目录与清单、独立参数、修订号、加载注册协议、公开视图类型、只读路由、错误码与信任边界
> 失效条件：清单 schema、运行时协议、API 版本、资源限制、路由或包来源信任模型变化时
> 最后修改：2026-12-30

# 组件外观包契约

组件外观包用于替换 17 个通用组件 `@1` 的渲染外观；预设 JSON、组件 id/version、`config` / `binding` / `action`、状态路径与动作目录不变（见 [UI_SCHEMA.md](UI_SCHEMA.md)）。面板架构职责见 [UI_ARCHITECTURE.md](UI_ARCHITECTURE.md)，默认视觉基线见 [UI_STYLE.md](UI_STYLE.md)。

## 1. 目录与文件

| 位置 | 内容 |
| --- | --- |
| `web/pack-sdk/schema/pack.schema.json` | 清单 JSON Schema（Draft 2020-12）；SDK、服务端与打包共用 |
| `web/pack-sdk/types.ts`、`pack.ts` | SDK 公开视图模型类型与加载协议类型 |
| `web/pack-sdk/` | 独立构建、校验、参数示例生成与离线预览工具（`build-pack.mjs`、`validate-pack.mjs`、`settings-example.mjs`、`preview.mjs`） |
| `bundle_root()/ui-packs/default/` | 只读发行默认包独立产物（由默认视图同一源码构建；与宿主静态内置包不同时加载） |
| `app_root()/ui-packs/<id>/` | 用户安装目录，每个一级子目录为一包；目录名必须等于清单 `id`；禁止符号链接 |
| `app_root()/ui-pack-settings/<id>.json` | 独立风格参数覆盖（可选）；不进入包安装目录，升级保留 |

包根目录固定文件布局：

```text
<包目录>/
  manifest.json
  pack.js
  pack.css              # 清单 styles 声明时必需
  assets/...            # 清单 assets 声明的离线资源
```

可用环境变量 `SC_REMOTE_UI_PACKS_DIR`、`SC_REMOTE_UI_PACK_SETTINGS_DIR` 覆盖用户目录；源码模式默认相对仓库根，冻结包默认相对 exe 目录。运行期不热扫描：安装、移除、升级或修改参数后需重启服务端；浏览器切换已安装包刷新页面生效。

## 2. 清单字段

`manifest.json` 必须是 JSON 对象，`additionalProperties: false`：

| 字段 | 约束 |
| --- | --- |
| `api_version` | 整数 `1`；不兼容版本拒绝加载 |
| `id` | 1..64 位小写 ASCII 字母/数字/连字符，首位字母；与包目录名完全一致 |
| `name` | 非空纯文本（无控制字符），≤120 字符 |
| `version` | SemVer 字符串（可带预发布/构建后缀） |
| `entry` | 固定 `pack.js` |
| `styles` | 0 或 1 项，只能为 `pack.css` |
| `assets` | 可选，`assets/...` 相对路径列表；允许 `.png` / `.webp` / `.woff2` / `.svg` |
| `components` | 非空唯一组件键 `id@version` 列表（如 `value@1`）；运行时导出键集合必须与清单精确一致 |
| `vue` | 兼容的宿主 Vue 范围：`^major.minor.patch` 或精确 `major.minor.patch`；`^` 表示同主版本且不低于声明版本 |
| `settings` | 可选风格参数定义表，键名 `^[a-z][A-Za-z0-9]*$` |

`settings` 定义支持四类，均需 `default`，可选 `title` / `description`：

- `boolean`：`default: boolean`；
- `number`：必填 `min`/`max`（`min <= max`）与有限 `default`，可选正数 `step`；
- `enum`：必填非空 `values` 字符串数组且包含 `default`；
- `color`：`default` 为 `#rrggbb`。

### 资源与动作限制

- 入口 `pack.js ≤ 256 KiB`；样式 `pack.css ≤ 128 KiB`；单资源 `≤ 512 KiB`；资源数 `≤ 64`；`manifest.json ≤ 64 KiB`；单包总文件体积 `≤ 2 MiB`。
- 必须拒绝绝对路径、`..`、反斜杠、符号链接/目录联接、越界解析与重复（含大小写折叠）声明路径；同一来源 ID 冲突跳过冲突项。
- `assets` 中 `.svg` 走静态图形白名单：仅 `svg/g/defs/title/desc/path/rect/circle/ellipse/line/polyline/polygon/linearGradient/radialGradient/stop/clipPath/mask` 与受控几何/样式属性；禁止脚本、事件属性、`href`/`xlink:href`、`style`、`src`、`foreignObject`、`DOCTYPE`/`ENTITY`、嵌入 HTML、外部链接与非常量 `url(...)`；仅允许内部 `url(#id)`。SVG 只按图片加载（`<img>` / CSS 图片），不插入 HTML。
- 禁止依赖外部网络：CSS 只允许 `./` 相对资源 URL，禁止 `@import`、`http(s)`、协议相对或 `data:` URL。

## 3. 独立参数与修订号

`ui-pack-settings/<id>.json` 只包含要覆盖的键值 JSON 对象：

- 文件缺失：使用全部作者默认值；
- 整份非法 JSON 或非对象：全部采用默认值，告警 `settings.invalid_json` / `settings.not_object`；
- 未知键忽略并告警 `settings.<key>.unknown`；
- 单键类型/范围/枚举/颜色非法：该键回退默认并告警 `settings.<key>.not_boolean | not_number | not_finite | below_min | above_max | not_in_enum | invalid_color`；
- 读取到符号链接或超 128 KiB 覆盖文件：忽略并告警 `settings.override_symlink_ignored` / `settings.override_too_large`。

参数只改变展示，不能指定代码、URL、状态绑定、动作或计时规则。`settings` 合并后只读公开给视图；不公开文件原文、原始覆盖值或本机路径，不进入预设、主题、本机选包记录或游戏消息。

修订号算法（服务端扫描时计算）：

```text
revision = sha256(canonical_json({
  manifest: 原始清单对象,
  settings: 合并后的有效参数,
  files: { 相对路径: sha256(文件字节), ... 按路径排序 }
}))[:12]
```

扫描把文件内容读入内存快照；运行期替换磁盘文件不改变当前进程快照，重启扫描后即使同版本变更也会得到新修订号。修订号只保证资源一致性，不证明来源可信。

## 4. 服务端扫描与错误隔离

`load_ui_pack_catalog()` 与 `preflight_report()` / `build_runtime()` 共用同一发现逻辑；`run.py --check` 只做静态校验、不执行包代码，输出可用包数量、跳过项及原因码、参数告警，不阻断其他包或服务启动。单包失败原因码包含：

- `symlink_not_allowed`、`invalid_pack_id`、`duplicate_pack_id`、`missing_manifest`、`manifest_unreadable`、`invalid_manifest_json`、`manifest_not_object`、`invalid_manifest`、`id_directory_mismatch`、`invalid_name`、`packs_dir_not_directory`；
- `settings_default_out_of_range`、`settings_default_invalid_color`、`invalid_settings_definition`；
- `duplicate_declared_file`、`unsupported_asset_type`、`invalid_file_path`、`missing_file`、`not_regular_file`、`path_escape`、`invalid_svg_asset`、`budget_exceeded`。

## 5. 只读面板接口

全部路由只在面板应用提供（管理端无这些路由），只接受有效面板会话：无会话返回 `401`（既有错误响应体），未知包/未知或旧修订/未声明资源返回 `404`。响应统一带 `Cache-Control: private, no-store` 与 `X-Content-Type-Options: nosniff`。

| 路由 | 响应 |
| --- | --- |
| `GET /api/ui-packs` | `{ "default": "builtin:default", "packs": [{ "source": "external", "id", "name", "version", "api_version", "vue", "components": [...], "revision" }] }`；不包含本机路径、参数或原文 |
| `GET /api/ui-packs/{id}/{revision}/manifest` | 清单响应：`api_version` / `id` / `name` / `version` / `vue` / `components` / `entry` / `styles` / `assets: {相对路径: 同源URL}` / 合并后 `settings` / `revision` |
| `GET /api/ui-packs/{id}/{revision}/assets/{path}` | 只返回该快照中声明的精确文件；显式 MIME：`.js` `text/javascript; charset=utf-8`、`.css` `text/css; charset=utf-8`、`.svg` `image/svg+xml`、`.png` `image/png`、`.webp` `image/webp`、`.woff2` `font/woff2` |

`entry` / `styles` / `assets` URL 形如 `/api/ui-packs/{id}/{revision}/assets/{包内相对路径}`，CSS 中 `./assets/...` 相对样式 URL 解析。宿主浏览器只使用服务端返回的同源 URL，禁止由本地记录拼接资源地址。

## 6. 浏览器选择、加载与注册协议

- 本机选择只存 `localStorage` 键 `sc-remote.ui-pack.v1`：`{ "source": "builtin" | "external", "id": "default" | "<pack-id>" }`；读取异常或结构非法回退 `builtin:default`；写入失败提示并保持当前选择。
- 页面初次进入面板认证后按本次页面生命周期固定选择：内置模式不请求目录与外部脚本；外部模式并行获取目录与只加载本机选中包（目录缺项/不可用时整页回退内置并一次性提示，不覆盖已保存选择）。画布在解析完成前不挂载可交互实例；设置抽屉只读设备也可修改本机外观。
- 外部模式强制内置恢复入口：URL 查询参数 `?ui-pack=builtin` 在加载任何外部脚本前强制使用内置；设置抽屉提供「立即刷新」与「恢复内置」（保存内置并刷新）。
- 选择/切换已安装包本身不热加载脚本；刷新后生效。退出面板/会话失效时释放样式与加载监听；已执行的同源脚本副作用不保证撤销。
- 加载硬上限 5000 ms（清单、样式、脚本与注册等待）。加载顺序：取清单并校验 → 注入 `<link>` 等待样式 → 注入 `<script>` → 等待一次注册 → 校验通过后发布。任意阶段失败（含超时、迟到/重复注册、身份不符、键集合不符、非法导出、非可信 URL）移除本次样式与脚本，清空注册接收器，迟到注册静默忽略。

### 运行时全局与注册

宿主在 `globalThis.__SC_REMOTE_UI_PACK_RUNTIME__` 暴露冻结对象：Vue 运行时命名空间 + `__scRemoteUiPack` 桥接：

```ts
interface HostBridge {
  apiVersion: 1;
  register(pack: {
    id: string;              // 与清单一致
    version: string;         // 与清单一致
    api_version: 1;
    components: Record<"id@version", Component>; // 键集合必须与清单 components 精确相等
  }): void;
  icons: { load(name: string): Promise<Component> }; // 宿主 Lucide 图标工具，默认/缺失回退 circle
}
```

包构建为单文件 IIFE：`vue` 外置到上述运行时全局，不打包第二份 Vue，不自建 Vue 应用。`register` 只允许在本次加载期间调用一次；样式与脚本加载协议由宿主控制。外部包视图失败时隔离该实例并回退一次内置视图，内置也失败时显示宿主故障占位（`组件故障：<组件键>`），禁止递归。已发出的动作请求与有效冷却由原宿主继续持有，不因视图回退重发。

## 7. 公开视图模型

视图只接收只读 `model`（外部包另接收只读 `settings` 与 `assets` 同源 URL 表）；不传原始状态树、预设对象、状态路径、动作名、请求方法、Pinia 或连接对象。公开类型见 `web/pack-sdk/types.ts`：

- 只读组件：`title`（text/align/color）、`text`（text/color/scale/scroll）、`icon`（icon/color）、`line`（color/strength）、`value`（label/unit/valueText/valid/stale/lampColor）、`lamp`（text/hint/color）、`progress_bar` / `progress_segmented` / `progress_fill` / `progress_circle` / `progress_circle_segmented`（label/unit/numberText/valid/stale/ratio/progress/tone/showPercentage，及各自 segments/cells/orientation/reverse）、`trace`（窗口化 samples、now、min/max/windowS、numberText/valid/tone）。所有视觉模型含 `showBackground`/`outerBorder`（`line` 仅 `outerBorder`）。
- 输入组件：`tap` / `hold` / `timed_hold` / `confirm` / `switch` 接收只读模型（`label`/`icon`/`color`/`orientation`/`outerBorder`/`disabled`/`disabledReason`/`sending`/`result` + 各自 `holding` / `running+fadeBack+progress` / `armed+locking+fadeBack+endFade+progress` / `state+stateInfo`）与宿主生成的原生事件处理器 `events`（`onClick`、`onPointerdown`、`onPointerleave`、`onPointercancel`、`onBlur` 中该类型需要的子集，按键名为 Vue 绑定形式）。包只能把事件处理器绑定到单个可聚焦交互根元素；不得传入 `holdMs`、目标方向、动作名或“已确认”标志。发送时机、权限/连接/状态/规格/编辑态复核、`hold_ms`、确认窗口、冷却、5 秒未知结果与结果 200 ms 反馈均由宿主控制器决定。
- 颜色用角色名（`Bright/Base/Accent1/Accent2/Positive/Moderate/Critical/Disabled`），推荐通过 `--sc-<kebab>` 主题槽位变量取色，可由包固定颜色；尺寸档位按未缩放布局尺寸判定，画布缩放不得二次改档。

默认包的双产物：宿主静态映射 `web/src/packs/default/views` 与独立构建 `build/ui-packs/default/` 来自同一默认视图源码；独立默认包仅作为发行默认可验收副本，不重复显示为内置选项。

## 8. 样式作用域与构建校验

SDK 构建必须：

- 所有 CSS 选择器加 `[data-sc-ui-pack="<id>@<version>"]` 前缀，宿主仅在该包实际渲染的实例外层设置该属性；禁止 `html`/`body`/`:root` 等全局选择器；
- `@keyframes` 与 `animation`/`animation-name` 名称统一加 `<id>-` 前缀；`@font-face` 字体名以 `<id>-` 开头；
- 产物只包含清单声明的 `pack.js` / `pack.css` / `assets/...` 与 `manifest.json`；不允许宿主 `src/` 源码、私有别名或第二份 Vue 打入包内；
- 提供 `settings-example.mjs` 从清单生成默认参数示例，`validate-pack.mjs` 做清单/文件/预算/SVG/CSS/JS 一致性检查，`preview.mjs` 提供本机回环离线预览。

## 9. 信任边界

外部包是与面板同源的受信任可执行代码，**没有沙箱**；接口限制只降低误用，不能隔离恶意脚本，Action Guard 也不能证明用户手势来源。只安装可信来源的包。动作触发只能来自浏览器用户的明确操作，外部包不得引入遥测或外部数据驱动的动作；发现不可信包需求时暂停该路线并重新设计隔离，而不是扩展本契约。
