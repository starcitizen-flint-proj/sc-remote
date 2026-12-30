from __future__ import annotations

import sys
from pathlib import Path

import pytest
from sc_remote import __version__
from sc_remote.config import load_settings
from sc_remote.paths import (
    app_root,
    bundle_root,
    contracts_v2_dir,
    default_env_path,
    default_user_theme_dir,
    is_frozen,
    themes_v1_dir,
    web_dist_dir,
)
from sc_remote.version import VERSION


def test_source_layout_paths() -> None:
    root = Path(__file__).resolve().parent.parent
    assert is_frozen() is False
    assert bundle_root() == root
    assert app_root() == root
    assert web_dist_dir() == root / "web" / "dist"
    assert contracts_v2_dir() == root / "contracts" / "v2"
    assert themes_v1_dir() == root / "themes" / "v1"
    assert default_user_theme_dir() == root / "themes" / "user"
    assert default_env_path() == Path(".env")


def test_frozen_layout_paths(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    exe_dir = tmp_path / "app"
    exe_dir.mkdir()
    exe = exe_dir / "sc-remote.exe"
    exe.write_bytes(b"")
    internal = exe_dir / "_internal"
    internal.mkdir()
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(sys, "_MEIPASS", str(internal), raising=False)
    monkeypatch.setattr(sys, "executable", str(exe))

    assert is_frozen() is True
    assert bundle_root() == internal
    assert app_root() == exe_dir
    assert web_dist_dir() == internal / "web" / "dist"
    assert contracts_v2_dir() == internal / "contracts" / "v2"
    assert themes_v1_dir() == internal / "themes" / "v1"
    assert default_user_theme_dir() == exe_dir / "themes" / "user"
    assert default_env_path() == exe_dir / ".env"


def test_frozen_bundle_root_without_meipass(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    exe = tmp_path / "sc-remote.exe"
    exe.write_bytes(b"")
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.delattr(sys, "_MEIPASS", raising=False)
    monkeypatch.setattr(sys, "executable", str(exe))
    assert bundle_root() == tmp_path


def test_load_settings_reads_default_env_path(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "SC_REMOTE_PANEL_PORT=9000\nSC_REMOTE_RECORD_PATH=logs/rec.jsonl\n", "utf-8"
    )
    monkeypatch.setattr("sc_remote.config.default_env_path", lambda: env_file)
    monkeypatch.chdir(tmp_path)
    settings = load_settings(environ={})
    assert settings.panel_port == 9000
    assert settings.record_path == tmp_path / "logs" / "rec.jsonl"


def test_version_entrypoint(capsys: pytest.CaptureFixture[str]) -> None:
    from sc_remote.__main__ import main

    assert __version__ == VERSION
    assert main(["--version"]) == 0
    assert capsys.readouterr().out.strip() == VERSION
