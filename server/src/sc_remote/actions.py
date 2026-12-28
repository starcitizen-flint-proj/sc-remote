"""Action Guard：玩家主动动作的唯一入口、去重/限流/白名单校验与最小审计。"""

from __future__ import annotations

import asyncio
import copy
import hashlib
from collections import deque
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Literal, Protocol

from .contracts import validate_message
from .permissions import map_trigger_status
from .sessions import Permission, SessionManager
from .timestamps import format_timestamp

ActionOutcome = Literal[
    "ok",
    "unknown_action",
    "map_inactive",
    "rate_limited",
    "failed",
    "hold_not_allowed",
    "filtered",
    "result_unknown",
    "rejected",
]

MAX_HOLD_MS = 10_000
RATE_LIMIT_WINDOW = timedelta(milliseconds=200)
AUDIT_MAX_ENTRIES = 500

OUTCOME_ERROR_CODES: dict[str, str] = {
    "unknown_action": "action_unknown",
    "map_inactive": "action_map_inactive",
    "rate_limited": "rate_limited",
    "failed": "action_failed",
    "hold_not_allowed": "action_hold_not_allowed",
    "filtered": "action_filtered",
    "result_unknown": "action_result_unknown",
}


def utcnow() -> datetime:
    return datetime.now(UTC)


@dataclass(frozen=True)
class TriggerableActionSpec:
    action_name: str
    category: str = ""
    holdable: bool = False


@dataclass(frozen=True)
class ActionTransportResponse:
    status: int
    message: str = ""


class ActionTransportError(Exception):
    """动作请求发出后无法确认结果，或连接不可用。"""

    def __init__(self, kind: str) -> None:
        super().__init__(kind)
        self.kind = kind


class ActionTransport(Protocol):
    @property
    def connection_id(self) -> str | None: ...

    @property
    def action_specs(self) -> Mapping[str, TriggerableActionSpec]: ...

    async def trigger_game_action(
        self, action_name: str, hold_ms: int | None
    ) -> ActionTransportResponse: ...


@dataclass(frozen=True)
class ActionRequest:
    session_id: str
    request_id: str
    action_name: str
    hold_ms: int | None = None


def audit_client_ref(session_id: str) -> str:
    """生成不可逆的短客户端引用，避免审计里出现原始会话标识。"""
    return hashlib.sha256(f"sc-remote-audit:{session_id}".encode()).hexdigest()[:12]


class ActionAuditLog:
    """最小内存审计：只记录非敏感字段，不含口令/会话标识/核对码。"""

    def __init__(self, *, max_entries: int = AUDIT_MAX_ENTRIES) -> None:
        self._entries: deque[dict[str, Any]] = deque(maxlen=max_entries)

    def record(
        self,
        *,
        now: datetime,
        session_id: str,
        request: ActionRequest,
        result: dict[str, Any],
    ) -> None:
        error = result.get("error")
        error_code = error.get("code") if isinstance(error, dict) else None
        self._entries.append(
            {
                "time": format_timestamp(now),
                "client_ref": audit_client_ref(session_id),
                "request_id": request.request_id,
                "action_name": request.action_name,
                "hold_ms": request.hold_ms,
                "outcome": result.get("outcome"),
                "error_code": error_code,
            }
        )

    def entries(self) -> list[dict[str, Any]]:
        return [copy.deepcopy(entry) for entry in self._entries]


