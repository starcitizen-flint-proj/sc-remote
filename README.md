# sc-remote

Star Citizen 遥测与动作接口的远程控制/显示面板项目：游戏所在机器运行服务端，浏览器通过局域网访问可自定义的控制与显示界面。

- 文档入口：[docs/INDEX.md](docs/INDEX.md)
- 使用指南：[docs/USAGE.md](docs/USAGE.md)
- 开发状态：[docs/STATUS.md](docs/STATUS.md)
- 架构与边界：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- 开发路线：[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)
- 组件外观包契约：[docs/CONTRACT_UI_PACKS.md](docs/CONTRACT_UI_PACKS.md)

> 本项目为独立非官方项目，未获 Roberts Space Industries 或 Cloud Imperium Games 背书或支持。

## 目录

| 路径 | 内容 |
| --- | --- |
| `server/` | Python 3.14 服务端领域层（`server/src/sc_remote/`） |
| `web/` | Vue 3 + TypeScript + Vite 浏览器面板与状态消费库 |
| `web/pack-sdk/` | 组件外观包独立构建、校验、参数示例与离线预览工具及示例包 |
| `contracts/` | 浏览器 ↔ 服务端版本化 JSON 契约与共享样本 |
| `proto/` | 上游官方 SDK proto 来源与说明 |
| `themes/` | 上游提取的厂商 HUD 色板数据（schema、palettes、previews） |
| `tools/` | 本地工具（`gen_proto.py` 从 `proto/` 生成 gRPC 桩代码） |
| `tests/` | Python 服务端测试（与 `server/src/` 结构对应） |
| `docs/` | 权威文档与状态 |

## 开发检查

产品版本号位于 `server/src/sc_remote/version.py`（与契约 `schema_version`、预设版本相互独立）。

WSL2 侧使用 uv 托管的 Python 3.14 与仓库内 `.venv`；镜像设置见 `uv.toml`。

```bash
uv sync
uv run ruff check .
uv run ruff format --check .
uv run mypy .
uv run pytest --cov --cov-fail-under=70

cd web
npm ci
npm run typecheck
npm test
npm run build
npm run e2e:only   # 真实浏览器 E2E（需已 build；首次按需 npx playwright install chromium）

# 组件外观包 SDK：独立构建校验默认包/局部示例包，验证独立目录从零构建与一致性
npm run pack-sdk:build
node pack-sdk/scripts/verify-artifacts.mjs
npm run pack-sdk:verify-independent
```

真实浏览器 E2E 默认启动 `web/e2e/server.py` 夹具服务（真实 FastAPI/WS 服务 + 可控合成遥测/FakeActionTransport），使用 Playwright Chromium 覆盖配对授权、默认预设上下文自动切换、编辑持久化、主题、动作保护、审计筛选与组件外观包独立选包；`npm run e2e` 会先构建前端再运行。E2E 生成物位于 `web/test-results/`（已忽略）。

CI（`.github/workflows/ci.yml`）在构建后会安装 Chromium 与中文字体并运行全部真实浏览器 E2E 与 UI 样式矩阵（仅几何与样式断言，不启用截图基线），同时把 `web/test-results/ui-review/` 上传为 artifact。

UI 样式测试轮使用 `npm run e2e:ui`（或先构建后 `npx playwright test e2e/ui-style.spec.ts`）：Playwright 配置会自动启动测试专用的 Vite 服务提供 `web/ui-matrix.html` 组件矩阵页（该页只用于测试，不进入发布版 `dist`），在真实 Chromium 中按精确像素尺寸检查 17 个通用组件、占位与弹框的尺寸档位边界、裁剪、遮挡、输入组件交互态，并可用 `web/ui-matrix.html?suite=orientationProbe` 查看纵向布局按钮（tap / hold / timed_hold / confirm / switch）的横向文本与模拟竖排文本对照（竖排仅单列结果计入更优，多列换行不算）；测试输出截图与 `orientation-probe.json` 等报告到 `web/test-results/ui-review/`（已忽略，供人工与多模态走查）。截图需要系统安装中文字体（如 Microsoft YaHei / Noto Sans CJK），否则中文会渲染为方框。

