from __future__ import annotations

import logging
from datetime import UTC, datetime

import pytest
from sc_remote.access import LAN_WARNING, AccessController, ListenerSettings
from sc_remote.sessions import SessionManager

T0 = datetime(2026, 12, 20, tzinfo=UTC)


def _make_access(
    caplog: pytest.LogCaptureFixture, sessions: SessionManager, name: str
) -> tuple[AccessController, logging.Logger]:
    logger = logging.getLogger(name)
    logger.setLevel(logging.INFO)
    logger.propagate = True
    access = AccessController(
        sessions,
        ListenerSettings(
            panel_port=8765,
            admin_port=8766,
            lan_hosts=("192.168.8.10",),
        ),
        logger=logger,
    )
    caplog.set_level(logging.INFO, logger=name)
    return access, logger


def test_startup_and_enable_prompt_once(caplog: pytest.LogCaptureFixture) -> None:
    sessions = SessionManager(now_fn=lambda: T0)
    access, logger = _make_access(caplog, sessions, "test.access.prompt")

    access.announce_startup()
    records = [record for record in caplog.records if record.name == logger.name]
    assert len(records) == 2
    assert "仅本机回环" in records[0].getMessage()
    assert records[1].getMessage() == LAN_WARNING

    caplog.clear()
    assert access.enable_lan() is True
    records = [record for record in caplog.records if record.name == logger.name]
    assert len(records) == 2
    assert "192.168.8.10:8765" in records[0].getMessage()
    assert records[1].getMessage() == LAN_WARNING

    caplog.clear()
    assert access.enable_lan() is False
    assert [record for record in caplog.records if record.name == logger.name] == []
    assert access.lan_enabled is True


def test_disable_lan_cancels_pairings_and_revokes_sessions(
    caplog: pytest.LogCaptureFixture,
) -> None:
    sessions = SessionManager(now_fn=lambda: T0)
    access, logger = _make_access(caplog, sessions, "test.access.disable")
    access.enable_lan()

    sessions.open_pairing_window()
    approved, _ = sessions.submit_pair_request(request_id="req-pair-0020", device_label=None)
    pending, _ = sessions.submit_pair_request(request_id="req-pair-0021", device_label=None)
    assert approved is not None and pending is not None
    session = sessions.approve_pairing(approved.pairing_id, "viewer")
    assert session is not None

    caplog.clear()
    assert access.disable_lan() is True
    assert access.disable_lan() is False
    records = [record for record in caplog.records if record.name == logger.name]
    assert len(records) == 1
    assert "仅本机回环" in records[0].getMessage()

    assert sessions.authenticate(session.token) is None
    revoked = sessions.get_session(session.session_id)
    assert revoked is not None and revoked.state == "revoked"
    assert revoked.reason == "lan_disabled"
    poll = sessions.poll_pairing(pending.pending_token)
    assert poll is not None and poll.message is not None
    assert poll.message["status"] == "cancelled"
