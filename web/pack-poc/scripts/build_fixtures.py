#!/usr/bin/env python3
"""生成 P0 原型夹具快照。"""

from __future__ import annotations

import sys

from poc_fixture import build_fixtures, pack_root


def main() -> int:
    try:
        report = build_fixtures(pack_root().parent)
    except (OSError, ValueError) as exc:
        print(f"[build_fixtures] {exc}", file=sys.stderr)
        return 1
    print(f"[build_fixtures] 已生成：{pack_root() / '.generated'}")
    for name, entry in report["generated"]["scenarios"].items():
        print(
            f"  scenario {name}: {entry['revision']} settings={entry['settings']} warnings={entry['warnings']}"
        )
    for name, entry in report["generated"]["faults"].items():
        print(f"  fault {name}: {entry['revision']} issues={entry['issues']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
