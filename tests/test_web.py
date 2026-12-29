from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sc_remote.access import ListenerSettings
from sc_remote.actions import ActionTransportResponse, TriggerableActionSpec
from sc_remote.admin_app import create_admin_app
from sc_remote.contracts import validate_message
from sc_remote.panel_app import create_panel_app
from sc_remote.service import RemoteService, ServiceOptions
from sc_remote.telemetry import ConnectionOpened, FrameReceived
from starlette.websockets import WebSocketDisconnect

T0 = datetime(2026, 12, 20, 0, 0, 0, tzinfo=UTC)
PANEL_PORT = 8765
ADMIN_PORT = 8766
LAN_HOST = "192.168.8.10"
PANEL_ORIGIN = f"http://127.0.0.1:{PANEL_PORT}"
LAN_ORIGIN = f"http://{LAN_HOST}:{PANEL_PORT}"
ADMIN_ORIGIN = f"http://127.0.0.1:{ADMIN_PORT}"


@dataclass
class Stack:
    clock: list[datetime] = field(default_factory=lambda: [T0])
    service: RemoteService = field(init=False)
    panel: TestClient = field(init=False)
    admin: TestClient = field(init=False)

    def __post_init__(self) -> None:
        options = ServiceOptions(
            listeners=ListenerSettings(
                panel_port=PANEL_PORT,
                admin_port=ADMIN_PORT,
                lan_hosts=(LAN_HOST,),
            ),
            session_ttl_seconds=600,
            pairing_window_seconds=120,
            max_client_queue=8,
        )
        self.service = RemoteService(options=options, now_fn=lambda: self.clock[0])
        self.panel = TestClient(
            create_panel_app(self.service), base_url=f"http://127.0.0.1:{PANEL_PORT}"
        )
        self.admin = TestClient(
            create_admin_app(self.service), base_url=f"http://127.0.0.1:{ADMIN_PORT}"
        )


def _admin_post(stack: Stack, path: str, body: dict[str, Any] | None = None) -> Any:
    return stack.admin.post(path, json=body or {}, headers={"Origin": ADMIN_ORIGIN})


def _open_pairing(stack: Stack) -> None:
    response = _admin_post(stack, "/api/pairing/open")
    assert response.status_code == 200


def _pair_request(
    stack: Stack,
    client: TestClient,
    *,
    request_id: str = "req-pair-0001",
    origin: str = PANEL_ORIGIN,
) -> Any:
    return client.post(
        "/api/pair/request",
        json={
            "schema_version": 2,
            "type": "pair.request",
            "request_id": request_id,
            "device_label": "tablet",
        },
        headers={"Origin": origin},
    )


def _approve_latest(stack: Stack, permission: str = "viewer") -> tuple[str, str]:
    status = stack.admin.get("/api/status").json()
    pending = status["pending_pairings"]
    assert pending
    pairing_id = pending[-1]["pairing_id"]
    response = _admin_post(
        stack,
        f"/api/pairing/{pairing_id}/approve",
        {"permission": permission},
    )
    assert response.status_code == 200
    return pairing_id, str(pending[-1]["verification_code"])


def _pair_client(stack: Stack, permission: str = "viewer") -> tuple[TestClient, str]:
    _open_pairing(stack)
    client = TestClient(create_panel_app(stack.service), base_url=PANEL_ORIGIN)
    response = _pair_request(stack, client)
    assert response.status_code == 200
    _approve_latest(stack, permission)
    status = client.get("/api/pair/status")
    assert status.status_code == 200
    result = status.json()
    validate_message(result)
    assert result["status"] == "approved"
    session = status.json()
    assert session["permission"] == permission
    return client, result["session"]["permission"]


