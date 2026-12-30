> 类型：过程原型（P0 组件外观包加载验证；不随正式面板发布）
> 权威范围：P0 原型产物、运行方法与协议摘要
> 失效条件：P1 正式实现启动或 v1 契约冻结时由正式 SDK 文档替代
> 最后修改：2026-12-30

# 组件外观包 P0 原型

本目录与 `web/src/poc/ui-packs/` 只用于验证组件外观包的外部构建、运行时共享、加载失败清理与性能基线。
正式面板构建（`npm run build`）只使用 `index.html`，不会包含本原型页面与产物。

## 目录

- `pack-src/`：独立原型包源码（`value@1` 翻牌读数与模拟 `confirm@1`），只导入 `vue` 与自身文件。
- `manifest.schema.json`：P0 清单 schema（Draft 2020-12）。
- `fixtures/`：参数覆盖样本与故障夹具。
- `scripts/`：包构建、夹具生成、FastAPI 夹具服务、基线采集。
- `e2e/`：Playwright 跨 Vite 开发页与 FastAPI 生产构建宿主的验证与性能基线。
- `tests/`：Python 夹具/清单/参数/修订号/SVG 白名单单测。
- `reports/`：基线、构建依赖图、夹具样本与性能实测 JSON。
- `P0_REPORT.md`：P0 结论、定案与证据。

## 运行

在 `web/` 目录下：

```bash
npm run poc:build   # 独立构建原型包 → 生成夹具快照 → 构建原型宿主生产版本
npm run poc:e2e     # 上面的构建 + Playwright（Vite 开发页 8894 / FastAPI 夹具 8895）
npm run poc:unit    # Python 夹具与 SVG 白名单单测
```

开发调试可单独启动：

```bash
npx vite --config pack-poc/vite.dev.config.ts --host 127.0.0.1 --port 8894 --strictPort
../.venv/bin/python pack-poc/fixture_server.py --port 8895
```

访问 `http://127.0.0.1:8894/poc-ui-packs.html`（Vite 开发页）或 `http://127.0.0.1:8895/`（FastAPI 提供的原型宿主生产构建）。
两者使用同一份 `pack-poc/dist/packs/poc-pack/` 产物；`/poc-fixtures/index.json` 是仅 P0 使用的场景索引。

## 原型协议摘要

- 独立包为 IIFE 单文件 `pack.js` + 可选 `pack.css` + `assets/`；构建时 `vue` 外置到宿主全局 `__SC_REMOTE_UI_PACK_RUNTIME__`。
- 运行时全局 = 完整 Vue 运行时命名空间 + `__scRemoteUiPack`：
  - `apiVersion: 1`
  - `register({ id, version, api_version, components })`：每次加载只接受首次有效注册；
  - `icons.load(name): Promise<Component>`：复用宿主 Lucide 图标工具。
- 清单经服务端解析后返回同源入口/样式/资源地址与合并后的只读 `settings`；`revision` 由清单、文件哈希与有效参数计算。
- 视图接收只读 `model`、`settings`、`assets`；模拟输入视图额外接收 `model.events` 宿主原生事件处理器并绑到单个交互根元素。
- 宿主在包实例外层标记 `data-sc-ui-pack="<id>@<version>"`，包 CSS 的所有选择器由 SDK 构建期挂到该属性下。
