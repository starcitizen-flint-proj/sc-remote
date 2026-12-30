"""资源根与可写数据根解析：同时支持源码运行与 PyInstaller 冻结包。"""

from __future__ import annotations

import sys
from pathlib import Path


def is_frozen() -> bool:
    """是否运行在 PyInstaller 等冻结包内。"""
    return bool(getattr(sys, "frozen", False))


def bundle_root() -> Path:
    """只读资源根：冻结包为 `sys._MEIPASS`（onedir 的 `_internal`），源码为仓库根。"""
    if is_frozen():
        meipass = getattr(sys, "_MEIPASS", None)
        if isinstance(meipass, str) and meipass:
            return Path(meipass)
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[3]


def app_root() -> Path:
    """配置与用户数据根：冻结包为 exe 所在目录，源码为仓库根。"""
    if is_frozen():
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[3]


def web_dist_dir() -> Path:
    return bundle_root() / "web" / "dist"


def contracts_v2_dir() -> Path:
    return bundle_root() / "contracts" / "v2"


def themes_v1_dir() -> Path:
    return bundle_root() / "themes" / "v1"


def ui_packs_v1_dir() -> Path:
    return bundle_root() / "contracts" / "ui-packs" / "v1"


def ui_pack_schema_path() -> Path:
    return ui_packs_v1_dir() / "pack.schema.json"


def default_user_ui_packs_dir() -> Path:
    return app_root() / "ui-packs"


def default_ui_pack_settings_dir() -> Path:
    return app_root() / "ui-pack-settings"


def default_user_theme_dir() -> Path:
    return app_root() / "themes" / "user"


def default_env_path() -> Path:
    """默认 `.env`：冻结包读取 exe 同目录，源码运行保持当前目录。"""
    if is_frozen():
        return app_root() / ".env"
    return Path(".env")
