> 类型：权威设计
> 权威范围：预设顶层结构、网格布局、全局外观、17 个通用组件的 config / binding / action schema 与字段语义
> 失效条件：预设 schema、组件配置字段、状态绑定或动作绑定语义变化时
> 最后修改：2026-12-30

# 组件配置 Schema

## 1. 预设版本与旧组件处置

- 不新建 `presets/v2`，不做旧组件兼容或迁移；直接替换 `presets/v1` 中的组件契约与内置组件清单。
- 旧 `value_text` / `progress_bar` / `status_indicator` / `boolean_indicator` / `action_button` 属于早期计划遗留，不再作为契约保留。
- 组件外观包只替换通用组件渲染外观，不向预设 JSON 或预设 schema 新增字段；现有预设无需迁移、导入导出结构不变，外观包清单与参数字段见 [CONTRACT_UI_PACKS.md](CONTRACT_UI_PACKS.md)。

## 2. 配色字段

- 配色字段统一命名 `color`，取值为主题槽位名：
  `Bright` / `Base` / `Accent1` / `Accent2` / `Positive` / `Moderate` / `Critical` / `Disabled`。
- 不再沿用旧概念字段名 `tone`。
- `color` 归属组件自身的 `config`，不同组件语义各自定义。

## 3. 条件匹配通用规则

- 条件以 `match` 对象表达，支持 `eq`、`in`、`gte`、`lte`，多个键按 AND 组合。
- 有序 `cases` 按顺序首项命中；未命中、路径缺失、类型不符、STALE 时走各自定义的 `default` 或回退规则。
- 状态绑定只读，只影响显示与可用性，任何状态更新都不得触发动作；动作只由玩家显式手势经动作绑定发送。
- 输入组件状态绑定的可用性可由独立的 `enabled_path` + `enabled_cases` 判定（可选、成对出现；`enabled_path` 可留空字符串表示不做额外可用性限制），用于 `Availability { enabled, active }` 等双字段数据；不配置时保持原有 `available` / `enabled` 输出规则，见第 15、16 节。
- `title` / `text` 仅支持单个字符串路径直接绑定；条件绑定见 `lamp`、`switch` 与输入组件状态映射。

## 4. 全局外观配置

`border` 与 `background` 是**预设级顶层全局配置**，随预设保存与导入导出，在同一个预设内统一影响所有组件，各组件不能单独覆盖：

```jsonc
{
  "schema_version": 1,
  "name": "...",
  "style": {
    "border": false,
    "background": true
  },
  "layout": { ... },
  "components": [ ... ]
}
```

- `style.border`：外边框 1px，默认 `false`；影响预设内所有组件。
- `style.background`：组件背景，默认 `true`；只影响底色为 `Background + (14, 14, 14)` 的组件（`value`、全部 `progress_*`、`trace`、`lamp`、`title`、`text`、`icon`）；按钮类与 `line` 不受影响。
- 组件实例的 `config` 中不再出现 `style` / `border` / `background` 字段。
- `color` 属于组件自身字段，不放进全局 `style`。

## 5. `title`

```jsonc
{
  "component": "title",
  "component_version": 1,
  "config": {
    "content": "系统状态",
    "align": "left",
    "color": "Bright"
  },
  "binding": {
    "path": "some.string.field"
  }
}
```

- `config.content`：可选，默认 `""`，无长度上限；无状态绑定时显示它，为空时只显示一条横线。
- `config.align`：`left | center | right`，默认 `left`。
- `config.color`：8 个配置配色槽位，默认 `Bright`。
- `binding` 可选，先沿用 `{ "path": "..." }`，只接受字符串类型状态值。
- 有 `binding` 时：字段存在则显示其值，空串算有效值；只有字段缺失才回退显示 `content`；无状态条件映射。
- 不接受 `action`。
- 超长时保持单行省略号截断；尺寸、字号、分界线间距按高度自动判档，不提供配置。

## 6. `text`

```jsonc
{
  "component": "text",
  "component_version": 1,
  "config": {
    "content": "",
    "color": "Bright",
    "scale": "auto",
    "scroll": "auto"
  },
  "binding": {
    "path": "some.string.field"
  }
}
```

