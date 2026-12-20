from __future__ import annotations

import asyncio
import json
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sc_remote.actions import (
    ActionGuard,
    ActionRequest,
    ActionTransportError,
    ActionTransportResponse,
    TriggerableActionSpec,
    audit_client_ref,
)
from sc_remote.contracts import validate_message
from sc_remote.sessions import Permission, SessionManager, SessionRecord

T0 = datetime(2026, 12, 20, 0, 0, 0, tzinfo=UTC)


class FakeTransport:
    def __init__(
        self,
        *,
        connection_id: str | None = "conn-live-1",
        specs: dict[str, TriggerableActionSpec] | None = None,
        response: ActionTransportResponse | None = None,
        error: ActionTransportError | None = None,
    ) -> None:
        self.connection_id = connection_id
        self._specs = specs or {
            "v_lights": TriggerableActionSpec("v_lights", "lights", False),
            "v_charge": TriggerableActionSpec("v_charge", "charge", True),
        }
        self.response = response or ActionTransportResponse(status=1, message="")
        self.error = error
        self.calls: list[tuple[str, int | None]] = []

    @property
    def action_specs(self) -> dict[str, TriggerableActionSpec]:
        return self._specs

    async def trigger_game_action(
        self, action_name: str, hold_ms: int | None
    ) -> ActionTransportResponse:
        self.calls.append((action_name, hold_ms))
        if self.error is not None:
            raise self.error
        return self.response


def _session(
    manager: SessionManager,
    permission: Permission,
    *,
    request_id: str,
    now: datetime = T0,
) -> SessionRecord:
    manager.open_pairing_window(now)
    pairing, _ = manager.submit_pair_request(
        request_id=request_id,
        device_label=None,
        now=now,
    )
    assert pairing is not None
    session = manager.approve_pairing(pairing.pairing_id, permission, now=now)
    assert session is not None
    return session


def _execute(guard: ActionGuard, request: ActionRequest) -> dict[str, Any]:
    result = asyncio.run(guard.execute(request))
    validate_message(result)
    return result


def test_viewer_non_live_and_inactive_sessions_never_call_game() -> None:
    now = [T0]
    manager = SessionManager(now_fn=lambda: now[0])
    viewer = _session(manager, "viewer", request_id="req-pair-1001")
    controller = _session(manager, "controller", request_id="req-pair-1002")
    transport = FakeTransport()
    guard = ActionGuard(manager, now_fn=lambda: now[0], transport=transport)

    viewer_result = _execute(guard, ActionRequest(viewer.session_id, "req-act-1001", "v_lights"))
    assert viewer_result["outcome"] == "rejected"
    assert viewer_result["error"]["code"] == "action_not_allowed"
    assert transport.calls == []

    offline_guard = ActionGuard(manager, now_fn=lambda: now[0])
    offline_result = _execute(
        offline_guard, ActionRequest(controller.session_id, "req-act-1002", "v_lights")
    )
    assert offline_result["outcome"] == "rejected"
    assert offline_result["error"]["code"] == "source_unavailable"

    replay_guard = ActionGuard(
        manager, now_fn=lambda: now[0], transport=transport, live_enabled=False
    )
    replay_result = _execute(
        replay_guard, ActionRequest(controller.session_id, "req-act-1003", "v_lights")
    )
    assert replay_result["outcome"] == "rejected"
    assert replay_result["error"]["code"] == "source_unavailable"
    assert transport.calls == []

    assert manager.revoke_session(controller.session_id, now=T0) is True
    revoked_result = _execute(
        guard, ActionRequest(controller.session_id, "req-act-1004", "v_lights")
    )
    assert revoked_result["outcome"] == "rejected"
    assert revoked_result["error"]["code"] == "session_revoked"

    now[0] = T0 + timedelta(hours=9)
    expired_guard = ActionGuard(manager, now_fn=lambda: now[0], transport=transport)
    expired_session = _session(manager, "controller", request_id="req-pair-1003", now=now[0])
    now[0] = now[0] + timedelta(hours=9)
    expired_result = _execute(
        expired_guard,
        ActionRequest(expired_session.session_id, "req-act-1005", "v_lights"),
    )
    assert expired_result["outcome"] == "rejected"
    assert expired_result["error"]["code"] == "session_expired"
    assert transport.calls == []

    unknown_result = _execute(guard, ActionRequest("sess-missing", "req-act-1006", "v_lights"))
    assert unknown_result["outcome"] == "rejected"
    assert unknown_result["error"]["code"] == "unauthenticated"


