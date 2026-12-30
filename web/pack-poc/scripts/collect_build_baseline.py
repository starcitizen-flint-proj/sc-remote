#!/usr/bin/env python3
"""收集 P0 基线所需的构建体积与工具版本（不包含本机绝对路径）。"""

from __future__ import annotations

import gzip
import json
import platform
import subprocess
import sys
from pathlib import Path
from typing import Any


def project_root() -> Path:
    return Path(__file__).resolve().parents[3]


def read_package_version(path: Path) -> str:
    try:
        data: Any = json.loads(path.read_text(encoding="utf-8"))
    except OSError, json.JSONDecodeError:
        return "unknown"
    if isinstance(data, dict):
        version: Any = data.get("version")
        if isinstance(version, str):
            return version
    return "unknown"


def collect_tree(root: Path, base: Path) -> list[dict[str, Any]]:
    if not root.is_dir():
        return []
    rows: list[dict[str, Any]] = []
    for path in sorted(item for item in root.rglob("*") if item.is_file()):
        raw = path.read_bytes()
        rows.append(
            {
                "path": str(path.relative_to(base)).replace("\\", "/"),
                "bytes": len(raw),
                "gzipBytes": len(gzip.compress(raw, mtime=0)),
            }
        )
    return rows


def command_output(args: list[str]) -> str:
    try:
        return subprocess.run(
            args, capture_output=True, text=True, check=True, timeout=15
        ).stdout.strip()
    except OSError, subprocess.SubprocessError:
        return "unknown"


def font_family(query: str) -> str:
    try:
        return subprocess.run(
            ["fc-match", "-f", "%{family}", query],
            capture_output=True,
            text=True,
            check=True,
            timeout=10,
        ).stdout.strip()
    except OSError, subprocess.SubprocessError:
        return "unknown"


def main() -> int:
    project = project_root()
    web = project / "web"
    poc = web / "pack-poc"
    reports = poc / "reports"
    reports.mkdir(parents=True, exist_ok=True)

    def tree_sum(rows: list[dict[str, Any]]) -> dict[str, int]:
        return {
            "files": len(rows),
            "bytes": sum(int(item["bytes"]) for item in rows),
            "gzipBytes": sum(int(item["gzipBytes"]) for item in rows),
        }

    panel_dist = collect_tree(web / "dist", web)
    poc_host_dist = collect_tree(poc / "dist-host", web)
    pack_dist = collect_tree(poc / "dist" / "packs" / "poc-pack", poc)
    report: dict[str, Any] = {
        "commit": command_output(["git", "-C", str(project), "rev-parse", "--short", "HEAD"]),
        "environment": {
            "node": command_output(["node", "--version"]),
            "npm": command_output(["npm", "--version"]),
            "python": platform.python_version(),
            "os": f"{platform.system()} {platform.release()}",
            "playwright": command_output(["npx", "--prefix", str(web), "playwright", "--version"]),
            "fonts": {
                "uiDefault": font_family("Microsoft YaHei"),
                "monoFallback": font_family("DejaVu Sans Mono"),
            },
        },
        "versions": {
            "vue": read_package_version(web / "node_modules" / "vue" / "package.json"),
            "vite": read_package_version(web / "node_modules" / "vite" / "package.json"),
            "playwright": read_package_version(
                web / "node_modules" / "@playwright" / "test" / "package.json"
            ),
        },
        "panelDist": {"files": panel_dist, "summary": tree_sum(panel_dist)},
        "pocHostDist": {"files": poc_host_dist, "summary": tree_sum(poc_host_dist)},
        "pocPackDist": {"files": pack_dist, "summary": tree_sum(pack_dist)},
    }
    (reports / "build-baseline.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
