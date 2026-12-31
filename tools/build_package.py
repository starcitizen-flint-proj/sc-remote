"""构建 Windows 便携试用包（PyInstaller onedir + zip + sha256）。

用法（在 Windows 侧 Python 环境执行，需已安装 dev 依赖并构建好 web/dist）：

    .venv_win\\Scripts\\python.exe tools\\build_package.py
"""

from __future__ import annotations

import hashlib
import json
import platform
import re
import shutil
import subprocess
import sys
import zipfile
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VERSION_FILE = ROOT / "server" / "src" / "sc_remote" / "version.py"
AGENT_KB_DIR = ROOT / "build" / "agent-knowledge-base"
PRESETCHECK_MODULE = ROOT / "tools" / "presetcheck"
PRESETCHECK_EXE = "sc-remote-preset-check.exe"


def _read_version() -> str:
    match = re.search(r'VERSION\s*=\s*"([^"]+)"', VERSION_FILE.read_text(encoding="utf-8"))
    if match is None:
        raise SystemExit("无法从 version.py 读取版本号")
    return match.group(1)


def _git_commit() -> str:
    try:
        result = subprocess.run(
            ["git", "-C", str(ROOT), "rev-parse", "--short", "HEAD"],
            capture_output=True,
            text=True,
            check=True,
        )
    except OSError, subprocess.CalledProcessError:
        return "unknown"
    return result.stdout.strip() or "unknown"


def _platform_tag() -> str:
    if sys.platform == "win32" and platform.machine().lower() in {"amd64", "x86_64"}:
        return "win-x64"
    return f"{sys.platform}-{platform.machine().lower()}"


def _write_json(path: Path, data: object) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _make_zip(source_dir: Path, zip_path: Path, top_name: str) -> None:
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path in sorted(source_dir.rglob("*")):
            if path.is_dir():
                continue
            archive.write(path, (Path(top_name) / path.relative_to(source_dir)).as_posix())


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _write_checksum(zip_path: Path) -> Path:
    digest = _sha256(zip_path)
    sha_path = zip_path.with_name(zip_path.name + ".sha256")
    sha_path.write_text(f"{digest}  {zip_path.name}\n", encoding="utf-8")
    return sha_path


def _build_agent_knowledge_base() -> Path:
    subprocess.run(
        [
            sys.executable,
            str(ROOT / "tools" / "export_agent_kb.py"),
            "--out",
            str(AGENT_KB_DIR),
        ],
        cwd=ROOT,
        check=True,
    )
    go = shutil.which("go")
    if go is None:
        raise SystemExit("缺少 Go 工具链，无法构建随包预设校验器；请安装 Go 1.24+")
    bin_dir = AGENT_KB_DIR / "bin"
    bin_dir.mkdir(parents=True, exist_ok=True)
    checker = bin_dir / PRESETCHECK_EXE
    subprocess.run(
        [
            go,
            "build",
            "-trimpath",
            "-ldflags",
            "-s -w",
            "-o",
            str(checker),
            ".",
        ],
        cwd=PRESETCHECK_MODULE,
        check=True,
    )
    if not checker.is_file():
        raise SystemExit(f"Go 未生成预设校验器：{checker}")
    return AGENT_KB_DIR


def main() -> int:
    version = _read_version()
    web_dist = ROOT / "web" / "dist"
    if not (web_dist / "index.html").is_file():
        raise SystemExit("缺少 web/dist/index.html，请先在 web 目录执行 npm run build")

    if sys.platform != "win32":
        raise SystemExit("当前构建脚本只用于在 Windows 环境下生成 Windows 便携包")

    node = shutil.which("node")
    if node is None:
        raise SystemExit("缺少 node，无法构建组件外观包；请先安装 Node.js 22")
    subprocess.run(
        [node, str(ROOT / "web" / "pack-sdk" / "scripts" / "build-all.mjs")],
        cwd=ROOT,
        check=True,
    )
    default_pack = ROOT / "build" / "ui-packs" / "default" / "manifest.json"
    if not default_pack.is_file():
        raise SystemExit(f"缺少独立默认外观包：{default_pack}")

    agent_kb_dir = _build_agent_knowledge_base()

    build_root = ROOT / "build" / "package"
    workpath = build_root / "work"
    distpath = build_root / "dist"
    shutil.rmtree(build_root, ignore_errors=True)

    command = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--distpath",
        str(distpath),
        "--workpath",
        str(workpath),
        str(ROOT / "packaging" / "sc-remote.spec"),
    ]
    subprocess.run(command, cwd=ROOT, check=True)

    package_dir = distpath / "sc-remote"
    exe_name = "sc-remote.exe"
    if not (package_dir / exe_name).is_file():
        raise SystemExit(f"PyInstaller 未生成 {package_dir / exe_name}")

    extras = {
        ROOT / "packaging" / "start.bat": package_dir / "start.bat",
        ROOT / "packaging" / "check.bat": package_dir / "check.bat",
        ROOT / "packaging" / "PACKAGE_README.txt": package_dir / "README.txt",
        ROOT / ".env.example": package_dir / ".env.example",
        ROOT / "docs" / "USAGE.md": package_dir / "USAGE.md",
        ROOT / "proto" / "LICENSE": package_dir / "licenses" / "LICENSE",
        ROOT / "proto" / "NOTICE": package_dir / "licenses" / "NOTICE",
    }
    for source, target in extras.items():
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)

    shutil.copytree(agent_kb_dir, package_dir / "agent-knowledge-base")

    build_info = {
        "version": version,
        "commit": _git_commit(),
        "built_at": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "platform": sys.platform,
        "machine": platform.machine(),
        "python": platform.python_version(),
    }
    _write_json(package_dir / "build-info.json", build_info)

    tag = _platform_tag()
    artifact_base = f"sc-remote-{version}-{tag}"
    zip_path = ROOT / "dist" / f"{artifact_base}.zip"
    _make_zip(package_dir, zip_path, artifact_base)
    sha_path = _write_checksum(zip_path)

    kit_base = f"sc-remote-agent-kit-{version}-{tag}"
    kit_zip = ROOT / "dist" / f"{kit_base}.zip"
    _make_zip(agent_kb_dir, kit_zip, "agent-knowledge-base")
    kit_sha_path = _write_checksum(kit_zip)

    print(f"打包完成：{zip_path}")
    print(f"SHA256：{_sha256(zip_path)}")
    print(f"校验文件：{sha_path}")
    print(f"Agent 知识库独立包：{kit_zip}")
    print(f"SHA256：{_sha256(kit_zip)}")
    print(f"校验文件：{kit_sha_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