- `config.content`：可选，默认 `""`；为空时显示居中 `<EMPTY>`。
- `config.color`：8 个配置配色槽位，默认 `Bright`；固定顶部左对齐，无对齐配置。
- `config.scale`：`auto | lock`，默认 `auto`；`auto` 为自动降尺寸，`lock` 为锁定尺寸。
- `config.scroll`：`manual | auto`，默认 `auto`；`manual` 为溢出时显示手动滚动条，`auto` 为溢出时自动滚动。
- 尺寸档位、字号、行高、内边距按高度自动判档，不提供配置。
- `binding` 可选，与 `title` 相同：先沿用 `{ "path": "..." }`，只接受字符串类型状态值；有绑定时字段存在则显示其值，空串算有效值，只有字段缺失才回退 `content`。
- 显示文本为空的判定发生在绑定取值之后：最终显示文本为空串时显示 `<EMPTY>`。
- 不接受 `action`；条件映射、颜色随状态变化等更复杂语义不在 `text` 内实现，交给其他组件或特化组件。

## 7. `icon`

```jsonc
{
  "component": "icon",
  "component_version": 1,
  "config": {
    "icon": "shield",
    "color": "Bright"
  }
}
```

- `config.icon`：可选字符串，未配置或非法图标名运行时回退 `circle`；schema 不枚举全部 Lucide 名称。
- `config.color`：8 个配置配色槽位，默认 `Bright`。
- 尺寸按组件实际高度自动判档，无尺寸字段；不接受 `binding` / `action`。

## 8. `line`

```jsonc
{
  "component": "line",
  "component_version": 1,
  "config": {
    "color": "Base",
    "strength": 0.5
  }
}
```

- `config.color`：8 个配置配色槽位，默认 `Base`。
- `config.strength`：派生强度小数，取值 `0.2 | 0.5 | 0.8 | 1`（对应 20% / 50% / 80% / 100%），默认 `0.5`。
- 方向按 1.2 倍规则自动判定，无方向字段；无组件背景；不接受 `binding` / `action`。

## 9. `value`

```jsonc
{
  "component": "value",
  "component_version": 1,
  "config": {
    "label": "速度",
    "unit": "m/s",
    "precision": 1,
    "warning_lamp": {
      "enabled": false,
      "ranges": [
        { "color": "Critical", "value": 0.2 },
        { "color": "Moderate", "value": 0.5 },
        { "color": "Positive", "value": 0.8 }
      ]
    }
  },
  "binding": {
    "path": "vehicle.flight.instruments.speed"
  }
}
```

- `binding`：必填，先沿用 `{ "path": "..." }`，只接受数值型状态值；缺失、非数值、STALE 的占位显示由组件自身处理，不配置。
- `config.label`、`config.unit`：可选字符串，默认 `""`，不设长度上限。
- `config.precision`：整数，范围 `0..6`，默认 `0`。
- `config.multiply`：可选有限正数，默认 `1`；仅缩放显示数值（`显示值 = 绑定值 × multiply`），不影响绑定原值；与 `unit` 独立，例如 `0..1` 数值按百分比显示可配置 `multiply: 100`、`unit: "%"`。
- 主数值颜色固定 `Bright`，不提供主数值 `color` 配置。
- 不提供 `min` / `max` / 排版 / 字号配置，排版按空间自动选择与回退。
- `warning_lamp`：
  - 对象结构 `{ enabled, ranges }`；`enabled` 布尔默认 `false`，关闭时保留 `ranges`；`ranges` 默认 `[]`。
  - `ranges` 每项 `{ color, value }`，`color` 取 8 个槽位，`value` 为有限数值；按 `value` 严格递增校验；允许相邻相同颜色；不限制最大项数。
  - 上界规则（`<=` 边界）：`x <= ranges[0].value` 用第一项颜色；`ranges[i-1].value < x <= ranges[i].value` 用第 i 项颜色；`x > ranges[last].value` 沿用最后一项颜色（覆盖到无穷）。后续配置页可默认把最后一项边界填为该字段最大值。
  - 空数组或 `enabled: false` 不显示警示灯；非严格递增时加载/启动给出明确警告，组件仍正常显示数值但不显示警示灯；结构错误（颜色非法、`value` 非数字）按非法配置处理。
  - 绑定值缺失、非数值、STALE 时隐藏警示灯。