def test_pairing_approve_session_and_origin_validation() -> None:
    stack = Stack()
    assert stack.panel.get("/api/session").status_code == 401

    # 未开启配对窗口
    response = _pair_request(stack, stack.panel)
    assert response.status_code == 403
    assert response.json()["code"] == "pairing_closed"

    # 非法 Origin 被拒绝
    _open_pairing(stack)
    assert _pair_request(stack, stack.panel, origin="http://evil.example").status_code == 403
    response = stack.panel.post(
        "/api/pair/request",
        json={"schema_version": 2, "type": "pair.request", "request_id": "req-pair-0001"},
    )
    assert response.status_code == 403

    response = _pair_request(stack, stack.panel)
    assert response.status_code == 200
    pending = response.json()
    validate_message(pending)
    assert pending["type"] == "pair.pending"
    assert pending["verification_code"].isdigit() and len(pending["verification_code"]) == 6

    pending_status = stack.panel.get("/api/pair/status")
    assert pending_status.status_code == 202
    pairing_status = stack.admin.get("/api/status").json()
    assert pairing_status["pending_pairings"][0]["pairing_id"] == pending["pairing_id"]
    assert (
        pairing_status["pending_pairings"][0]["verification_code"] == pending["verification_code"]
    )

    pairing_id, _ = _approve_latest(stack, "viewer")
    assert pairing_id == pending["pairing_id"]
    result_response = stack.panel.get("/api/pair/status")
    assert result_response.status_code == 200
    result = result_response.json()
    validate_message(result)
    assert result["status"] == "approved"
    assert result["permission"] == "viewer"
    assert result["session"]["permission"] == "viewer"
    assert result["session"]["state"] == "active"

    session_response = stack.panel.get("/api/session")
    assert session_response.status_code == 200
    session_message = session_response.json()
    validate_message(session_message)
    assert session_message["type"] == "session.state"
    assert session_message["session"]["permission"] == "viewer"

    # 浏览器多次重连/刷新不重复触发访问提示
    for _ in range(3):
        assert stack.panel.get("/api/session").status_code == 200
    assert stack.admin.get("/api/status").status_code == 200


def test_rejected_and_expired_pairing() -> None:
    stack = Stack()
    _open_pairing(stack)
    rejected_client = TestClient(create_panel_app(stack.service), base_url=PANEL_ORIGIN)
    response = _pair_request(stack, rejected_client, request_id="req-pair-0002")
    assert response.status_code == 200
    pending = response.json()
    reject_response = _admin_post(stack, f"/api/pairing/{pending['pairing_id']}/reject")
    assert reject_response.status_code == 200
    result = rejected_client.get("/api/pair/status").json()
    validate_message(result)
    assert result["status"] == "rejected"
    assert rejected_client.get("/api/session").status_code == 401

    expiring_client = TestClient(create_panel_app(stack.service), base_url=PANEL_ORIGIN)
    response = _pair_request(stack, expiring_client, request_id="req-pair-0003")
    assert response.status_code == 200
    stack.clock[0] = T0 + timedelta(seconds=121)
    result = expiring_client.get("/api/pair/status")
    assert result.status_code == 200
    expired = result.json()
    validate_message(expired)
    assert expired["status"] == "expired"
    assert stack.panel.get("/api/pair/status").status_code == 401