def test_whitelist_holdable_and_hold_ms_validation() -> None:
    now = [T0]
    manager = SessionManager(now_fn=lambda: now[0])
    session = _session(manager, "controller", request_id="req-pair-1101")
    transport = FakeTransport()
    guard = ActionGuard(manager, now_fn=lambda: now[0], transport=transport)

    unknown = _execute(guard, ActionRequest(session.session_id, "req-act-1101", "v_unknown"))
    assert unknown["outcome"] == "unknown_action"
    assert unknown["error"]["code"] == "action_unknown"
    assert transport.calls == []

    hold_not_allowed = _execute(
        guard, ActionRequest(session.session_id, "req-act-1102", "v_lights", 500)
    )
    assert hold_not_allowed["outcome"] == "hold_not_allowed"
    assert hold_not_allowed["error"]["code"] == "action_hold_not_allowed"
    assert transport.calls == []

    for invalid_hold, request_id in ((0, "req-act-1103"), (10001, "req-act-1104")):
        invalid = _execute(
            guard,
            ActionRequest(session.session_id, request_id, "v_charge", invalid_hold),
        )
        assert invalid["outcome"] == "rejected"
        assert invalid["error"]["code"] == "invalid_request"
    assert transport.calls == []

    ok = _execute(guard, ActionRequest(session.session_id, "req-act-1105", "v_lights"))
    assert ok["outcome"] == "ok"
    assert "error" not in ok
    assert transport.calls == [("v_lights", None)]

    now[0] = now[0] + timedelta(milliseconds=300)
    held = _execute(guard, ActionRequest(session.session_id, "req-act-1106", "v_charge", 800))
    assert held["outcome"] == "ok"
    assert transport.calls[-1] == ("v_charge", 800)


@pytest.mark.parametrize(
    ("status", "outcome", "error_code"),
    [
        (1, "ok", None),
        (2, "unknown_action", "action_unknown"),
        (3, "map_inactive", "action_map_inactive"),
        (4, "rate_limited", "rate_limited"),
        (5, "failed", "action_failed"),
        (6, "hold_not_allowed", "action_hold_not_allowed"),
        (7, "filtered", "action_filtered"),
        (0, "failed", "action_failed"),
    ],
)
def test_game_status_codes_map_to_contract_outcomes(
    status: int, outcome: str, error_code: str | None
) -> None:
    now = [T0]
    manager = SessionManager(now_fn=lambda: now[0])
    session = _session(manager, "controller", request_id="req-pair-1201")
    transport = FakeTransport(response=ActionTransportResponse(status=status, message="msg"))
    guard = ActionGuard(manager, now_fn=lambda: now[0], transport=transport)

    result = _execute(guard, ActionRequest(session.session_id, "req-act-1201", "v_lights"))
    assert result["outcome"] == outcome
    if error_code is None:
        assert "error" not in result
    else:
        assert result["error"]["code"] == error_code


def test_shared_rate_limit_and_pending_hold_across_clients() -> None:
    now = [T0]
    manager = SessionManager(now_fn=lambda: now[0])
    first = _session(manager, "controller", request_id="req-pair-1301")
    second = _session(manager, "controller", request_id="req-pair-1302")
    transport = FakeTransport()
    guard = ActionGuard(manager, now_fn=lambda: now[0], transport=transport)

    assert (
        _execute(guard, ActionRequest(first.session_id, "req-act-1301", "v_lights"))["outcome"]
        == "ok"
    )
    now[0] = now[0] + timedelta(milliseconds=100)
    limited = _execute(guard, ActionRequest(second.session_id, "req-act-1302", "v_lights"))
    assert limited["outcome"] == "rate_limited"
    assert limited["error"]["code"] == "rate_limited"
    assert len(transport.calls) == 1

    now[0] = now[0] + timedelta(milliseconds=150)
    assert (
        _execute(guard, ActionRequest(second.session_id, "req-act-1303", "v_lights"))["outcome"]
        == "ok"
    )
    assert len(transport.calls) == 2

    now[0] = now[0] + timedelta(milliseconds=300)
    held = _execute(guard, ActionRequest(first.session_id, "req-act-1304", "v_charge", 800))
    assert held["outcome"] == "ok"
    now[0] = now[0] + timedelta(milliseconds=500)
    pending = _execute(guard, ActionRequest(second.session_id, "req-act-1305", "v_charge", 800))
    assert pending["outcome"] == "rate_limited"
    assert len(transport.calls) == 3
    now[0] = now[0] + timedelta(milliseconds=400)
    assert (
        _execute(guard, ActionRequest(second.session_id, "req-act-1306", "v_charge", 800))[
            "outcome"
        ]
        == "ok"
    )
    assert len(transport.calls) == 4


def test_dedupe_and_result_unknown_never_auto_retry() -> None:
    now = [T0]
    manager = SessionManager(now_fn=lambda: now[0])
    session = _session(manager, "controller", request_id="req-pair-1401")
    transport = FakeTransport(error=ActionTransportError("deadline_exceeded"))
    guard = ActionGuard(manager, now_fn=lambda: now[0], transport=transport)

    request = ActionRequest(session.session_id, "req-act-1401", "v_lights")
    first = _execute(guard, request)
    assert first["outcome"] == "result_unknown"
    assert first["error"]["code"] == "action_result_unknown"
    assert len(transport.calls) == 1

    now[0] = now[0] + timedelta(seconds=5)
    duplicate = _execute(guard, request)
    assert duplicate == first
    assert len(transport.calls) == 1

    transport.error = None
    ok_request = ActionRequest(session.session_id, "req-act-1402", "v_lights")
    now[0] = now[0] + timedelta(seconds=1)
    ok = _execute(guard, ok_request)
    assert ok["outcome"] == "ok"
    assert len(transport.calls) == 2
    again = _execute(guard, ok_request)
    assert again == ok
    assert len(transport.calls) == 2


