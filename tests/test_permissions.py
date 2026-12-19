from __future__ import annotations

from datetime import UTC, datetime, timedelta

from sc_remote.permissions import (
    SessionPrincipal,
    authorize_action,
    can_receive_state,
    map_trigger_status,
)

NOW = datetime(2026, 12, 20, tzinfo=UTC)
LATER = NOW + timedelta(hours=1)


def _session(permission: str = "viewer", state: str = "active") -> SessionPrincipal:
    return SessionPrincipal(permission=permission, state=state, expires_at=LATER)  # type: ignore[arg-type]


def test_viewer_can_receive_but_cannot_trigger_actions() -> None:
    session = _session("viewer", "active")
    assert can_receive_state(session, NOW) is True
    decision = authorize_action(session, NOW)
    assert decision.allowed is False
    assert decision.error_code == "action_not_allowed"


def test_controller_can_trigger_only_while_active_and_unexpired() -> None:
    controller = _session("controller", "active")
    assert authorize_action(controller, NOW).allowed is True

    expired_by_clock = authorize_action(controller, LATER)
    assert expired_by_clock.allowed is False
    assert expired_by_clock.error_code == "session_expired"

    revoked = SessionPrincipal(
        permission="controller",
        state="revoked",
        expires_at=LATER,
    )
    decision = authorize_action(revoked, NOW)
    assert decision.allowed is False
    assert decision.error_code == "session_revoked"
    assert can_receive_state(revoked, NOW) is False

    marked_expired = _session("controller", "expired")
    assert authorize_action(marked_expired, NOW).error_code == "session_expired"
    assert can_receive_state(marked_expired, NOW) is False


def test_trigger_status_mapping() -> None:
    assert map_trigger_status(1) == "ok"
    assert map_trigger_status(2) == "unknown_action"
    assert map_trigger_status(3) == "map_inactive"
    assert map_trigger_status(4) == "rate_limited"
    assert map_trigger_status(5) == "failed"
    assert map_trigger_status(6) == "hold_not_allowed"
    assert map_trigger_status(7) == "filtered"
    assert map_trigger_status(0) == "failed"
    assert map_trigger_status(999) == "failed"
    assert map_trigger_status(True) == "failed"