提交前自动修复与推送前整仓类型检查由 `.pre-commit-config.yaml` 提供，每个 clone 执行一次：

```bash
uv run pre-commit install
```

## 构建 Windows 便携试用包

共用一套 `packaging/` 与 `tools/` 脚本，产物为主包 `dist/sc-remote-<版本>-win-x64.zip`（PyInstaller onedir，目标机无需 Python/Node）与 Agent 知识库独立包 `dist/sc-remote-agent-kit-<版本>-win-x64.zip`：

```powershell
# 先构建前端（web/dist），再在 Windows 侧环境执行打包与烟测
# 打包脚本会自动调用 Node 构建组件外观包、导出 Agent 知识库并用 Go 编译随包校验器
cd web; npm ci; npm run build; cd ..
.venv_win\Scripts\python.exe tools\build_package.py
.venv_win\Scripts\python.exe tools\smoke_test_package.py "dist\sc-remote-[0-9]*.zip"
.venv_win\Scripts\python.exe tools\smoke_test_package.py "dist\sc-remote-agent-kit-*.zip"
```

- Agent 知识库由 `tools/export_agent_kb.py` 从 `catalog/`、契约与共享测试向量组装，产物在 `build/agent-knowledge-base/`（不入仓）；主包内放在 exe 同级 `agent-knowledge-base/`，独立包顶层目录同名；随包 Go 校验器源码在 `tools/presetcheck/`。生成与漂移检查、校验器契约见 [docs/CONTRACT_AGENT_KB.md](docs/CONTRACT_AGENT_KB.md)。
- 本地导出与检查：`uv run python tools/export_agent_kb.py`、`uv run python tools/export_agent_kb.py --check`；本地校验器测试：`cd tools/presetcheck && go test ./...`。
- 运行时只读资源（前端构建、契约 schema、内置主题色卡、独立默认组件外观包 `ui-packs/default/`）由 `server/src/sc_remote/paths.py` 在源码与冻结包两种布局下解析；
- 便携包配置读取 exe 同目录的 `.env`、用户色卡默认放 exe 同目录 `themes\user\`，录制等相对路径也相对该目录；
- GitHub Actions 工作流 `.github/workflows/release.yml` 在 `workflow_dispatch` 或 `v*` tag 时于 Windows runner 构建、烟测并上传 zip 与 sha256；
- 打包排除 `.env`、`themes/user/`、日志与测试，`licenses/` 随包携带上游 `LICENSE` / `NOTICE`。

## 运行服务端

```bash
cp .env.example .env       # 填写本机游戏口令；.env 已被 git 忽略
uv run python run.py       # 或：PYTHONPATH=server/src uv run python -m sc_remote
```

- 查看版本：`uv run python run.py --version`（打包后为 `sc-remote.exe --version`）。

- 启动前预检（检查回环端点、口令格式、端口占用、前端构建与局域网地址，不显示口令内容）：
  `uv run python run.py --check`
- 本机管理入口：`http://127.0.0.1:8766`（仅回环；开启局域网访问、配对窗口、会话权限与撤销、实时动作白名单摘要与审计查询）
- 面板：`http://127.0.0.1:8765`（默认仅回环；在管理入口开启局域网后绑定局域网可达地址）
- 游戏遥测只连接回环地址（默认 `127.0.0.1:2942`），口令只从环境变量或本机 `.env` 读取到服务端内存，不进入浏览器、日志或提交。
- `proto/` 变化后重新生成桩代码：`uv run python tools/gen_proto.py`。

CI 位于 `.github/workflows/ci.yml`，按 lint / format / typecheck / test（Python 与前端）顺序执行。