def test_connection_change_resets_rate_limit_state() -> None:
    now = [T0]
    manager = SessionManager(now_fn=lambda: now[0])
    session = _session(manager, "controller", request_id="req-pair-1501")
    transport = FakeTransport()
    guard = ActionGuard(manager, now_fn=lambda: now[0], transport=transport)

    assert (
        _execute(guard, ActionRequest(session.session_id, "req-act-1501", "v_lights"))["outcome"]
        == "ok"
    )
    now[0] = now[0] + timedelta(milliseconds=50)
    transport.connection_id = "conn-live-2"
    assert (
        _execute(guard, ActionRequest(session.session_id, "req-act-1502", "v_lights"))["outcome"]
        == "ok"
    )
    assert len(transport.calls) == 2

    transport.connection_id = None
    unavailable = _execute(guard, ActionRequest(session.session_id, "req-act-1503", "v_lights"))
    assert unavailable["outcome"] == "rejected"
    assert unavailable["error"]["code"] == "source_unavailable"


def test_permission_downgrade_is_enforced_and_notifies_listener() -> None:
    now = [T0]
    manager = SessionManager(now_fn=lambda: now[0])
    session = _session(manager, "controller", request_id="req-pair-1601")
    transport = FakeTransport()
    guard = ActionGuard(manager, now_fn=lambda: now[0], transport=transport)
    changes: list[str] = []
    manager.add_state_listener(lambda record: changes.append(record.permission))

    assert manager.set_permission(session.session_id, "viewer", now=now[0]) is not None
    assert changes == ["viewer"]
    denied = _execute(guard, ActionRequest(session.session_id, "req-act-1601", "v_lights"))
    assert denied["outcome"] == "rejected"
    assert denied["error"]["code"] == "action_not_allowed"
    assert transport.calls == []

    assert manager.set_permission(session.session_id, "controller", now=now[0]) is not None
    assert changes == ["viewer", "controller"]
    assert (
        _execute(guard, ActionRequest(session.session_id, "req-act-1602", "v_lights"))["outcome"]
        == "ok"
    )
    assert len(transport.calls) == 1
    assert manager.set_permission("sess-missing", "viewer") is None
    with pytest.raises(ValueError):
        manager.set_permission(session.session_id, "admin")  # type: ignore[arg-type]


def test_current_action_specs_only_exposed_when_live_and_connected() -> None:
    manager = SessionManager(now_fn=lambda: T0)
    guard = ActionGuard(manager, now_fn=lambda: T0)
    assert guard.live_connection_id is None
    assert guard.current_action_specs() == {}

    transport = FakeTransport()
    guard.set_transport(transport)
    assert guard.live_connection_id == "conn-live-1"
    specs = guard.current_action_specs()
    assert set(specs) == {"v_lights", "v_charge"}
    assert specs["v_charge"].holdable is True

    transport.connection_id = None
    assert guard.live_connection_id is None
    assert guard.current_action_specs() == {}

    transport.connection_id = "conn-live-3"
    guard.set_transport(transport, live_enabled=False)
    assert guard.live_connection_id is None
    assert guard.current_action_specs() == {}


def test_audit_is_traceable_and_contains_no_auth_data() -> None:
    now = [T0]
    manager = SessionManager(now_fn=lambda: now[0])
    viewer = _session(manager, "viewer", request_id="req-pair-1701")
    controller = _session(manager, "controller", request_id="req-pair-1702")
    transport = FakeTransport()
    guard = ActionGuard(manager, now_fn=lambda: now[0], transport=transport)

    _execute(guard, ActionRequest(viewer.session_id, "req-act-1701", "v_lights"))
    _execute(guard, ActionRequest(controller.session_id, "req-act-1702", "v_lights"))

    entries = guard.audit.entries()
    assert len(entries) == 2
    first, second = entries
    assert first["client_ref"] == audit_client_ref(viewer.session_id)
    assert first["client_ref"] != viewer.session_id
    assert first["request_id"] == "req-act-1701"
    assert first["action_name"] == "v_lights"
    assert first["outcome"] == "rejected"
    assert first["error_code"] == "action_not_allowed"
    assert second["outcome"] == "ok"
    assert second["error_code"] is None
    dumped = json.dumps(entries, ensure_ascii=False)
    for secret in (viewer.session_id, controller.session_id, viewer.token, controller.token):
        assert secret not in dumped
