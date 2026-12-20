from __future__ import annotations

import logging
from datetime import UTC, datetime
from pathlib import Path

import pytest
from sc_remote.access import AccessController, ListenerSettings
from sc_remote.config import ServerSettings
from sc_remote.runner import build_runtime
from sc_remote.sessions import SessionManager

T0 = datetime(2026, 12, 20, tzinfo=UTC)


def test_access_lan_listener_callbacks(caplog: pytest.LogCaptureFixture) -> None:
    sessions = SessionManager(now_fn=lambda: T0)
    logger = logging.getLogger("test.access.callback")
    access = AccessController(sessions, ListenerSettings(), logger=logger)
    events: list[bool] = []
    access.add_listener(events.append)

    assert access.enable_lan() is True
    assert access.enable_lan() is False
    assert access.disable_lan() is True
    assert events == [True, False]

    def broken(_: bool) -> None:
        raise RuntimeError("boom")

    access.add_listener(broken)
    caplog.set_level(logging.ERROR, logger=logger.name)
    assert access.enable_lan() is True
    assert events == [True, False, True]
    assert "监听范围切换回调执行失败" in caplog.text


def test_build_runtime_wires_settings_and_recorder(tmp_path: Path) -> None:
    settings = ServerSettings(
        panel_port=19001,
        admin_port=19002,
        lan_hosts=("192.168.8.10",),
        record_path=tmp_path / "record.jsonl",
        max_client_queue=4,
    )
    service, panel_app, admin_app = build_runtime(settings)
    try:
        assert service.recorder is not None
        assert service.options.max_client_queue == 4
        assert service.access.settings.lan_hosts == ("192.168.8.10",)
        assert panel_app.title == "sc-remote panel"
        assert admin_app.title == "sc-remote admin"
    finally:
        service.close()


def test_main_rejects_config_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    from sc_remote.__main__ import main

    monkeypatch.setenv("SC_REMOTE_GAME_ENDPOINT", "192.168.8.20:2942")
    monkeypatch.delenv("SC_REMOTE_GAME_PASSPHRASE", raising=False)
    assert main() == 2

    monkeypatch.setenv("SC_REMOTE_GAME_ENDPOINT", "127.0.0.1:2942")
    monkeypatch.setenv("SC_REMOTE_GAME_PASSPHRASE", "bad\npass")
    assert main() == 2
