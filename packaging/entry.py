"""PyInstaller 打包入口。"""

from __future__ import annotations

from sc_remote.__main__ import main

if __name__ == "__main__":
    raise SystemExit(main())
