# sc-remote

Star Citizen 遥测与动作接口的远程控制/显示面板项目：游戏所在机器运行服务端，浏览器通过局域网访问可自定义的控制与显示界面。

- 文档入口：[docs/INDEX.md](docs/INDEX.md)
- 使用指南：[docs/USAGE.md](docs/USAGE.md)
- 开发状态：[docs/STATUS.md](docs/STATUS.md)
- 架构与边界：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- 开发路线：[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)

> 本项目为独立非官方项目，未获 Roberts Space Industries 或 Cloud Imperium Games 背书或支持。

## 目录

| 路径 | 内容 |
| --- | --- |
| `server/` | Python 3.14 服务端领域层（`server/src/sc_remote/`） |
| `web/` | Vue 3 + TypeScript + Vite 浏览器面板与状态消费库 |
| `contracts/` | 浏览器 ↔ 服务端版本化 JSON 契约与共享样本 |
| `proto/` | 上游官方 SDK proto 来源与说明 |
| `themes/` | 上游提取的厂商 HUD 色板数据（schema、palettes、previews） |
| `tools/` | 本地工具（`gen_proto.py` 从 `proto/` 生成 gRPC 桩代码） |
| `tests/` | Python 服务端测试（与 `server/src/` 结构对应） |
| `docs/` | 权威文档与状态 |

## 开发检查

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
```

真实浏览器 E2E 默认启动 `web/e2e/server.py` 夹具服务（真实 FastAPI/WS 服务 + 可控合成遥测/FakeActionTransport），使用 Playwright Chromium 覆盖配对授权、默认预设上下文自动切换、编辑持久化、主题、动作保护与审计筛选；`npm run e2e` 会先构建前端再运行。E2E 生成物位于 `web/test-results/`（已忽略）。

提交前自动修复与推送前整仓类型检查由 `.pre-commit-config.yaml` 提供，每个 clone 执行一次：

```bash
uv run pre-commit install
```

## 运行服务端

```bash
cp .env.example .env       # 填写本机游戏口令；.env 已被 git 忽略
uv run python run.py       # 或：PYTHONPATH=server/src uv run python -m sc_remote
```

- 启动前预检（检查回环端点、口令格式、端口占用、前端构建与局域网地址，不显示口令内容）：
  `uv run python run.py --check`
- 本机管理入口：`http://127.0.0.1:8766`（仅回环；开启局域网访问、配对窗口、会话权限与撤销、实时动作白名单摘要与审计查询）
- 面板：`http://127.0.0.1:8765`（默认仅回环；在管理入口开启局域网后绑定局域网可达地址）
- 游戏遥测只连接回环地址（默认 `127.0.0.1:2942`），口令只从环境变量或本机 `.env` 读取到服务端内存，不进入浏览器、日志或提交。
- `proto/` 变化后重新生成桩代码：`uv run python tools/gen_proto.py`。

CI 位于 `.github/workflows/ci.yml`，按 lint / format / typecheck / test（Python 与前端）顺序执行。
