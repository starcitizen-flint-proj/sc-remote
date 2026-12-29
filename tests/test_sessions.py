from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest
from sc_remote.contracts import validate_message
from sc_remote.sessions import SessionManager

T0 = datetime(2026, 12, 20, 0, 0, 0, tzinfo=UTC)


def test_pairing_window_and_approval_flow() -> None:
    now = [T0]
    manager = SessionManager(now_fn=lambda: now[0])
    request, error = manager.submit_pair_request(request_id="req-pair-0001", device_label="tablet")
    assert request is None and error == "pairing_closed"

    window_end = manager.open_pairing_window()
    assert window_end == T0 + timedelta(minutes=2)
    pairing, error = manager.submit_pair_request(request_id="req-pair-0001", device_label="tablet")
    assert error is None and pairing is not None
    message = manager.pending_message(pairing)
    validate_message(message)
    assert message["pairing_id"] == pairing.pairing_id
    assert len(message["verification_code"]) == 6

    poll = manager.poll_pairing(pairing.pending_token)
    assert poll is not None and poll.pending is True and poll.message is None
    assert manager.list_pending_pairings()[0]["pairing_id"] == pairing.pairing_id

    with pytest.raises(ValueError):
        manager.approve_pairing(pairing.pairing_id, "admin")  # type: ignore[arg-type]

    session = manager.approve_pairing(pairing.pairing_id, "viewer")
    assert session is not None
    assert manager.list_pending_pairings() == []
    poll = manager.poll_pairing(pairing.pending_token)
    assert poll is not None and poll.pending is False and poll.message is not None
    validate_message(poll.message)
    assert poll.message["status"] == "approved"
    assert poll.message["permission"] == "viewer"
    assert poll.session_token == session.token
    info = poll.message["session"]
    assert info["state"] == "active"
    assert info["expires_at"] > info["issued_at"]

    authenticated = manager.authenticate(session.token)
    assert authenticated is not None and authenticated.session_id == session.session_id
    assert manager.authenticate("wrong-token") is None
    state_message = manager.session_state_message(session)
    validate_message(state_message)


def test_pairing_reject_expire_cancel_and_window_reset() -> None:
    now = [T0]
    manager = SessionManager(now_fn=lambda: now[0])
    manager.open_pairing_window()
    rejected, _ = manager.submit_pair_request(request_id="req-pair-0002", device_label=None)
    assert rejected is not None
    assert manager.reject_pairing(rejected.pairing_id) is True
    assert manager.reject_pairing(rejected.pairing_id) is False
    poll = manager.poll_pairing(rejected.pending_token)
    assert poll is not None and poll.message is not None
    validate_message(poll.message)
    assert poll.message["status"] == "rejected"

    expiring, _ = manager.submit_pair_request(request_id="req-pair-0003", device_label=None)
    assert expiring is not None
    now[0] = T0 + timedelta(seconds=121)
    assert manager.submit_pair_request(request_id="req-pair-0004", device_label=None) == (
        None,
        "pairing_closed",
    )
    poll = manager.poll_pairing(expiring.pending_token)
    assert poll is not None and poll.message is not None
    validate_message(poll.message)
    assert poll.message["status"] == "expired"

    manager.open_pairing_window()
    pending, _ = manager.submit_pair_request(request_id="req-pair-0005", device_label=None)
    assert pending is not None
    manager.open_pairing_window()
    poll = manager.poll_pairing(pending.pending_token)
    assert poll is not None and poll.message is not None
    assert poll.message["status"] == "cancelled"

    another, _ = manager.submit_pair_request(request_id="req-pair-0006", device_label=None)
    assert another is not None
    manager.close_pairing_window()
    assert manager.list_pending_pairings() == []


