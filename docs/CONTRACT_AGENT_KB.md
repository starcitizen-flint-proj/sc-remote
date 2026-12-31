> 类型：权威契约
> 权威范围：发布版通用 Agent 知识库的目录布局、清单字段、生成来源、随包预校验器接口与交付物边界
> 失效条件：知识库目录结构、manifest 字段、导出脚本、校验器 CLI/输出或交付包布局变化时
> 最后修改：2026-12-31

# Agent 知识库契约

发布版 Agent 知识库是给通用 Agent 读取的离线资料与随包校验器，用于校验、生成和修改 sc-remote 面板预设 JSON（`schema_version: 1`）。它不是内置 Agent，不提供动作触发能力，也不包含运行时导出接口；知识库内容随仓库版本生成、随发布包交付。

## 1. 交付物与目录布局

| 交付物 | 位置 | 说明 |
| --- | --- | --- |
| 导出产物 | `build/agent-knowledge-base/`（不入仓） | 由 `tools/export_agent_kb.py` 生成 |
| 主包内目录 | `sc-remote-<版本>-win-x64.zip` 内与 `sc-remote.exe` 同级 `agent-knowledge-base/` | 不进 PyInstaller `_internal` |
| 独立包 | `dist/sc-remote-agent-kit-<版本>-win-x64.zip` | 顶层目录为 `agent-knowledge-base/`，附 `.sha256`；内容与主包内目录一致，仅 Windows 构建 |

知识库目录固定结构：

```text
agent-knowledge-base/
├── AGENTS.md                    # 通用 Agent 入口
├── manifest.json                # 清单与版本信息
├── reference/
│   ├── components.md            # 17 个通用组件语义
│   ├── concepts.md              # 通用概念与跨组件规则
│   ├── validation-rules.md      # 语义校验诊断代码与级别
│   ├── paths.md                 # 状态路径目录（含未标注语义路径）
│   ├── actions.md               # 常用动作静态参考
│   └── ui-packs.md              # 外观包机制说明与排版推荐（只读参考）
├── data/
│   ├── preset.schema.json       # 契约原样拷贝
│   ├── defaults.json
│   ├── preset-validation-cases.json
│   └── catalog/
│       ├── presets/v1/{components/*.json, concepts.json, validation-rules.json}
│       ├── paths/v1/paths.json
│       ├── actions/v1/actions.json
│       └── ui-packs/v1/*.json
└── bin/
    └── sc-remote-preset-check.exe   # 仅构建时由 Go 源码编入
```

`bin/` 不在导出阶段生成；构建脚本编出 `sc-remote-preset-check.exe` 后一起进入主包与独立包。

## 2. 生成规则与来源

- 文案只来自仓库已有资产，不手写第二份：`catalog/presets/v1/`、`catalog/paths/v1/paths.json`、`catalog/actions/v1/actions.json`、`catalog/ui-packs/v1/`、`contracts/presets/v1/` 与 `tests/fixtures/preset-validation-cases.json`。
- `AGENTS.md` 由 `catalog/agent/v1/entry.json` 渲染；边界声明、阅读顺序、校验器用法与数据说明只在该文件维护。
- 所有生成 Markdown 文件以固定提示头标注「由 `tools/export_agent_kb.py` 生成，请勿手工修改」。
- 输出确定性：文件按路径排序、JSON 缩进 2 并保留中文、末尾换行、不写生成时间；相同提交重复导出必须字节一致。
- `data/` 内文件为源文件原样字节拷贝；`manifest.json` 的 `commit` 取当前 git 短提交号，无法取得时为 `unknown`。
- 生成物不入仓。CI 运行 `uv run python tools/export_agent_kb.py --out build/agent-knowledge-base` 后执行 `uv run python tools/export_agent_kb.py --check --out build/agent-knowledge-base` 防漂移；`tests/test_agent_kb.py` 校验产出内容、确定性与 `--check` 的漂移检测。
- 外观包（UI 包）的语义目录一并拷入 `data/` 并渲染为 `reference/ui-packs.md`；其中 `recommendations.json` 是推荐而非硬性要求，不参与预设校验。知识库不产出外观包代码。

## 3. `manifest.json`

顶层为 JSON 对象，字段固定：

| 字段 | 含义 |
| --- | --- |
| `name` | 固定 `sc-remote-agent-knowledge-base` |
| `manifest_version` | 清单结构版本，当前为 `1` |
| `product_version` | 产品版本，取自 `server/src/sc_remote/version.py` 的 `VERSION` |
| `preset_schema_version` | 预设 schema 版本，取自 `preset.schema.json` 的 `schema_version.const` |
| `state_schema_version` | 规范化状态契约版本，取自 `paths.json` 的 `schema_version` |
| `paths_catalog_version` | 状态路径目录版本，取自 `paths.json` 的 `version` |
| `actions_catalog_version` | 静态动作目录版本，取自 `actions.json` 的 `version` |
| `ui_packs_api_version` | 外观包清单 `api_version` |
| `ui_packs_catalog_version` | 外观包语义目录四个文件的共同 `version` |
| `validation_cases_version` | 共享测试向量 `version` |
| `agent_catalog_version` | 入口模板 `catalog/agent/v1/entry.json` 的 `version` |
| `commit` | 生成时 git 短提交号或 `unknown` |