## 10. 进度条系列

适用：`progress_bar`、`progress_segmented`、`progress_fill`、`progress_circle`、`progress_circle_segmented`。

```jsonc
{
  "component": "progress_bar",
  "component_version": 1,
  "config": {
    "label": "氢燃料",
    "unit": "",
    "precision": 0,
    "min": 0,
    "max": 1,
    "show_percentage": false,
    "color": "Base",
    "color_range": [
      { "color": "Critical", "value": 0.2 },
      { "color": "Positive", "value": 0.8 }
    ]
  },
  "binding": {
    "path": "vehicle.flight.instruments.hydrogen_fuel"
  }
}
```

- 共用字段：
  - `binding`：必填，先沿用 `{ "path": "..." }`，只接受数值型状态值；缺失/非数值/STALE 占位沿用 `value` 语义。
  - `config.label`、`config.unit`：可选字符串，默认 `""`，无长度上限。
  - `config.precision`：整数 `0..6`，默认 `0`。
  - `config.multiply`：可选有限正数，默认 `1`；仅缩放显示数值，不影响进度比例计算；与 `show_percentage: true` 互斥，同时出现按非法配置处理。
  - 复杂单位换算不进入通用组件，交给特化组件承担。
  - `config.min` / `config.max`：默认 `0` / `1`，要求 `max > min`。
  - 原始绑定值可为任意数值域（如 `0..100` 百分比或非比例数值），不限制在 `0..1`；进度比例按 `(value - min) / (max - min)` 计算；schema 不对原始输入值做 `0..1` 夹取。
  - `config.show_percentage`：布尔默认 `false`；`true` 时显示 `((value - min) / (max - min)) × 100%`，按 `precision` 取小数，显示 `%` 并忽略 `unit`；`false` 时显示绑定值经 `multiply` 缩放后的数值和 `unit`。
  - `config.color`：可选静态槽位字符串，缺失或空串按 `Base`。
  - `config.color_range`：可选数组，每项 `{ color, value }`；`value` 与**归一化进度比例**比较（不是原始值）；采用与 `warning_lamp` 相同的上界规则（严格递增、`<=` 边界、覆盖到无穷）。合法且有匹配时覆盖 `color`；缺失/空/非法时回退 `color`，非法给出警告；绑定值缺失/非数值/STALE 时回退 `color`。颜色影响数值文字与填充/点亮部分。
- 差异字段：
  - `progress_segmented`、`progress_circle_segmented`：`segments` 整数 `2..32`，默认 `10`。
  - `progress_segmented`、`progress_circle_segmented`：`color_range_segmented` 布尔，默认 `true`。
    - `true`：按每个分格的位置区间（每段中点 `(i - 0.5) / segments`）套用 `color_range` 上界规则取色，不同段可显示不同颜色；点亮部分用各自颜色，余数混合按该段颜色在 20%–100% 间混合；未点亮格按各自颜色 20% 派生；`color_range` 不可用或特殊状态回退 `color`。
    - `false`：回退为普通进度条取色方式，按当前进度比例从 `color_range` 选出一个统一主题色，所有段共用；不可用回退 `color`。
    - 非分段组件不提供该字段。
  - `progress_fill`：`orientation`，`auto | horizontal | vertical`，默认 `auto`；`auto` 按可用区域高 ≥ 宽 × 1.2 判纵向，否则横向；显式值覆盖自动结果；方向只在编辑态变化。
  - `progress_circle` / `progress_circle_segmented`：无 `orientation`；`reverse` 布尔，默认 `false`；`false` 时从 12 点方向顺时针填充，`true` 时从 12 点方向逆时针逆向填充；只影响填充方向与前沿位置，不改变数值显示与配色取值顺序。

## 11. `lamp`

```jsonc
{
  "component": "lamp",
  "component_version": 1,
  "config": {
    "content": "起落架",
    "hint": "",
    "color": "Base"
  },
  "binding": {
    "path": "vehicle.flight.state.is_landed",
    "cases": [
      { "match": { "eq": true }, "hint": "开", "color": "Positive" },
      { "match": { "eq": false }, "hint": "关", "color": "Disabled" }
    ],
    "default": {
      "hint": "--",
      "color": "Base"
    }
  }
}
```

