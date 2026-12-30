#!/usr/bin/env python3
"""P0 复查：启动组件键、默认预设与直接引用清单。"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parents[1]
WEB = HERE.parent
PROJECT = WEB.parent

IMPORT_RE = re.compile(r'from\s+"([^"]+)"')


def parse_registry() -> list[str]:
    source = (WEB / "src/components/registry.ts").read_text(encoding="utf-8")
    block = source.split("const manifestList", 1)[1].split("];", 1)[0]
    keys: list[str] = []
    for match in re.finditer(r'id:\s*"([^"]+)",\s*version:\s*(\d+)', block):
        keys.append(f"{match.group(1)}@{match.group(2)}")
    return keys


def parse_default_presets() -> dict[str, Any]:
    path = PROJECT / "contracts/presets/v1/defaults.json"
    data: Any = json.loads(path.read_text(encoding="utf-8"))
    presets = data["presets"]
    entries: list[dict[str, Any]] = []
    used: set[str] = set()
    for item in presets:
        preset = item["preset"]
        components = sorted({component["component"] for component in preset.get("components", [])})
        used.update(components)
        entries.append(
            {
                "id": item["id"],
                "name": preset.get("name"),
                "context_id": preset.get("context_id"),
                "components": components,
            }
        )
    return {"entries": entries, "usedComponents": sorted(used)}


def direct_references() -> list[dict[str, Any]]:
    references: list[dict[str, Any]] = []
    roots = [WEB / "src", WEB / "tests", WEB / "e2e"]
    pattern = re.compile(r'(?:from|import)\s*\(?\s*["\']([^"\']+)["\']')
    for root in roots:
        if not root.is_dir():
            continue
        for path in sorted(root.rglob("*")):
            if path.suffix not in {".ts", ".vue"}:
                continue
            rel = str(path.relative_to(WEB)).replace("\\", "/")
            if rel.startswith("src/poc/"):
                continue
            for line_no, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
                if "ui" not in line:
                    continue
                match = pattern.search(line)
                if match is None:
                    continue
                target = match.group(1)
                if (
                    target in {"./ui", "../ui", "../../ui"}
                    or "/ui/" in target
                    or target.endswith("/ui")
                    or target.endswith("/ui.ts")
                    or "ui/" in target
                ):
                    references.append({"file": rel, "line": line_no, "import": target})
    return references


def main() -> int:
    keys = parse_registry()
    presets = parse_default_presets()
    references = direct_references()
    report = {
        "componentKeys": keys,
        "componentKeyCount": len(keys),
        "defaultPresets": presets["entries"],
        "defaultPresetComponentUnion": presets["usedComponents"],
        "directUiReferences": references,
    }
    reports_dir = HERE / "reports"
    reports_dir.mkdir(exist_ok=True)
    (reports_dir / "recon.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