def test_session_revoke_expire_and_listener_notifications() -> None:
    now = [T0]
    manager = SessionManager(
        now_fn=lambda: now[0],
        session_ttl=timedelta(minutes=10),
        pairing_window=timedelta(minutes=2),
    )
    inactive: list[str] = []
    manager.add_inactive_listener(inactive.append)

    manager.open_pairing_window()
    first, _ = manager.submit_pair_request(request_id="req-pair-0010", device_label=None)
    second, _ = manager.submit_pair_request(request_id="req-pair-0011", device_label=None)
    assert first is not None and second is not None
    s1 = manager.approve_pairing(first.pairing_id, "viewer")
    s2 = manager.approve_pairing(second.pairing_id, "controller")
    assert s1 is not None and s2 is not None
    assert len(manager.list_sessions()) == 2

    assert manager.revoke_session(s1.session_id) is True
    assert manager.revoke_session(s1.session_id) is False
    assert inactive == [s1.session_id]
    revoked = manager.get_session(s1.session_id)
    assert revoked is not None
    assert revoked.state == "revoked" and revoked.reason == "host_revoked"
    assert manager.authenticate(s1.token) is None
    revoked_message = manager.session_state_message(revoked)
    validate_message(revoked_message)

    now[0] = T0 + timedelta(minutes=11)
    manager.expire_due()
    expired = manager.get_session(s2.session_id)
    assert expired is not None
    assert expired.state == "expired" and expired.reason == "expired"
    assert inactive.count(s2.session_id) == 1
    assert manager.authenticate(s2.token) is None
    assert manager.list_sessions() == []
    expired_message = manager.session_state_message(expired)
    validate_message(expired_message)

    manager.open_pairing_window()
    third, _ = manager.submit_pair_request(request_id="req-pair-0012", device_label=None)
    assert third is not None
    s3 = manager.approve_pairing(third.pairing_id, "viewer")
    assert s3 is not None
    assert manager.revoke_all(reason="lan_disabled") == 1
    s3_record = manager.get_session(s3.session_id)
    assert s3_record is not None and s3_record.reason == "lan_disabled"
    validate_message(manager.session_state_message(s3_record))


def test_session_ttl_override_device_label_and_poll_max_age() -> None:
    now = [T0]
    manager = SessionManager(now_fn=lambda: now[0], session_ttl=timedelta(hours=8))
    manager.open_pairing_window()
    pairing, _ = manager.submit_pair_request(request_id="req-pair-0100", device_label="tablet")
    assert pairing is not None
    session = manager.approve_pairing(pairing.pairing_id, "viewer", ttl_seconds=3600)
    assert session is not None
    assert session.device_label == "tablet"
    assert session.expires_at == T0 + timedelta(hours=1)
    listed = manager.list_sessions()
    assert listed[0]["device_label"] == "tablet"
    assert listed[0]["expires_at"] == "2026-12-20T01:00:00.000Z"
    # 合同会话摘要不携带设备标签（additionalProperties: false）
    info = manager.session_info(session)
    assert "device_label" not in info

    poll = manager.poll_pairing(pairing.pending_token)
    assert poll is not None and poll.session_max_age_seconds == 3600
    now[0] = T0 + timedelta(minutes=10)
    poll_later = manager.poll_pairing(pairing.pending_token)
    assert poll_later is not None and poll_later.session_max_age_seconds == 3000

    manager.open_pairing_window()
    default_pairing, _ = manager.submit_pair_request(request_id="req-pair-0101", device_label=None)
    assert default_pairing is not None
    default_session = manager.approve_pairing(default_pairing.pairing_id, "controller")
    assert default_session is not None
    assert default_session.expires_at == now[0] + timedelta(hours=8)
    assert default_session.device_label is None

    manager.open_pairing_window()
    bad_pairing, _ = manager.submit_pair_request(request_id="req-pair-0102", device_label="phone")
    assert bad_pairing is not None
    for bad_ttl in (0, 30, 90_000, True, "60", 3600.5):
        with pytest.raises(ValueError):
            manager.approve_pairing(
                bad_pairing.pairing_id,
                "viewer",
                ttl_seconds=bad_ttl,  # type: ignore[arg-type]
            )
