# catalog

预设配置的语义目录，作为语言无关的契约资产管理。页面内帮助与发布版 Agent 知识库都从本目录导出，不另写第二份文案。

## 目录

```text
catalog/
├── presets/v1/
│   ├── components/<component>.json   # 17 个通用组件的职责、适用/不适用、字段说明、示例、易错点
│   ├── concepts.json                 # 通用概念与规则（预设结构、布局、配色、匹配、绑定、可用性、动作、占位、尺寸）
│   └── validation-rules.json         # 语义校验诊断代码、级别与说明（稳定代码，供页面/知识库/校验器引用）
├── paths/v1/
│   ├── curated/*.json                # 人工维护的状态路径语义覆盖层（按领域分文件）
│   └── paths.json                    # 由 tools/gen_path_catalog.py 生成的合并产物（类型/presence + 语义 + 未标注路径）
├── actions/v1/
│   └── actions.json                  # 常用动作静态参考（常用子集，实时白名单仍须运行期查询）
├── ui-packs/v1/
│   ├── intro.json                    # 组件外观包机制简介：替换范围、内置/外部包与信任边界
│   ├── usage.json                    # 已有外观包时的安装、参数、重启、设备选包与恢复内置说明
│   ├── development.json              # 外观包开发与打包指南：清单、限制、SDK、运行时、视图与样式
│   └── recommendations.json          # 由内置默认包总结的字号与排版推荐（非硬性要求）
└── agent/v1/
    └── entry.json                    # Agent 知识库入口模板：边界声明、阅读顺序、校验器用法与数据说明
```

共享测试向量位于 `tests/fixtures/preset-validation-cases.json`（单预设与跨预设 collection 用例），各语言校验实现应对同一批用例产出一致的 `valid` 与诊断集合。

## 约定

- **只写语义。** 字段的范围、枚举、必填等结构约束以 `contracts/presets/v1/preset.schema.json` 为唯一来源，目录里只解释字段含义、默认值行为、交互语义与使用建议。
- **覆盖率是硬门槛。** `web/tests/presetCatalog.test.ts` 校验 schema 中每个组件配置字段都有对应说明条目、条目里没有 schema 不存在的字段、组件标识与组件注册表一致、所有示例实例能通过预设校验。新增或修改 schema 字段时必须同步目录，否则测试失败。
- **示例必须是可校验的完整组件实例。** 用于页面与 Agent 参考，同时充当覆盖率测试的输入。
- 概念条目覆盖跨组件规则（条件匹配、Availability 四态、动作安全边界等），不要在各组件条目里重复整段规则。

## 状态路径目录

- **结构信息自动派生**：路径、值类型、presence 从 `contracts/v2/messages.schema.json` 的规范化状态树提取，不手抄类型。
- **语义来自覆盖层**：`curated/*.json` 按路径提供中文标签、说明、单位、枚举含义、推荐组件、关联上下文与注意事项。覆盖层中出现不存在于状态树的路径、未知组件/上下文或重复定义时生成失败。
- **生成产物入库**：`paths.json` 是生成产物，含全部状态路径（未标注语义的 `curated: false` 也会列出）；`tests/test_path_catalog.py` 校验它与源一致。
- 生成与检查：
  ```bash
  uv run python tools/gen_path_catalog.py
  uv run python tools/gen_path_catalog.py --check
  ```
- 覆盖层字段：`label`（必填）、`summary`（必填）、`unit`、`enum_meanings`、`recommended_components`（必须为已注册通用组件 id）、`contexts`（内置 8 个上下文 id）、`notes`。

## 校验诊断约定

- 结构合法性由 `contracts/presets/v1/preset.schema.json` 唯一决定；`validation-rules.json` 只登记语义诊断的稳定代码。
- 诊断分 `error` 与 `warning`：`error` 阻断保存/导入；`warning` 不阻断，界面与 Agent 校验器应展示但不拒绝。
- `W_UNKNOWN_STATE_PATH` 只告警不拒绝：状态树由描述符派生且允许未来字段；`W_RANGE_NOT_INCREASING` 按文档语义组件仍可显示但对应区间不生效。
- 动作实时白名单、`holdable` 与运行期回退（非法图标、未注册组件占位）不属于单文件离线校验。

## 静态动作目录

- `actions/v1/actions.json` 是常用动作子集：动作名、分类、中文标签、说明、常见关联状态路径与注意事项。
- 不代表当前可用集合，也不固化 `holdable`；动作名必须命中游戏实时白名单，且只由浏览器用户手势触发。
- 动作名必须符合预设 schema 的 `actionName` 约束；`related_paths` 必须指向已标注语义的路径目录条目。

## 外观包目录

- `ui-packs/v1/` 整理组件外观包（UI 包）机制：`intro.json` 机制简介、`usage.json` 已有包时的使用方法、`development.json` 开发与打包指南、`recommendations.json` 字号与排版推荐。
- `recommendations.json` 中的字号、档位与排版数值由内置默认外观包总结而来，是**推荐**而非硬性要求，用于辅助开发者做出易用的 UI；外部包可以自行设计外观与排版，只要满足 `docs/CONTRACT_UI_PACKS.md` 即可。该文件不参与预设校验，校验器也不对字体字号或排版做强制检查。
- `web/tests/uiPackCatalog.test.ts` 校验四个文件的结构与版本，并核对 `recommendations.json` 的数值与当前默认包源码（`web/src/ui/sizing.ts` 等）一致，避免默认包调整后推荐文档漂移；该测试只约束仓库内文档同步，不约束外部 UI 包。
- 外观包契约、路由与错误码以 `docs/CONTRACT_UI_PACKS.md` 为准；安装与排障见 `docs/USAGE.md` 第 9 节。

## Agent 知识库入口

- `agent/v1/entry.json` 是发布版 Agent 知识库入口 `AGENTS.md` 的唯一模板：边界声明、阅读顺序、随包校验器用法与数据说明只在此维护。
- 发布版知识库由 `tools/export_agent_kb.py` 从本目录、契约与共享测试向量组装生成，产物不入仓；布局、`manifest.json` 与校验器契约见 `docs/CONTRACT_AGENT_KB.md`。

## 修改流程

1. 先改 `contracts/presets/v1/preset.schema.json`（及权威文档 `docs/UI_SCHEMA.md` / `docs/UI_COMPONENTS.md`）。
2. 同步本目录对应组件条目或概念条目；状态树字段变化时运行路径目录生成器并按需补覆盖层。
3. 默认外观包字号/档位变化时同步更新 `ui-packs/v1/recommendations.json`；外观包契约变化时同步更新 `ui-packs/v1/` 其余条目。
4. 在 `web/` 下执行 `npm test -- presetCatalog pathCatalog uiPackCatalog` 与 `npm run typecheck`；在仓库根执行 `uv run pytest tests/test_path_catalog.py`。
5. 修改上述目录或入口模板后，重新导出并检查 Agent 知识库：
   ```bash
   uv run python tools/export_agent_kb.py
   uv run python tools/export_agent_kb.py --check
   ```