- 主文本为静态标签 `config.content`，条件绑定不覆盖主文本。
- `config.content`、`config.hint`：可选，默认 `""`；`hint` 为空/缺省时不显示提示文字。
- `config.color`：8 个配置配色槽位，默认 `Base`；无 `binding` 时为静态灯，显示 `content` + `hint` + `color`。
- 条件绑定可选：单路径 `binding.path` + 有序 `cases`（有 `binding` 时至少 1 条），按顺序首项命中。
- 条件匹配 `match` 支持 `eq`、`in`、`gte`、`lte`，多键按 AND。
- 条件输出：`hint` 可为空或省略（不显示提示文字，不回退 default.hint）；`color` 可省略或为空，回退 `default.color`；`default` 可省略，其 `hint` 默认 `""`、`color` 默认 `Base`。
- 未命中、路径缺失、类型不符、STALE 时使用 `default`（缺省即空 hint + `Base`）。
- 不设独立亮/灭输出，只用颜色与提示文字表达状态。
- 不接受 `action`。

## 12. `trace`

```jsonc
{
  "component": "trace",
  "component_version": 1,
  "config": {
    "label": "速度",
    "unit": "m/s",
    "precision": 0,
    "min": 0,
    "max": 1,
    "window_s": 30,
    "color": "Base",
    "color_range": [
      { "color": "Critical", "value": 0.2 },
      { "color": "Positive", "value": 0.8 }
    ]
  },
  "binding": {
    "path": "vehicle.flight.instruments.speed"
  }
}
```

- `binding` 必填，只接受数值型，先沿用 `{ "path": "..." }`。
- `config.label`、`config.unit`：可选，默认 `""`，无长度上限；`config.precision` 整数 `0..6`，默认 `0`。
- `config.multiply`：可选有限正数，默认 `1`；仅缩放显示数值，不影响曲线归一化与 `color_range` 比例判断。
- 复杂单位换算不进入通用组件，交给特化组件承担。
- `config.min` / `config.max`：默认 `0` / `1`，要求 `max > min`；曲线纵向按 `(value - min) / (max - min)` 归一化到 `0–100%`，超出范围按视觉规范夹取到顶部/底部绘制。
- `config.color`：静态槽位，默认 `Base`；`config.color_range` 可选，规则同进度条：与归一化 0–1 比例比较，上界规则，合法时覆盖 `color`，空/缺失/非法警告并回退 `color`；无有效数据时回退静态 `color`。
- `config.window_s`：采样窗口秒数，默认 `30`，不限制范围。
- 采样与无数据处理：
  - 不设固定采样间隔；每次收到新的规范化状态更新且绑定路径为有效数值时追加采样点；值未变化但状态仍有效时按更新频率继续追加同值点形成平线。
  - 路径缺失、非数值、STALE 或断线：不补 `0`、不保持假值、不追加采样点；当前数值区显示与 `value` 相同的缺失占位；曲线在无效区间断开；窗口按当前时间滑动，超过 `window_s` 的旧点淘汰；恢复后从新采样点开始绘制。
- 不设 `show_percentage`、`warning_lamp`；不接受 `action`。

## 13. 输入组件共用 `config`

适用：`tap`、`hold`、`timed_hold`、`confirm`、`switch`。

```jsonc
"config": {
  "label": "外部灯",
  "icon": "circle",
  "color": "Base",
  "orientation": "auto"
}
```

- `config.label`：主文本，字段名用 `label`，与 `value` / 进度条一致。
- `config.icon`：`tap` / `hold` / `timed_hold` / `confirm` 可选字符串，默认或非法回退 `circle`；`switch` 状态图标固定（关/开 `shield`、正在开/关 `refresh-cw` / `refresh-ccw`），不提供 `icon` 字段。
- `config.color`：
  - 普通按钮可选槽位字符串，默认 `Base`；
  - `switch` 可选槽位字符串，省略时主题色跟随状态色，配置后使用固定按钮主题色，左侧粗边和图标仍用状态色。