def test_admin_loopback_host_origin_and_lan_policy() -> None:
    stack = Stack()
    # 非回环 Host 无法访问管理接口
    bad_host = TestClient(
        create_admin_app(stack.service), base_url=f"http://{LAN_HOST}:{ADMIN_PORT}"
    )
    assert bad_host.get("/api/status").status_code == 403
    # 未携带或伪造 Origin 的写操作被拒绝
    assert stack.admin.post("/api/lan/enable").status_code == 403
    assert (
        stack.admin.post("/api/lan/enable", headers={"Origin": "http://evil.example"}).status_code
        == 403
    )
    # 面板监听器不提供管理接口
    assert stack.panel.get("/api/status").status_code == 404
    assert stack.admin.get("/").status_code == 200
    assert "sc-remote" in stack.admin.get("/").text

    # 局域网关闭时来自局域网地址的配对请求被拒绝
    _open_pairing(stack)
    lan_client = TestClient(create_panel_app(stack.service), base_url=LAN_ORIGIN)
    assert _pair_request(stack, lan_client, origin=LAN_ORIGIN).status_code == 403

    enable = _admin_post(stack, "/api/lan/enable")
    assert enable.status_code == 200 and enable.json()["lan_enabled"] is True
    assert _pair_request(stack, lan_client, origin=LAN_ORIGIN).status_code == 200

    # 关闭局域网：取消待配对请求、撤销所有会话，并重新拒绝局域网来源
    viewer, _ = _pair_client(stack, "viewer")
    _open_pairing(stack)
    pending_client = TestClient(create_panel_app(stack.service), base_url=LAN_ORIGIN)
    pending_response = _pair_request(
        stack, pending_client, request_id="req-pair-0004", origin=LAN_ORIGIN
    )
    assert pending_response.status_code == 200
    disabled = _admin_post(stack, "/api/lan/disable")
    assert disabled.status_code == 200 and disabled.json()["lan_enabled"] is False
    assert viewer.get("/api/session").status_code == 401
    poll = pending_client.get("/api/pair/status").json()
    validate_message(poll)
    assert poll["status"] == "cancelled"
    assert _pair_request(stack, lan_client, origin=LAN_ORIGIN).status_code == 403


def test_websocket_requires_origin_and_valid_session() -> None:
    stack = Stack()
    client, _ = _pair_client(stack, "viewer")
    with (
        client.websocket_connect("/ws", headers={"Origin": "http://evil.example"}) as bad_ws,
        pytest.raises(WebSocketDisconnect) as bad_origin,
    ):
        bad_ws.receive_json()
    assert bad_origin.value.code == 4403

    anonymous = TestClient(create_panel_app(stack.service), base_url=PANEL_ORIGIN)
    with (
        anonymous.websocket_connect("/ws", headers={"Origin": PANEL_ORIGIN}) as unknown_ws,
        pytest.raises(WebSocketDisconnect) as no_session,
    ):
        unknown_ws.receive_json()
    assert no_session.value.code == 4401


def test_websocket_snapshot_delta_action_rejected_and_revoke() -> None:
    stack = Stack()
    client, _ = _pair_client(stack, "controller")
    stack.service.handle_source_event(ConnectionOpened("conn-ws-1", T0))
    stack.service.handle_source_event(
        FrameReceived(
            {
                "header": {"sequence": "1", "game_time_unix_ms": "1766188800000"},
                "game": {"state": "GAME_STATE_IN_GAME", "menu_open": False},
            },
            T0,
        )
    )

    session_cookie = client.cookies.get("sc_remote_session")
    assert session_cookie is not None
    with client.websocket_connect(
        "/ws",
        headers={"Origin": PANEL_ORIGIN, "Cookie": f"sc_remote_session={session_cookie}"},
    ) as ws:
        snapshot = ws.receive_json()
        validate_message(snapshot)
        assert snapshot["type"] == "snapshot"
        assert snapshot["game_connection_id"] == "conn-ws-1"

        stack.service.handle_source_event(
            FrameReceived(
                {
                    "header": {"sequence": "2", "game_time_unix_ms": "1766188800050"},
                    "game": {"state": "GAME_STATE_IN_GAME", "menu_open": False},
                },
                T0 + timedelta(milliseconds=50),
            )
        )
        delta = ws.receive_json()
        validate_message(delta)
        assert delta["type"] == "delta" and delta["base_version"] == 1

        # Phase 1A：即使是 controller，所有动作命令也都必须被拒绝且不调用游戏
        ws.send_json(
            {
                "schema_version": 2,
                "type": "action.command",
                "request_id": "req-act-0001",
                "action_name": "v_lights",
            }
        )
        action_result = ws.receive_json()
        validate_message(action_result)
        assert action_result["type"] == "action.result"
        assert action_result["outcome"] == "rejected"
        assert action_result["error"]["code"] == "source_unavailable"
        assert action_result["request_id"] == "req-act-0001"

        ws.send_json(
            {
                "schema_version": 2,
                "type": "snapshot.request",
                "request_id": "req-snap-0001",
                "reason": "reconnect",
            }
        )
        resent = ws.receive_json()
        validate_message(resent)
        assert resent["type"] == "snapshot" and resent["state_version"] == 2

        ws.send_text("not json")
        error = ws.receive_json()
        validate_message(error)
        assert error["type"] == "error" and error["code"] == "invalid_request"

        ws.send_json({"schema_version": 2, "type": "unknown.message"})
        error = ws.receive_json()
        assert error["type"] == "error" and error["code"] == "invalid_request"

        # 会话被撤销后正在进行的连接被断开，不再推送
        sessions = stack.admin.get("/api/status").json()["sessions"]
        assert len(sessions) == 1
        session_id = sessions[0]["session_id"]
        revoked = _admin_post(stack, f"/api/sessions/{session_id}/revoke")
        assert revoked.status_code == 200
        with pytest.raises(WebSocketDisconnect):
            ws.receive_json()

    assert client.get("/api/session").status_code == 401
    with (
        client.websocket_connect(
            "/ws",
            headers={
                "Origin": PANEL_ORIGIN,
                "Cookie": f"sc_remote_session={client.cookies.get('sc_remote_session')}",
            },
        ) as revoked_ws,
        pytest.raises(WebSocketDisconnect) as revoked_close,
    ):
        revoked_ws.receive_json()
    assert revoked_close.value.code == 4401


