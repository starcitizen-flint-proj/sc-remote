> 类型：权威设计
> 权威范围：面板视觉语言：适用范围、固定规则、颜色主题模型与官方色卡映射、已确认配色、主题机制、主题数据存放
> 失效条件：主题方向、颜色角色映射、组件外观规则或主题数据位置变化时
> 最后修改：2026-12-24

# 界面视觉风格

本文只记录已确认的视觉规则。布局与界面结构见 [UI_ARCHITECTURE.md](UI_ARCHITECTURE.md)，组件职责与交互语义见 [UI_COMPONENTS.md](UI_COMPONENTS.md)。未定项集中在第 6 节，不在此处写候选方案。

## 1. 适用范围

- 初版只做深色主题，不做浅色主题。
- 颜色主题只作用于面板界面：顶栏、画布、组件、抽屉、编辑态与弹窗。
- 配对页与管理页固定使用基线深色主题，不随用户选择的主题或当前载具变化。
- 主题只替换颜色；当前版本中，字体与字号阶梯、边框与圆角、间距、图标、装饰与组件结构不随厂商风格变化。

## 2. 颜色主题

### 2.1 颜色命名

每套颜色使用一个json文件保存，主题键直接使用官方色卡的 17 个槽位标签，原名保留、不裁剪、不重命名：

```text
Base
Positive
Moderate
Critical
Accent1
Accent2
Bright
Selected
Disabled
Background
ContactNeutral
ContactParty
ContactPositiveRep
ContactNegativeRep
ContactAgressive
ContactUnknown
MissionObjectives
```

这些颜色标签作为基础颜色使用，对于组件背景等再根据一定的规则程序化的派生出次级颜色。

### 2.2 默认主题与已确认配色

- 默认主题是自有基线深色主题，独立于厂商主题，数据同步存放于 [`themes/v1/palettes/DEFAULT.json`](../themes/v1/palettes/DEFAULT.json)。

| 标签名 | 值 |
| ------ | ---- |
| Base | `#b3e5fc` |
| Positive | `#4cc38a` |
| Moderate | `#f0b429` |
| Critical | `#e5544b` |
| Accent1 | `#4aa8ff` |
| Accent2 | `#64d8d0` |
| Bright | `#e8edf2` |
| Selected | `#80d4ff` |
| Disabled | `#526675` |
| Background | `#080808` |
| ContactNeutral | `#c8d2dc` |
| ContactParty | `#5ab0ff` |
| ContactPositiveRep | `#59cf72` |
| ContactNegativeRep | `#ff8a3d` |
| ContactAgressive | `#ff4545` |
| ContactUnknown | `#919eab` |
| MissionObjectives | `#f3dc6e` |

### 2.3 颜色派生规则

复用程度比较高的为：

- **主题色50%派生**：50%主题色 + 50%背景色
- **主题色20%派生**：20%主题色 + 80%背景色

具体组件里复用到的变体，以`主题色x%派生`标记，即默认另外`(100-x)%`的比例为背景色，除非另行说明

### 2.4 主题数据存放

- 厂商色板与默认基线主题的正式数据存放于仓库顶层 [`themes/v1/`](../themes/README.md)：`palettes/<ID>.json` 为数据文件（默认主题为 `DEFAULT.json`，无游戏来源字段，槽位 `source` 为 `baseline`），`previews/<ID>.md` 与 `<ID>.png` 为由 json 生成的预览，`hud-palette.schema.json` 为 JSON Schema。
- 每份 json 的 `schema` 固定为 `sc-remote.hud-palette.v1`，`id` 与文件名一致；目录 `v1` 与 schema 版本对应，不兼容变更新建 `v2/`。
- 运行时只读取 `palettes/` 下的 json；`web/design/` 仅存放概念稿与草稿，不承载正式主题数据。
- 数据格式、提取来源与校验命令见 [`themes/README.md`](../themes/README.md)。

## 3. 组件视觉设计

### 3.1 组件共用约束

#### 3.1.1 共用名词说明

**外边框**：组件占用网格的边界，格式统一

**内边框**：组件实际显示/互动的边界

**背景色**：内边框内的背景颜色

- 内边框和外边框之间不设背景色，直接显示页面背景色

#### 3.1.2 共用风格

- 组件外边框有一个可选显示与否的1px描边，使用颜色：`TODO`
- 组件外边框和实际组件之间设置3px的空间，不填充，直接露出页面背景

### 3.2 通用组件 - 按钮设计

#### 3.2.1 按钮组件整体设计

按钮使用2种颜色，此处标记为`--color-btn-accent`和`--color-btn-text`

**结构与边框**

- 按钮占满自身网格单元，外底与内按钮面之间留 3px 空间（内按钮面 `inset: 3px`）；内、外边框之间不填充，直接露出页面背景。
- 内边框无圆角（`border-radius: 0`）：上、左、右边框各 1px，底边 4px 加厚，加厚底边用于表达按钮的物理边沿。
  - **注意：这一条不适用于开关型按钮**
- 按钮外层裁切超出网格单元的内容，内边框不响应指针事件。

**内容布局**

- 按钮内容横向排列、垂直居中：左侧图标，右侧文案区；standard 档间距 12px，compact 档间距 8px。
- 图标为 Lucide 线性图标，正方形，边长与主文字字号一致（`--label-fs`）；描边宽度 2px，线端与转角为圆头。
- 文案区纵向排列、左对齐，仅显示主文案，行与行间距 3px；主文案加粗（字重 700），行高 1.1，超长时以省略号截断。
  - TODO：补一条换行的规定
  - TODO：补一条特殊按钮副文案的规定
- 为视觉居中做轻微上移：主文案 `translateY(-1.5px)`，compact 档 `translateY(-1px)`。

**尺寸档位**

| 档位 | 占格高度 | 内边距（上 右 下 左） | 主文字字号 |
| --- | --- | --- | --- |
| compact | 1 行 | `0 12px 3px` | 16px |
| standard | 2 行 | `14px 18px 17px` | 24px |

- 底边加厚 4px，因此下内边距比上内边距多 3px，保持内容视觉居中。
- 按钮高度随网格档位变化，字号不随按钮宽度缩放。
- 

**状态表现**

- 按下（`active`）：

> TODO: 补一下纵向排版
>
> 
