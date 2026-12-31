"""对打包产物做离线烟测：解压 zip 后验证预检与真实启动。"""

from __future__ import annotations

import asyncio
import glob
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path

import websockets
from websockets.exceptions import ConnectionClosed


def _resolve_artifact(raw: str) -> Path:
    matches = [Path(item) for item in glob.glob(raw)]
    if not matches:
        raise SystemExit(f"未找到打包产物：{raw}")
    if len(matches) > 1:
        matches.sort(key=lambda item: item.stat().st_mtime, reverse=True)
    return matches[0]


def _decode(data: bytes) -> str:
    for encoding in ("utf-8", "gbk", "cp936"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="replace")


def _free_port() -> int:
    probe = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])
    finally:
        probe.close()


def _http_get(url: str) -> tuple[int, str]:
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(url, timeout=5) as response:
        body = response.read()
        return int(response.status), _decode(body)


async def _expect_unauthorized_ws(port: int) -> None:
    uri = f"ws://127.0.0.1:{port}/ws"
    origin = f"http://127.0.0.1:{port}"
    try:
        async with websockets.connect(uri, additional_headers={"Origin": origin}) as socket_:
            try:
                await asyncio.wait_for(socket_.recv(), timeout=5)
            except ConnectionClosed as exc:
                if exc.rcvd is None or exc.rcvd.code != 4401:
                    raise SystemExit(f"未授权 WS 关闭码异常：{exc}") from exc
                return
            raise SystemExit("未授权 WS 未被关闭")
    except ConnectionClosed as exc:
        if exc.rcvd is None or exc.rcvd.code != 4401:
            raise SystemExit(f"WS 握手阶段关闭异常：{exc}") from exc


def _wait_http(url: str, timeout: float = 20.0) -> tuple[int, str]:
    deadline = time.monotonic() + timeout
    last_error: Exception | None = None
    while time.monotonic() < deadline:
        try:
            return _http_get(url)
        except Exception as exc:  # noqa: BLE001 - 轮询等待服务启动
            last_error = exc
            time.sleep(0.25)
    raise SystemExit(f"等待服务启动超时：{url}（{last_error}）")


def _clean_env() -> dict[str, str]:
    env = {key: value for key, value in os.environ.items() if not key.startswith("SC_REMOTE_")}
    env["PYTHONUTF8"] = "1"
    env["PYTHONIOENCODING"] = "utf-8"
    return env


def _run_capture(
    command: list[str], *, cwd: Path, env: dict[str, str], timeout: float = 30.0
) -> tuple[int, str]:
    result = subprocess.run(
        command,
        cwd=cwd,
        env=env,
        capture_output=True,
        timeout=timeout,
        check=False,
    )
    output = _decode(result.stdout) + _decode(result.stderr)
    return result.returncode, output


def _smoke_agent_kb(kb_dir: Path, expected_version: str | None = None) -> None:
    required = [
        "AGENTS.md",
        "manifest.json",
        "reference/components.md",
        "reference/concepts.md",
        "reference/validation-rules.md",
        "reference/paths.md",
        "reference/actions.md",
        "reference/ui-packs.md",
        "data/preset.schema.json",
        "data/defaults.json",
        "data/preset-validation-cases.json",
        "data/catalog/paths/v1/paths.json",
        "data/catalog/actions/v1/actions.json",
        "data/catalog/presets/v1/concepts.json",
        "bin/sc-remote-preset-check.exe",
    ]
    for relative in required:
        if not (kb_dir / relative).is_file():
            raise SystemExit(f"Agent 知识库缺少 {relative}")

    manifest = json.loads((kb_dir / "manifest.json").read_text(encoding="utf-8"))
    if manifest.get("name") != "sc-remote-agent-knowledge-base":
        raise SystemExit(f"知识库 manifest 名称异常：{manifest}")
    if expected_version is not None and manifest.get("product_version") != expected_version:
        raise SystemExit(
            f"知识库产品版本不一致：{manifest.get('product_version')} != {expected_version}"
        )
    if not manifest.get("commit"):
        raise SystemExit("知识库 manifest 缺少 commit")

    if sys.platform != "win32":
        return
    checker = kb_dir / "bin" / "sc-remote-preset-check.exe"
    defaults = json.loads((kb_dir / "data" / "defaults.json").read_text(encoding="utf-8"))
    sample_preset = defaults["presets"][0]["preset"]
    with tempfile.TemporaryDirectory(prefix="sc-remote-kb-smoke-") as temp_name:
        sample = Path(temp_name) / "preset.json"
        sample.write_text(json.dumps(sample_preset, ensure_ascii=False), encoding="utf-8")
        code, output = _run_capture(
            [str(checker), str(sample)], cwd=Path(temp_name), env=_clean_env()
        )
        if code != 0 or '"ok": true' not in output:
            raise SystemExit(f"随包校验器校验合法预设失败（exit={code}）：{output}")
        bad = Path(temp_name) / "bad.json"
        bad.write_text("{bad", encoding="utf-8")
        code, output = _run_capture([str(checker), str(bad)], cwd=Path(temp_name), env=_clean_env())
        if code != 1 or '"code": "E_JSON"' not in output:
            raise SystemExit(f"随包校验器拒绝非法 JSON 失败（exit={code}）：{output}")


