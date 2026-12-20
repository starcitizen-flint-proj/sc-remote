"""从 proto/ 生成 gRPC Python 代码到 server/src/sc_remote/generated/。

用法：
    uv run python tools/gen_proto.py
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from grpc_tools import protoc

ROOT = Path(__file__).resolve().parents[1]
PROTO_ROOT = ROOT / "proto"
OUT_ROOT = ROOT / "server" / "src" / "sc_remote" / "generated"
PROTO_FILES = [
    "sc/game/telemetry/v1/api.proto",
    "sc/game/telemetry/v1/types.proto",
]
PACKAGE_PREFIX = "sc_remote.generated"


def _ensure_packages() -> None:
    targets = [
        OUT_ROOT,
        OUT_ROOT / "sc",
        OUT_ROOT / "sc" / "game",
        OUT_ROOT / "sc" / "game" / "telemetry",
        OUT_ROOT / "sc" / "game" / "telemetry" / "v1",
    ]
    for target in targets:
        target.mkdir(parents=True, exist_ok=True)
        init = target / "__init__.py"
        if not init.exists():
            init.write_text("", encoding="utf-8")


def _rewrite_imports() -> None:
    pattern = re.compile(r"from\s+sc\.game\.telemetry\.v1\s+import\s+(\w+)(?:\s+as\s+(\w+))?")

    def repl(match: re.Match[str]) -> str:
        module = match.group(1)
        alias = match.group(2)
        text = f"from {PACKAGE_PREFIX}.sc.game.telemetry.v1 import {module}"
        if alias:
            text += f" as {alias}"
        return text

    for path in (OUT_ROOT / "sc" / "game" / "telemetry" / "v1").glob("*_pb2*"):
        if path.suffix not in {".py", ".pyi"}:
            continue
        content = path.read_text(encoding="utf-8")
        updated = pattern.sub(repl, content)
        if updated != content:
            path.write_text(updated, encoding="utf-8")


def main() -> int:
    _ensure_packages()
    args = [
        "grpc_tools.protoc",
        f"-I{PROTO_ROOT}",
        f"--python_out={OUT_ROOT}",
        f"--grpc_python_out={OUT_ROOT}",
        f"--pyi_out={OUT_ROOT}",
        *[str(PROTO_ROOT / rel) for rel in PROTO_FILES],
    ]
    code = int(protoc.main(args))
    if code != 0:
        return code
    _rewrite_imports()
    print(f"generated into {OUT_ROOT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
