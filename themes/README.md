> 类型：上游数据来源说明
> 权威范围：`themes/` 中厂商 HUD 色板数据的版本、字段含义、文件布局、用户色卡与加载约定
> 失效条件：游戏 HUD 样式格式变化、色板 schema 升版或目录布局变化时
> 最后修改：2026-12-28

# 厂商 HUD 色板数据

本目录存放从游戏 `BuildingBlocks_Style` HUD 样式记录中提取的厂商基础色卡，供面板颜色主题使用；主题规则、槽位用法与派生方式见 [`../docs/UI_STYLE.md`](../docs/UI_STYLE.md)。

## 布局

```text
themes/
├── v1/
│   ├── hud-palette.schema.json   # JSON Schema（Draft 2020-12）
│   ├── palettes/<ID>.json        # 当前生效色卡，主题 id 与文件名一致；DEFAULT 为内置基线主题
│   ├── previews/<ID>.md|png      # 由 json 生成的色卡预览，非运行时输入
│   └── archive/                  # 已归档的旧配色，仅供对照，不参与运行时加载
└── user/                         # 用户色卡目录（默认，已 git 忽略；可用 SC_REMOTE_THEME_DIR 覆盖）
```

- 当前生效的厂商色卡每个厂商只保留一份四字母 `<CODE>.json`，不带年份后缀；
- 原带年份后缀的新版已改名去掉年份（`RSI_2025` → `RSI`、`MRAI_2025` → `MRAI`、`ORIG_2026` → `ORIG`、`GAMA_2026` → `GAMA`）；原先不带年份的四份配色移入 `v1/archive/`，说明见 [`v1/archive/README.md`](v1/archive/README.md)。

## 数据约定（内置色卡）

- `schema` 固定为 `sc-remote.hud-palette.v1`，与目录 `v1` 对应；不兼容变更必须新增 `v2/` 目录与新的 schema。
- `id` 与文件名一致，允许字母、数字、下划线和连字符（`^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`）；`DEFAULT` 是面板内置基线深色主题，色值口径见 `docs/UI_STYLE.md` 第 2.2 节；它没有 `game_version`、`build`、`manufacturer`、`style_record`、`style_path` 字段，槽位 `source` 为 `baseline`，不是游戏解包产物。
- 厂商色板每份包含 17 个槽位，槽位名按官方顺序固定为 `Base`、`Positive`、`Moderate`、`Critical`、`Accent1`、`Accent2`、`Bright`、`Selected`、`Disabled`、`Background`、`ContactNeutral`、`ContactParty`、`ContactPositiveRep`、`ContactNegativeRep`、`ContactAgressive`、`ContactUnknown`、`MissionObjectives`。
- 厂商色板必须带 `game_version`、`build`、`manufacturer`、`style_record`、`style_path` 记录提取时的游戏版本与来源，版本变化后重新提取并覆盖对应 `id` 的文件。
- `source` 为 `explicit` 表示颜色直接写在样式记录中；`default-reference` 表示样式未覆盖、使用 `reference` 指向的默认颜色；`baseline` 仅用于 `DEFAULT`。
- `text_emphasis_colors` 记录该样式的文本强调色，允许为空数组。

## 用户色卡与加载约定

- 服务端每次启动时扫描并校验内置色卡目录与用户色卡目录，生成内存主题列表；运行期间不读盘、不热加载，修改色卡后需重启服务生效。无需生成前端文件或重新构建前端。
- 用户色卡目录默认 `themes/user/`（已被 `.gitignore` 排除），可用环境变量 `SC_REMOTE_THEME_DIR` 指定其他目录；内置目录固定为 `themes/v1/palettes/`。
- 用户色卡只需 `id` 与颜色字段，可写成精简映射，并允许只写要覆盖的槽位：

  ```json
  {
    "id": "AEGS",
    "slots": {
      "Background": "#050505"
    }
  }
  ```

  - 未写槽位：同 ID 内置色卡存在时继承该内置色卡；独立新主题继承当前生效的 `DEFAULT`；
  - 也接受复制内置色卡后的完整数组格式（含槽位 `index`、`rgb` 等来源字段）；
  - 同 ID 的有效用户色卡覆盖内置色卡（`DEFAULT` 使用同一规则，不特殊保护）；新 ID 作为独立自定义主题新增；
  - 无效的用户色卡（JSON 错误、未知槽位、颜色非法、`id` 与文件名不一致等）跳过并记录警告，同 ID 保留内置色卡；
  - 删除用户文件并重启即可恢复内置配色。
- 厂商自动匹配使用内置色卡的 `manufacturer.code` 与 `name_zh` / `name_en` 别名；用户覆盖同 ID 时保留内置厂商元数据。独立自定义主题不参与厂商自动匹配。
- 服务端通过受会话保护的主题目录接口向前端提供运行期只读数据（仅槽位颜色、厂商元数据与来源标记），详见 [`../contracts/README.md`](../contracts/README.md) 的「主题目录 HTTP 接口」一节。

## 校验

```bash
uv run pytest tests/test_themes.py
```

校验文件命名与 `id` 一致、17 个槽位顺序完整，并按 `hud-palette.schema.json` 校验全部生效数据；同时测试主题目录加载、用户覆盖/继承、无效用户色卡跳过与默认回退基线的完整性。