- `config.orientation`：`auto | horizontal | vertical`，默认 `auto`；`auto` 按可用区域高 ≥ 宽 × 1.2 判纵向，否则横向；方向只在编辑态变化。
- 按钮副文本固定由类型/状态决定，不提供配置；尺寸档位按实际尺寸自动判定；不提供背景开关（全局 `style.border` 仍适用）。

## 14. 输入组件动作绑定

- 所有输入组件必须提供 `action`；除 `switch` 外只允许绑定单个动作，不支持条件动作。
- `tap`：`action: { action_name }`；运行时若实时白名单标记该动作 `holdable`，发送 `hold_ms: 50`，否则不带 `hold_ms`。
- `hold`：`action: { action_name }`；发送实际按住时长；遵守消息契约上限，实际时长超过 `10000` 时按 `10000` 发送。
- `timed_hold`：`action: { action_name, hold_ms }`；`hold_ms` 必填，范围 `1..10000`；本地冷却时长与 `hold_ms` 相同。
- `confirm`：`action: { action_name, confirm_window_ms }`；`confirm_window_ms` 必填，范围 `1..10000`；发送逻辑与 `tap` 相同（`holdable` 动作发送 `hold_ms: 50`，非 `holdable` 不带 `hold_ms`）。
- `confirm_window_ms` 仅 `confirm` 组件提供；旧动作级 `confirm_window_ms`（`tap` / `hold` 上的保护盖）废弃。
- `switch`：
  - 动作结构固定为 `on` / `off` 两个字段：
    ```jsonc
    "action": {
      "on":  { "action_name": "v_lights" },
      "off": { "action_name": "v_lights" }
    }
    ```
  - toggle 动作时两者填同一个 `action_name`；拆分动作时分别填写；不提供单动作简写；
  - 只允许非 `holdable` 动作；
  - 当前 `state == off` 且可用时点击发送 `action.on`；`state == on` 且可用时发送 `action.off`；`opening` / `closing` 期间不发送；禁用/无权限/断线不发送；
  - 不做客户端乐观翻转，等待遥测状态变化更新显示；状态变化不触发动作。

## 15. 非 `switch` 输入组件状态绑定（简化版）

适用：`tap` / `hold` / `timed_hold` / `confirm`。

- 可选只读 `binding`：单路径 `path` + 有序 `cases`（至少 1 条）+ 可选 `default`。
- 条件 `match` 沿用通用规则（`eq` / `in` / `gte` / `lte`，多键 AND，首项命中）。
- 条件输出字段均可选：
  - `label`：覆盖主文本；
  - `icon`：覆盖图标名，非法或缺失回退 `circle`；
  - `color`：覆盖主题色，取 8 个主题槽位名；
  - `available`：布尔，case 中默认 `true`。
- 可选独立可用性绑定：`enabled_path` + `enabled_cases` 成对出现，均为可选字段。
  - `enabled_path`：string，路径格式与 `path` 相同，允许为空字符串；`enabled_cases`：条件数组，每项 `{ match, enabled? }`，`match` 沿用通用规则，`enabled` 布尔、默认 `true`；
  - `enabled_path` 为非空路径时 `enabled_cases` 至少 1 条，按顺序首项命中决定绑定可用性；未命中、`enabled_path` 路径缺失、类型不符或 STALE 时兜底 `enabled=false`；
  - `enabled_path` 为空字符串时不做额外可用性判定，主 `path` 状态有效即视为可用，`enabled_cases` 可为空数组且不参与判定；主 `path` 缺失、类型不符或 STALE 时仍强制不可用；
  - 出现这两个字段时，`cases[].available` 与 `default.available` 不允许配置（按非法配置处理），`default` 的 `label` / `icon` / `color` 仍可配置；只写其一，或 `enabled_path` 非空但 `enabled_cases` 为空数组按非法配置处理；
  - 配置后 `path` 缺失、类型不符或 STALE 时，显示字段走 `default` / 保留 `config` 默认值，但绑定可用性强制 `false`；
  - 最终可用性 = 权限与连接判定 AND 绑定可用性；不写这两个字段时保持原有 `available` / `default` 规则。