class FakeActionTransport:
    def __init__(self) -> None:
        self.connection_id: str | None = "conn-live-web"
        self.calls: list[tuple[str, int | None]] = []
        self._specs = {
            "v_lights": TriggerableActionSpec("v_lights", "lights", False),
            "v_charge": TriggerableActionSpec("v_charge", "charge", True),
        }

    @property
    def action_specs(self) -> dict[str, TriggerableActionSpec]:
        return self._specs

    async def trigger_game_action(
        self, action_name: str, hold_ms: int | None
    ) -> ActionTransportResponse:
        self.calls.append((action_name, hold_ms))
        return ActionTransportResponse(status=1, message="")


def _ws_headers(client: TestClient) -> dict[str, str]:
    token = client.cookies.get("sc_remote_session")
    assert token is not None
    return {"Origin": PANEL_ORIGIN, "Cookie": f"sc_remote_session={token}"}


def test_session_expiry_rejects_access() -> None:
    stack = Stack()
    client, _ = _pair_client(stack, "viewer")
    assert client.get("/api/session").status_code == 200
    stack.clock[0] = T0 + timedelta(seconds=601)
    assert client.get("/api/session").status_code == 401
    session_response = stack.admin.get("/api/status").json()
    assert session_response["sessions"] == []


def test_websocket_controller_actions_downgrade_and_audit() -> None:
    stack = Stack()
    controller, _ = _pair_client(stack, "controller")
    viewer, _ = _pair_client(stack, "viewer")
    transport = FakeActionTransport()
    stack.service.set_action_transport(transport)

    with controller.websocket_connect("/ws", headers=_ws_headers(controller)) as controller_ws:
        controller_ws.send_json(
            {
                "schema_version": 2,
                "type": "action.command",
                "request_id": "req-act-2001",
                "action_name": "v_lights",
            }
        )
        result = controller_ws.receive_json()
        validate_message(result)
        assert result["outcome"] == "ok"
        assert "error" not in result
        assert transport.calls == [("v_lights", None)]

        with viewer.websocket_connect("/ws", headers=_ws_headers(viewer)) as viewer_ws:
            viewer_ws.send_json(
                {
                    "schema_version": 2,
                    "type": "action.command",
                    "request_id": "req-act-2002",
                    "action_name": "v_lights",
                }
            )
            viewer_result = viewer_ws.receive_json()
            validate_message(viewer_result)
            assert viewer_result["outcome"] == "rejected"
            assert viewer_result["error"]["code"] == "action_not_allowed"
            assert len(transport.calls) == 1

        # 本机管理入口降权立即生效，并向已连接客户端推送 session.state
        sessions = stack.admin.get("/api/status").json()["sessions"]
        controller_id = next(
            session["session_id"] for session in sessions if session["permission"] == "controller"
        )
        downgrade = _admin_post(
            stack,
            f"/api/sessions/{controller_id}/permission",
            {"permission": "viewer"},
        )
        assert downgrade.status_code == 200
        session_update = controller_ws.receive_json()
        validate_message(session_update)
        assert session_update["type"] == "session.state"
        assert session_update["session"]["permission"] == "viewer"

        controller_ws.send_json(
            {
                "schema_version": 2,
                "type": "action.command",
                "request_id": "req-act-2003",
                "action_name": "v_lights",
            }
        )
        downgraded_result = controller_ws.receive_json()
        validate_message(downgraded_result)
        assert downgraded_result["outcome"] == "rejected"
        assert downgraded_result["error"]["code"] == "action_not_allowed"
        assert len(transport.calls) == 1

        upgrade = _admin_post(
            stack,
            f"/api/sessions/{controller_id}/permission",
            {"permission": "controller"},
        )
        assert upgrade.status_code == 200
        upgraded_update = controller_ws.receive_json()
        assert upgraded_update["type"] == "session.state"
        assert upgraded_update["session"]["permission"] == "controller"

        stack.clock[0] = T0 + timedelta(milliseconds=300)
        controller_ws.send_json(
            {
                "schema_version": 2,
                "type": "action.command",
                "request_id": "req-act-2004",
                "action_name": "v_charge",
                "hold_ms": 800,
            }
        )
        hold_result = controller_ws.receive_json()
        validate_message(hold_result)
        assert hold_result["outcome"] == "ok"
        assert transport.calls[-1] == ("v_charge", 800)

    audit = stack.admin.get("/api/audit").json()["entries"]
    assert len(audit) == 4
    assert [entry["outcome"] for entry in audit] == ["ok", "rejected", "rejected", "ok"]
    dumped = json.dumps(audit, ensure_ascii=False)
    for client in (controller, viewer):
        token = client.cookies.get("sc_remote_session")
        assert token is not None and token not in dumped
    for entry in audit:
        assert entry["client_ref"] and len(entry["client_ref"]) == 12