导出时校验共享向量 `schema_version` 与预设 schema 一致、外观包四个语义文件 `version` / `api_version` 一致；不一致直接失败。

## 4. 随包校验器

`bin/sc-remote-preset-check.exe` 由 `tools/presetcheck/` 的独立 Go module 构建，校验规则与 `web/src/presets/schema.ts` 对齐（迁移检查 + JSON Schema Draft 2020-12 结构校验 + 语义诊断 + 跨预设校验），共用 `tests/fixtures/preset-validation-cases.json` 测试向量。

### 数据文件

- 默认从可执行文件所在目录的 `../data/` 读取 `preset.schema.json` 与 `catalog/paths/v1/paths.json`；可用 `--data-dir <目录>` 覆盖。
- 数据文件缺失或非法时退出码 `2`，不输出校验报告。
- 校验器只校验预设 JSON；不校验外观包清单/代码、图标名合法性或运行期实时动作白名单，也不提供动作触发能力。

### CLI

```text
sc-remote-preset-check.exe <preset.json> [更多 preset.json]
sc-remote-preset-check.exe --collection <preset.json>...
```

- 不带 `--collection`：逐个文件校验，各自产生 `results` 项；文件之间互不影响。
- 带 `--collection`：逐个文件校验后，对通过校验的预设额外检查 `context_id` 唯一性，冲突产生 `E_DUPLICATE_CONTEXT_ID` 并写入 `collection_diagnostics`；未通过校验或解析的文件在集合中占位但跳过上下文检查。
- 每个文件按 `parsePresetJson` 语义先检查版本迁移（`schema_version` 高于当前或缺迁移报 `E_MIGRATION`），非法 JSON 报 `E_JSON`；通过后执行结构校验（任何结构错误至少产生一条 `E_SCHEMA`），再执行语义诊断。
- 退出码：`0` 校验通过（可含 `warning`）；`1` 存在 `error` 级诊断；`2` 用法错误、文件不可读或数据文件缺失。
- `-h` / `--help` 输出用法并以 `0` 退出。

### 输出 JSON

```json
{
  "ok": true,
  "mode": "single",
  "results": [
    {
      "file": "preset.json",
      "valid": true,
      "diagnostics": [
        { "severity": "warning", "code": "W_UNKNOWN_STATE_PATH", "path": "$.components[0].binding.path", "message": "..." }
      ]
    }
  ],
  "collection_diagnostics": []
}
```

- `ok` 为全部文件 `valid` 且 `collection_diagnostics` 不含 `error`。
- `mode` 为 `single` 或 `collection`；`diagnostics` 与 `collection_diagnostics` 始终为数组。
- 诊断字段与前端 `PresetDiagnostic` 一致：`severity`（`error` | `warning`）、`code`（见 `reference/validation-rules.md`）、`path`（JSONPath）、`message`。
- 按文件输入的合法 JSON 不会产生 `E_NON_FINITE`（标准 JSON 不接受 NaN / Infinity，解析阶段按 `E_JSON` 处理）；该诊断仅用于对象内存校验。

## 5. 信任与边界

- 知识库自包含、可离线阅读；不连接网络，不包含游戏口令、凭据或本机路径。
- 不内置 Agent，不要求自建模型或工具；兼容任意能读取文件的通用 Agent。
- 产出范围仅限预设 JSON 的生成与修改；不提供动作触发、不固化实时动作白名单或 `holdable`，静态动作目录只是常用参考。
- 外观包是与面板同源的可执行代码、没有沙箱；知识库只说明其边界与机制，不指导或允许 Agent 生成、修改外观包代码。
- 不提供运行时知识库导出端点；知识库随仓库版本更新并在发布时重新生成。

## 6. 构建与烟测接入

- `tools/build_package.py`：导出到 `build/agent-knowledge-base/` → 用 Go 编译 `bin/sc-remote-preset-check.exe` → 拷贝进主包 exe 同级 → 生成主包与独立包 zip 及各自 `.sha256`。
- `tools/smoke_test_package.py`：校验主包与独立包的知识库必需文件与 `product_version`；Windows 上运行随包校验器的合法预设与非法 JSON 用例；独立包按顶层 `agent-knowledge-base/` 识别。
- CI 运行导出检查与 `go test ./tools/presetcheck/...`；发布工作流安装 Go 后构建两个包并分别烟测、上传。