- 未命中的输出字段保留组件 `config` 默认值；未命中、路径缺失、类型不符、STALE 时使用 `default`；`default` 可省略，缺省时 `available` 默认 `false`，其余字段沿用 `config`。
- 状态绑定不改变固定动作名，不触发动作；动作仍由显式点击触发。
- 不可用原因（简化版固定文案）：权限不足为「需要控制权限」，遥测未连接为「遥测连接未建立」，状态条件不可用（含绑定 `enabled=false`）、数据缺失/未知/STALE 等为「当前状态不可操作」；暂不支持自定义原因文本。

## 16. `switch`

```jsonc
{
  "component": "switch",
  "component_version": 1,
  "config": {
    "label": "外部灯",
    "color": "Base",
    "orientation": "auto"
  },
  "binding": {
    "path": "vehicle.lights_enabled",
    "cases": [
      { "match": { "eq": true }, "state": "on" },
      { "match": { "eq": false }, "state": "off" }
    ],
    "default": {
      "state": "off",
      "enabled": false
    }
  },
  "action": {
    "on": { "action_name": "v_lights" },
    "off": { "action_name": "v_lights" }
  }
}
```

- 定位：面向存在对应状态字段的动作；`binding` 与 `action` 均必填。
- `config` 沿用输入组件共用字段；`switch` 无 `icon` 配置；`color` 省略时主题色跟随状态色，配置后按钮面/边框/副文本使用固定主题色，左侧粗边和图标仍跟随状态色。
- `binding`：
  - 单路径 `path` + 有序 `cases`（至少 1 条），按顺序首项命中；`match` 沿用 `eq` / `in` / `gte` / `lte`，多键 AND；
  - 输出 `state`：必填，取值 `off | on | opening | closing`；单路径模式下输出 `enabled`：布尔，case 中可省略，默认 `true`；
  - 可选独立可用性绑定：`enabled_path` + `enabled_cases` 成对出现，字段与匹配规则同第 15 节：
    - `path` 绑定状态字段（如 `Availability` 的 `.active`），`enabled_path` 绑定可用性字段（如 `.enabled`）；`enabled_path` 允许留空字符串，留空时不做额外可用性限制、`path` 状态有效即可用，`enabled_cases` 可为空数组；出现这两个字段时 `cases[].enabled` 与 `default.enabled` 不允许配置（按非法配置处理），`default` 仅允许 `{ "state": "off" | "on" }`；只写其一，或 `enabled_path` 非空但 `enabled_cases` 为空数组按非法配置处理；
    - 两者都成功时 `state` 与 `enabled` 独立判定；`path` 缺失、类型不符或 STALE 时 `state` 取 `default.state`（缺省 `off`）且整组 `enabled=false`；`enabled_path` 非空但缺失、类型不符、STALE 或 `enabled_cases` 未命中时 `enabled=false`，`state` 仍按 `path` 评估；`enabled_path` 留空且 `path` 有效时 `enabled=true`；
    - 不写这两个字段时保持单路径规则：`cases[].enabled` 默认 `true`，`default.enabled` 默认 `false`；
  - `default` 可省略；单路径模式缺省隐式等价于 `{ "state": "off", "enabled": false }`，显式提供时 `state` 仅允许 `off | on`、`enabled` 默认 `false`；拆分可用性模式缺省时 `state` 为 `off`，显式提供时只允许 `state`；
  - 单路径模式未命中、路径缺失、类型不符、STALE 时使用 `default`；未知/不可用沿用现有禁用态（保留 `state` 外观 + 统一 `opacity: 0.5`，不可点击）；
  - 状态视觉：`off` 红 `shield` + `OFF`，`on` 绿 `shield` + `ON`，`opening` 黄 `refresh-cw` + `BUSY`，`closing` 黄 `refresh-ccw` + `BUSY`；
  - 过程态（`opening` / `closing`）优先：显示 BUSY、禁止点击、不弹不可用提示，不叠加禁用外观，不受 `enabled=false` 影响；
  - 没有过渡态的数据源不配置 `opening` / `closing` case，不显示 BUSY；`opening` / `closing` 期间禁止点击。