def test_themes_endpoint_requires_session_and_returns_catalog() -> None:
    stack = Stack()
    anonymous = TestClient(create_panel_app(stack.service), base_url=PANEL_ORIGIN)
    response = anonymous.get("/api/themes")
    assert response.status_code == 401
    assert response.json()["code"] == "unauthenticated"

    client, _ = _pair_client(stack, "viewer")
    response = client.get("/api/themes")
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    data = response.json()
    assert data["default"] == "DEFAULT"
    ids = [theme["id"] for theme in data["themes"]]
    assert "DEFAULT" in ids
    assert "AEGS" in ids
    assert data["manufacturer_themes"]["AEGS"] == "AEGS"


def test_admin_status_exposes_live_action_whitelist() -> None:
    stack = Stack()
    initial = stack.admin.get("/api/status").json()
    assert initial["live_connection_id"] is None
    assert initial["actions"] == []

    transport = FakeActionTransport()
    stack.service.set_action_transport(transport)
    status = stack.admin.get("/api/status").json()
    assert status["live_connection_id"] == "conn-live-web"
    assert status["actions"] == [
        {"action_name": "v_charge", "category": "charge", "holdable": True},
        {"action_name": "v_lights", "category": "lights", "holdable": False},
    ]
    assert "实时动作白名单" in stack.admin.get("/").text
    assert "动作审计" in stack.admin.get("/").text
    assert "/api/audit" in stack.admin.get("/").text


