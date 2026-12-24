> 类型：上游数据来源说明
> 权威范围：`themes/` 中厂商 HUD 色板数据的版本、字段含义、文件布局与生成约定
> 失效条件：游戏 HUD 样式格式变化、色板 schema 升版或目录布局变化时
> 最后修改：2026-12-24

# 厂商 HUD 色板数据

本目录存放从游戏 `BuildingBlocks_Style` HUD 样式记录中提取的厂商基础色卡，供面板颜色主题使用；主题规则、槽位用法与派生方式见 [`../docs/UI_STYLE.md`](../docs/UI_STYLE.md)。

## 布局

```text
themes/v1/
├── hud-palette.schema.json   # JSON Schema（Draft 2020-12）
├── palettes/<ID>.json        # 正式数据，主题 id 与文件名一致；DEFAULT 为内置基线主题
└── previews/<ID>.md|png      # 由 json 生成的色卡预览，非运行时输入
```

## 数据约定

- `schema` 固定为 `sc-remote.hud-palette.v1`，与目录 `v1` 对应；不兼容变更必须新增 `v2/` 目录与新的 schema。
- `DEFAULT.json` 是面板内置基线深色主题，色值口径见 `docs/UI_STYLE.md` 第 2.2 节；它没有 `game_version`、`build`、`manufacturer`、`style_record`、`style_path` 字段，槽位 `source` 为 `baseline`，不是游戏解包产物。
- 厂商色板每份包含 17 个槽位，槽位名按官方顺序固定为 `Base`、`Positive`、`Moderate`、`Critical`、`Accent1`、`Accent2`、`Bright`、`Selected`、`Disabled`、`Background`、`ContactNeutral`、`ContactParty`、`ContactPositiveRep`、`ContactNegativeRep`、`ContactAgressive`、`ContactUnknown`、`MissionObjectives`。
- 厂商色板必须带 `game_version`、`build`、`manufacturer`、`style_record`、`style_path` 记录提取时的游戏版本与来源，版本变化后重新提取并覆盖对应 `id` 的文件。
- 同一厂商不同年份样式使用带年份后缀的 `id`（如 `RSI_2025`）；`id` 作为稳定标识被预设或主题配置引用，不随提取更新变化。
- `source` 为 `explicit` 表示颜色直接写在样式记录中；`default-reference` 表示样式未覆盖、使用 `reference` 指向的默认颜色；`baseline` 仅用于 `DEFAULT`。
- `text_emphasis_colors` 记录该样式的文本强调色，允许为空数组。

## 校验

```bash
uv run pytest tests/test_themes.py
```

校验文件命名与 `id` 一致、17 个槽位顺序完整，并按 `hud-palette.schema.json` 校验全部数据。