- 数据字段参考（`sc-data-interface-docs/reference/upstream/fields.toml`）：
  - Bool + `Toggle`：如 `vehicle.lights_enabled`、`vehicle.power.engines/weapons/shield_generators`、`weapons.settings.*`；
  - 部署枚举 `VehicleComponentDeploymentState`：`gear` / `vtol` / `transformation` 为 `UNSPECIFIED / RETRACTED / DEPLOYING / DEPLOYED / RETRACTING`，映射 `RETRACTED→off`、`DEPLOYED→on`、`DEPLOYING→opening`、`RETRACTING→closing`，`UNSPECIFIED`/缺失走禁用默认；可选路径缺失不是 `UNSPECIFIED` 的别名；
  - 门状态枚举：`OPENED/CLOSED`、`UNLOCKED/LOCKED`，另有 `UNSPECIFIED` 走禁用默认；
  - Availability（12 个 IFCS 设置）：以 `path = <field>.active`、`enabled_path = <field>.enabled` 配合 `enabled_cases` 表达四态：`enabled=true, active=true` 开；`enabled=true, active=false` 关；`enabled=false, active=true` 开 + 禁用；`enabled=false, active=false` 关 + 禁用；`enabled=false` 不可操作。示例：
    ```jsonc
    "binding": {
      "path": "vehicle.flight.settings.ifcs_coupled.active",
      "cases": [
        { "match": { "eq": true }, "state": "on" },
        { "match": { "eq": false }, "state": "off" }
      ],
      "default": { "state": "off" },
      "enabled_path": "vehicle.flight.settings.ifcs_coupled.enabled",
      "enabled_cases": [
        { "match": { "eq": true }, "enabled": true },
        { "match": { "eq": false }, "enabled": false }
      ]
    }
    ```
  - `transformation` 在 fields.toml 为 `Cycle`（`v_transform_deploy` / `v_transform_retract`），可作为拆分 on/off 动作映射。
  - 当前 `contracts/v2/messages.schema.json` 已派生覆盖 `lights_enabled`、`power`、`doors`、`flight.settings` 等规范化状态路径。

## 17. 网格布局与组件定位

预设必须包含 `layout`，每个组件实例必须包含 `placement`：

```jsonc
{
  "layout": {
    "type": "grid",
    "columns": 24,
    "rows": 12,
    "cell_size": 32
  },
  "components": [
    {
      "id": "speed",
      "component": "value",
      "component_version": 1,
      "placement": { "x": 0, "y": 0, "w": 4, "h": 2 },
      "config": { ... },
      "binding": { ... }
    }
  ]
}
```

- `layout.type`：固定为 `"grid"`。
- `layout.columns` / `layout.rows`：整数 `>= 1`，无上限，默认分别为 `24` / `12`。
- `layout.cell_size`：方形格边长，整数 `>= 1`，单位 px，默认 `32`。
- 上述三个可省略字段在解析时按默认值补齐；`layout` 对象本身必填。
- 不设 `gap` 字段：相邻组件直接贴合，外边框共享同一条 1px 描边；组件间距由组件外边框与内边框之间的 `3px` 外沿实现。
- 几何计算：
  - 第 `x` 列左边界 = `x * cell_size`，第 `y` 行上边界 = `y * cell_size`；
  - 跨 `w × h` 格的组件宽高 = `w * cell_size` × `h * cell_size`；
  - 画布总宽高 = `columns * cell_size` × `rows * cell_size`；
  - 画布逻辑尺寸固定，屏幕放不下时滚动或整体缩放，屏幕多余区域仅显示页面背景，不拉伸网格、不出现半格。
- `placement`：必填对象 `{ x, y, w, h }`：
  - `x` / `y`：整数 `>= 0`；
  - `w` / `h`：整数 `>= 1`；
  - 强校验 `x + w <= columns`、`y + h <= rows`；
  - `w` / `h` 不设额外下限，组件不声明最小尺寸；例外：输入组件（`tap` / `hold` / `timed_hold` / `confirm` / `switch`）实际高度 `h × cell_size` 不得小于 `20px`（`E_INPUT_MIN_HEIGHT`，见 `UI_STYLE.md` 3.2.1），其余组件 `w/h >= 1` 均合法，内容按组件自身规则自适应、溢出或占位；
  - 缺少 `placement` 按非法配置处理；导入时越界或非法直接校验报错；已有预设中的坏实例按非法配置显示占位。
- 允许组件重叠：层级按 `components` 数组顺序，数组靠后的组件在上层。

## 未定细则

当前无未定项。