def _smoke(package_dir: Path) -> None:
    build_info_path = package_dir / "build-info.json"
    if not build_info_path.is_file():
        raise SystemExit(f"缺少 {build_info_path}")
    build_info = json.loads(build_info_path.read_text(encoding="utf-8"))
    version = str(build_info["version"])
    exe = package_dir / ("sc-remote.exe" if sys.platform == "win32" else "sc-remote")
    if not exe.is_file():
        raise SystemExit(f"缺少可执行文件：{exe}")

    panel_port = _free_port()
    admin_port = _free_port()
    while admin_port == panel_port:
        admin_port = _free_port()
    passphrase = "smoke-test-only-not-real"
    env_file = package_dir / ".env"
    env_file.write_text(
        "\n".join(
            [
                f"SC_REMOTE_GAME_PASSPHRASE={passphrase}",
                f"SC_REMOTE_PANEL_PORT={panel_port}",
                f"SC_REMOTE_ADMIN_PORT={admin_port}",
                "SC_REMOTE_LAN_HOSTS=192.0.2.10",
                "",
            ]
        ),
        encoding="utf-8",
    )

    env = _clean_env()
    with tempfile.TemporaryDirectory(prefix="sc-remote-smoke-") as temp_name:
        outside = Path(temp_name)
        try:
            code, output = _run_capture([str(exe), "--version"], cwd=outside, env=env)
            if code != 0 or version not in output:
                raise SystemExit(f"--version 失败（exit={code}）：{output}")

            code, output = _run_capture([str(exe), "--check"], cwd=outside, env=env)
            if code != 0:
                raise SystemExit(f"--check 失败（exit={code}）：{output}")
            if (
                "已配置" not in output
                or "已就绪" not in output
                or "主题色卡" not in output
                or "组件外观包" not in output
            ):
                raise SystemExit(f"--check 输出缺少预期内容：{output}")
            if passphrase in output:
                raise SystemExit("--check 输出泄漏了口令")
            default_candidates = [
                package_dir / "_internal" / "ui-packs" / "default" / "manifest.json",
                package_dir / "ui-packs" / "default" / "manifest.json",
            ]
            if not any(path.is_file() for path in default_candidates):
                raise SystemExit("便携包缺少只读默认组件外观包 ui-packs/default")
            schema_candidates = [
                package_dir / "_internal" / "web" / "pack-sdk" / "schema" / "pack.schema.json",
                package_dir / "web" / "pack-sdk" / "schema" / "pack.schema.json",
            ]
            if not any(path.is_file() for path in schema_candidates):
                raise SystemExit("便携包缺少组件外观包清单 schema")
            if (package_dir / "ui-packs").is_dir():
                raise SystemExit("便携包不应预置用户外观包目录 ui-packs/")
            _smoke_agent_kb(package_dir / "agent-knowledge-base", expected_version=version)

            process = subprocess.Popen(
                [str(exe)],
                cwd=outside,
                env=env,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
            )
            try:
                status, body = _wait_http(f"http://127.0.0.1:{panel_port}/api/health")
                if status != 200 or json.loads(body).get("status") != "ok":
                    raise SystemExit(f"面板健康检查失败：{status} {body}")

                status, body = _wait_http(f"http://127.0.0.1:{admin_port}/api/status")
                payload = json.loads(body)
                if status != 200 or payload.get("version") != version:
                    raise SystemExit(f"管理入口状态异常：{status} {body}")
                if payload.get("frozen") is not True:
                    raise SystemExit(f"管理入口未标记冻结包：{body}")

                status, body = _http_get(f"http://127.0.0.1:{panel_port}/")
                if status != 200 or "sc-remote" not in body:
                    raise SystemExit(f"面板首页异常：{status}")

                status, body = _http_get(f"http://127.0.0.1:{admin_port}/")
                if status != 200 or "sc-remote" not in body:
                    raise SystemExit(f"管理入口首页异常：{status}")

                asyncio.run(_expect_unauthorized_ws(panel_port))
            finally:
                process.terminate()
                try:
                    raw_logs, _ = process.communicate(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()
                    raw_logs, _ = process.communicate(timeout=10)
                logs = _decode(raw_logs or b"")
                if passphrase in logs:
                    raise SystemExit("服务端日志泄漏了口令")
        finally:
            if env_file.exists():
                env_file.unlink()

    print(f"smoke ok: {package_dir.name} version={version}")


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        raise SystemExit("用法：python tools/smoke_test_package.py <zip 或解压目录>")
    artifact = _resolve_artifact(argv[1])
    if artifact.is_dir():
        root = artifact.resolve()
        if (root / "AGENTS.md").is_file() and (root / "manifest.json").is_file():
            _smoke_agent_kb(root)
        else:
            _smoke(root)
        return 0
    if artifact.suffix.lower() != ".zip":
        raise SystemExit(f"不支持的产物类型：{artifact}")
    with tempfile.TemporaryDirectory(prefix="sc-remote-unzip-") as temp_name:
        temp_dir = Path(temp_name)
        with zipfile.ZipFile(artifact) as archive:
            archive.extractall(temp_dir)
        children = [path for path in temp_dir.iterdir() if path.is_dir()]
        if len(children) != 1:
            raise SystemExit("zip 顶层目录数量不是 1")
        root = children[0]
        if (root / "AGENTS.md").is_file() and (root / "manifest.json").is_file():
            _smoke_agent_kb(root)
        else:
            _smoke(root)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