def test_admin_session_ttl_device_label_and_audit_filters() -> None:
    stack = Stack()
    status = stack.admin.get("/api/status").json()
    assert status["session_ttl_seconds"] == 600
    assert status["session_ttl_range_seconds"] == {"min": 60, "max": 86400}

    _open_pairing(stack)
    client = TestClient(create_panel_app(stack.service), base_url=PANEL_ORIGIN)
    assert _pair_request(stack, client, request_id="req-pair-0200").status_code == 200
    pending = stack.admin.get("/api/status").json()["pending_pairings"][-1]
    assert pending["device_label"] == "tablet"

    # 非法授权期限被拒绝
    for bad in (True, 30, 90_000, "3600"):
        response = _admin_post(
            stack,
            f"/api/pairing/{pending['pairing_id']}/approve",
            {"permission": "viewer", "ttl_seconds": bad},
        )
        assert response.status_code == 400
        assert response.json()["error"] == "invalid_ttl"

    response = _admin_post(
        stack,
        f"/api/pairing/{pending['pairing_id']}/approve",
        {"permission": "viewer", "ttl_seconds": 3600},
    )
    assert response.status_code == 200
    sessions = stack.admin.get("/api/status").json()["sessions"]
    assert len(sessions) == 1
    assert sessions[0]["device_label"] == "tablet"
    assert sessions[0]["expires_at"] == "2026-12-20T01:00:00.000Z"
    pair_status = client.get("/api/pair/status")
    assert pair_status.status_code == 200
    assert "Max-Age=3600" in pair_status.headers.get("set-cookie", "")
    assert client.get("/api/session").status_code == 200

    # 审计筛选：动作名、结果、client_ref 与 limit
    controller, _ = _pair_client(stack, "controller")
    transport = FakeActionTransport()
    stack.service.set_action_transport(transport)
    with controller.websocket_connect("/ws", headers=_ws_headers(controller)) as ws:
        ws.send_json(
            {
                "schema_version": 2,
                "type": "action.command",
                "request_id": "req-act-0201",
                "action_name": "v_lights",
            }
        )
        assert ws.receive_json()["outcome"] == "ok"
        ws.send_json(
            {
                "schema_version": 2,
                "type": "action.command",
                "request_id": "req-act-0202",
                "action_name": "v_charge",
                "hold_ms": 100,
            }
        )
        assert ws.receive_json()["outcome"] == "ok"
        ws.send_json(
            {
                "schema_version": 2,
                "type": "action.command",
                "request_id": "req-act-0203",
                "action_name": "unknown_move",
            }
        )
        rejected = ws.receive_json()
        assert rejected["outcome"] == "unknown_action"

    all_audit = stack.admin.get("/api/audit").json()
    assert all_audit["total"] == 3 and all_audit["filtered"] == 3
    by_action = stack.admin.get("/api/audit?action_name=v_lights").json()
    assert [entry["request_id"] for entry in by_action["entries"]] == ["req-act-0201"]
    assert by_action["total"] == 3 and by_action["filtered"] == 1
    by_outcome = stack.admin.get("/api/audit?outcome=unknown_action").json()
    assert [entry["request_id"] for entry in by_outcome["entries"]] == ["req-act-0203"]
    client_ref = all_audit["entries"][0]["client_ref"]
    by_ref = stack.admin.get(f"/api/audit?client_ref={client_ref}").json()
    assert len(by_ref["entries"]) == 3
    limited = stack.admin.get("/api/audit?limit=2").json()
    assert [entry["request_id"] for entry in limited["entries"]] == [
        "req-act-0202",
        "req-act-0203",
    ]
    assert stack.admin.get("/api/audit?limit=0").status_code == 400
    assert stack.admin.get("/api/audit?limit=501").status_code == 400
