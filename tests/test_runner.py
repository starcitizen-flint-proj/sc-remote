from __future__ import annotations

import logging
from datetime import UTC, datetime
from pathlib import Path

import pytest
from sc_remote.access import AccessController, ListenerSettings
from sc_remote.config import Passphrase, ServerSettings
from sc_remote.runner import build_runtime, preflight_report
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


def test_preflight_report_checks_config_ports_and_hides_passphrase() -> None:
    import socket

    probe = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    probe.bind(("127.0.0.1", 0))
    panel_port = int(probe.getsockname()[1])
    probe.close()
    probe = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    probe.bind(("127.0.0.1", 0))
    admin_port = int(probe.getsockname()[1])
    probe.close()

    settings = ServerSettings(
        panel_port=panel_port,
        admin_port=admin_port,
        game_passphrase=Passphrase("very-secret-value"),
        lan_hosts=("192.168.8.10",),
    )
    ok, lines = preflight_report(settings)
    assert ok is True
    text = "\n".join(lines)
    assert "very-secret-value" not in text
    assert "游戏口令：已配置（内容已隐藏）" in text
    assert "仅回环" in text
    assert "端口" in text and "可用" in text
    assert "192.168.8.10" in text
    assert "主题色卡：" in text

    missing_passphrase = ServerSettings(panel_port=panel_port, admin_port=admin_port)
    ok_missing, lines_missing = preflight_report(missing_passphrase)
    assert ok_missing is True
    assert any("未配置" in line for line in lines_missing)

    bad_endpoint = ServerSettings(
        game_endpoint="192.168.8.20:2942",
        panel_port=panel_port,
        admin_port=admin_port,
    )
    ok_bad, lines_bad = preflight_report(bad_endpoint)
    assert ok_bad is False
    assert any("游戏端点：无效" in line for line in lines_bad)

    occupied = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    occupied.bind(("127.0.0.1", 0))
    occupied.listen(1)
    try:
        busy_port = int(occupied.getsockname()[1])
        busy = ServerSettings(panel_port=busy_port, admin_port=admin_port)
        ok_busy, lines_busy = preflight_report(busy)
        assert ok_busy is False
        assert any("已被占用" in line for line in lines_busy)
    finally:
        occupied.close()


def test_main_rejects_config_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    from sc_remote.__main__ import main

    monkeypatch.setenv("SC_REMOTE_GAME_ENDPOINT", "192.168.8.20:2942")
    monkeypatch.delenv("SC_REMOTE_GAME_PASSPHRASE", raising=False)
    assert main() == 2

    monkeypatch.setenv("SC_REMOTE_GAME_ENDPOINT", "127.0.0.1:2942")
    monkeypatch.setenv("SC_REMOTE_GAME_PASSPHRASE", "bad\npass")
    assert main() == 2