class ActionGuard:
    """游戏动作唯一入口；每次执行前复核控制权限，按会话+request_id 去重。"""

    def __init__(
        self,
        sessions: SessionManager,
        *,
        now_fn: Callable[[], datetime] = utcnow,
        transport: ActionTransport | None = None,
        live_enabled: bool | None = None,
        audit: ActionAuditLog | None = None,
    ) -> None:
        self._sessions = sessions
        self._now = now_fn
        self._transport = transport
        self._live_enabled = (transport is not None) if live_enabled is None else live_enabled
        self.audit = audit or ActionAuditLog()
        self._lock = asyncio.Lock()
        self._dedupe: dict[tuple[str, str], dict[str, Any]] = {}
        self._last_dispatch: dict[str, datetime] = {}
        self._pending_hold_until: dict[str, datetime] = {}
        self._connection_id: str | None = None

    def set_transport(
        self,
        transport: ActionTransport | None,
        *,
        live_enabled: bool | None = None,
    ) -> None:
        self._transport = transport
        if live_enabled is None:
            self._live_enabled = transport is not None
        else:
            self._live_enabled = live_enabled

    @property
    def live_connection_id(self) -> str | None:
        if not self._live_enabled or self._transport is None:
            return None
        return self._transport.connection_id

    def current_action_specs(self) -> dict[str, TriggerableActionSpec]:
        """当前实时连接可用的动作规格；非 live 或游戏未连接时为空。"""
        if self.live_connection_id is None or self._transport is None:
            return {}
        return dict(self._transport.action_specs)

    async def execute(self, request: ActionRequest) -> dict[str, Any]:
        async with self._lock:
            now = self._now()
            key = (request.session_id, request.request_id)
            cached = self._dedupe.get(key)
            if cached is not None:
                result = copy.deepcopy(cached)
                self.audit.record(
                    now=now, session_id=request.session_id, request=request, result=result
                )
                return result
            result = await self._execute_locked(request, now)
            validate_message(result)
            self._dedupe[key] = copy.deepcopy(result)
            self.audit.record(
                now=now, session_id=request.session_id, request=request, result=result
            )
            return result

    async def _execute_locked(self, request: ActionRequest, now: datetime) -> dict[str, Any]:
        session_error = self._check_session(request.session_id, now)
        if session_error is not None:
            return self._rejected(request, session_error[0], session_error[1])

        if not self._live_enabled or self._transport is None:
            return self._rejected(
                request,
                "source_unavailable",
                "当前为只读、回放或 Mock 模式，拒绝真实游戏动作",
            )
        connection_id = self._transport.connection_id
        if connection_id is None:
            return self._rejected(request, "source_unavailable", "实时游戏连接不可用")
        if connection_id != self._connection_id:
            self._connection_id = connection_id
            self._last_dispatch.clear()
            self._pending_hold_until.clear()

        spec = self._transport.action_specs.get(request.action_name)
        if spec is None:
            return self._result(
                request,
                "unknown_action",
                message="动作不在实时白名单中",
                error_code="action_unknown",
            )

        if request.hold_ms is not None:
            if (
                isinstance(request.hold_ms, bool)
                or not isinstance(request.hold_ms, int)
                or request.hold_ms < 1
                or request.hold_ms > MAX_HOLD_MS
            ):
                return self._rejected(request, "invalid_request", "hold_ms 超出允许范围")
            if not spec.holdable:
                return self._result(
                    request,
                    "hold_not_allowed",
                    message="该动作不支持按住时长",
                    error_code="action_hold_not_allowed",
                )

        pending_until = self._pending_hold_until.get(request.action_name)
        if pending_until is not None and now < pending_until:
            return self._result(
                request,
                "rate_limited",
                message="该动作仍处于挂起的按住状态",
                error_code="rate_limited",
            )
        last = self._last_dispatch.get(request.action_name)
        if last is not None and now - last < RATE_LIMIT_WINDOW:
            return self._result(
                request,
                "rate_limited",
                message="同一动作触发过于频繁",
                error_code="rate_limited",
            )

        self._last_dispatch[request.action_name] = now
        if request.hold_ms is not None:
            self._pending_hold_until[request.action_name] = now + timedelta(
                milliseconds=request.hold_ms
            )
        else:
            self._pending_hold_until.pop(request.action_name, None)

        try:
            response = await self._transport.trigger_game_action(
                request.action_name, request.hold_ms
            )
        except ActionTransportError:
            return self._result(
                request,
                "result_unknown",
                message="动作已发出但无法确认结果，请勿自动重试",
                error_code="action_result_unknown",
            )

        outcome = map_trigger_status(response.status)
        message = response.message[:300]
        if outcome == "ok":
            return self._result(request, "ok", message=message)
        return self._result(
            request,
            outcome,
            message=message or f"游戏返回状态 {response.status}",
            error_code=OUTCOME_ERROR_CODES[outcome],
        )

    def _check_session(self, session_id: str, now: datetime) -> tuple[str, str] | None:
        self._sessions.expire_due(now)
        session = self._sessions.get_session(session_id)
        if session is None:
            return "unauthenticated", "会话不存在"
        if session.state == "revoked":
            return "session_revoked", "会话已撤销"
        if session.state == "expired" or now >= session.expires_at:
            return "session_expired", "会话已过期"
        if session.permission != "controller":
            return "action_not_allowed", "当前会话没有控制权限"
        return None

    def _rejected(self, request: ActionRequest, code: str, message: str) -> dict[str, Any]:
        return {
            "schema_version": 2,
            "type": "action.result",
            "request_id": request.request_id,
            "action_name": request.action_name,
            "outcome": "rejected",
            "error": {"code": code, "message": message[:300]},
        }

    def _result(
        self,
        request: ActionRequest,
        outcome: ActionOutcome,
        *,
        message: str = "",
        error_code: str | None = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "schema_version": 2,
            "type": "action.result",
            "request_id": request.request_id,
            "action_name": request.action_name,
            "outcome": outcome,
        }
        if message:
            payload["message"] = message[:300]
        if error_code is not None:
            payload["error"] = {
                "code": error_code,
                "message": message[:300] or outcome,
            }
        return payload


__all__ = [
    "ActionAuditLog",
    "ActionGuard",
    "ActionOutcome",
    "ActionRequest",
    "ActionTransport",
    "ActionTransportError",
    "ActionTransportResponse",
    "Permission",
    "TriggerableActionSpec",
    "audit_client_ref",
]
