"""设备配对、浏览器会话与失效管理（仅内存，不持久化）。"""

from __future__ import annotations

import secrets
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from .timestamps import format_timestamp

Permission = Literal["viewer", "controller"]
SessionState = Literal["active", "revoked", "expired"]
SessionReason = Literal["host_revoked", "expired", "server_restart", "lan_disabled"]
PairingStatus = Literal["pending", "approved", "rejected", "expired", "cancelled"]

MIN_SESSION_TTL_SECONDS = 60
MAX_SESSION_TTL_SECONDS = 24 * 3600


def utcnow() -> datetime:
    return datetime.now(UTC)


@dataclass
class PairingRequest:
    pairing_id: str
    pending_token: str = field(repr=False)
    request_id: str
    device_label: str | None
    verification_code: str
    created_at: datetime
    expires_at: datetime
    status: PairingStatus = "pending"
    permission: Permission | None = None
    session_id: str | None = None


@dataclass
class SessionRecord:
    session_id: str
    token: str = field(repr=False)
    permission: Permission
    issued_at: datetime
    expires_at: datetime
    device_label: str | None = None
    state: SessionState = "active"
    reason: SessionReason | None = None


@dataclass(frozen=True)
class PairingPoll:
    pending: bool
    message: dict[str, Any] | None
    session_token: str | None = None
    session_max_age_seconds: int | None = None


class SessionManager:
    """管理两分钟配对窗口、待确认请求、内存会话与撤销通知。"""

    def __init__(
        self,
        *,
        now_fn: Callable[[], datetime] = utcnow,
        session_ttl: timedelta = timedelta(hours=8),
        pairing_window: timedelta = timedelta(minutes=2),
    ) -> None:
        self._now = now_fn
        self._session_ttl = session_ttl
        self._pairing_window = pairing_window
        self._pairings: dict[str, PairingRequest] = {}
        self._pairings_by_token: dict[str, str] = {}
        self._sessions: dict[str, SessionRecord] = {}
        self._sessions_by_token: dict[str, str] = {}
        self._window_expires_at: datetime | None = None
        self._inactive_listeners: list[Callable[[str], None]] = []
        self._state_listeners: list[Callable[[SessionRecord], None]] = []

    def add_inactive_listener(self, callback: Callable[[str], None]) -> None:
        self._inactive_listeners.append(callback)

    def add_state_listener(self, callback: Callable[[SessionRecord], None]) -> None:
        self._state_listeners.append(callback)

    def _notify_inactive(self, session_id: str) -> None:
        for callback in list(self._inactive_listeners):
            callback(session_id)

    def _notify_state(self, session: SessionRecord) -> None:
        for callback in list(self._state_listeners):
            callback(session)

    # ---- 配对窗口 ----

    @property
    def pairing_window_expires_at(self) -> datetime | None:
        return self._window_expires_at

    def open_pairing_window(self, now: datetime | None = None) -> datetime:
        current = now or self._now()
        self._expire_pairings(current)
        for pairing in self._pairings.values():
            if pairing.status == "pending":
                pairing.status = "cancelled"
        expires_at = current + self._pairing_window
        self._window_expires_at = expires_at
        return expires_at

    def close_pairing_window(self, now: datetime | None = None) -> None:
        self._expire_pairings(now or self._now())
        for pairing in self._pairings.values():
            if pairing.status == "pending":
                pairing.status = "cancelled"
        self._window_expires_at = None

    def _window_open(self, now: datetime) -> bool:
        return self._window_expires_at is not None and now < self._window_expires_at

    def _expire_pairings(self, now: datetime) -> None:
        for pairing in self._pairings.values():
            if pairing.status == "pending" and now >= pairing.expires_at:
                pairing.status = "expired"

    def submit_pair_request(
        self,
        *,
        request_id: str,
        device_label: str | None,
        now: datetime | None = None,
    ) -> tuple[PairingRequest | None, str | None]:
        current = now or self._now()
        self._expire_pairings(current)
        if not self._window_open(current):
            return None, "pairing_closed"
        pairing = PairingRequest(
            pairing_id=f"pair-{secrets.token_hex(6)}",
            pending_token=secrets.token_urlsafe(24),
            request_id=request_id,
            device_label=device_label,
            verification_code=f"{secrets.randbelow(1_000_000):06d}",
            created_at=current,
            expires_at=self._window_expires_at or current,
        )
        self._pairings[pairing.pairing_id] = pairing
        self._pairings_by_token[pairing.pending_token] = pairing.pairing_id
        return pairing, None

    def validate_ttl_seconds(self, ttl_seconds: int | None) -> int:
        """校验单次授权期限；缺省使用服务端默认会话时长。"""
        if ttl_seconds is None:
            return int(self._session_ttl.total_seconds())
        if (
            isinstance(ttl_seconds, bool)
            or not isinstance(ttl_seconds, int)
            or not (MIN_SESSION_TTL_SECONDS <= ttl_seconds <= MAX_SESSION_TTL_SECONDS)
        ):
            raise ValueError("授权期限不合法")
        return ttl_seconds

    def approve_pairing(
        self,
        pairing_id: str,
        permission: Permission,
        now: datetime | None = None,
        *,
        ttl_seconds: int | None = None,
    ) -> SessionRecord | None:
        if permission not in ("viewer", "controller"):
            raise ValueError("未知权限")
        ttl = self.validate_ttl_seconds(ttl_seconds)
        current = now or self._now()
        self._expire_pairings(current)
        pairing = self._pairings.get(pairing_id)
        if pairing is None or pairing.status != "pending":
            return None
        session = SessionRecord(
            session_id=f"sess-{secrets.token_hex(6)}",
            token=secrets.token_urlsafe(32),
            permission=permission,
            issued_at=current,
            expires_at=current + timedelta(seconds=ttl),
            device_label=pairing.device_label,
        )
        self._sessions[session.session_id] = session
        self._sessions_by_token[session.token] = session.session_id
        pairing.status = "approved"
        pairing.permission = permission
        pairing.session_id = session.session_id
        return session

    def reject_pairing(self, pairing_id: str, now: datetime | None = None) -> bool:
        self._expire_pairings(now or self._now())
        pairing = self._pairings.get(pairing_id)
        if pairing is None or pairing.status != "pending":
            return False
        pairing.status = "rejected"
        return True

    def poll_pairing(self, pending_token: str, now: datetime | None = None) -> PairingPoll | None:
        current = now or self._now()
        self._expire_pairings(current)
        pairing_id = self._pairings_by_token.get(pending_token)
        if pairing_id is None:
            return None
        pairing = self._pairings[pairing_id]
        if pairing.status == "pending":
            return PairingPoll(pending=True, message=None)
        message = self.pair_result_message(pairing)
        token: str | None = None
        max_age: int | None = None
        if pairing.status == "approved" and pairing.session_id is not None:
            session = self._sessions.get(pairing.session_id)
            if session is not None and self._session_is_active(session, current):
                token = session.token
                max_age = max(1, int((session.expires_at - current).total_seconds()))
        return PairingPoll(
            pending=False,
            message=message,
            session_token=token,
            session_max_age_seconds=max_age,
        )

    def pending_message(self, pairing: PairingRequest) -> dict[str, Any]:
        return {
            "schema_version": 2,
            "type": "pair.pending",
            "request_id": pairing.request_id,
            "pairing_id": pairing.pairing_id,
            "verification_code": pairing.verification_code,
            "expires_at": format_timestamp(pairing.expires_at),
        }

    def pair_result_message(self, pairing: PairingRequest) -> dict[str, Any]:
        message: dict[str, Any] = {
            "schema_version": 2,
            "type": "pair.result",
            "request_id": pairing.request_id,
            "pairing_id": pairing.pairing_id,
            "status": pairing.status,
        }
        if pairing.status == "approved" and pairing.permission is not None and pairing.session_id:
            session = self._sessions[pairing.session_id]
            message["permission"] = pairing.permission
            message["session"] = self.session_info(session)
        return message

    # ---- 会话 ----

    def _session_is_active(self, session: SessionRecord, now: datetime) -> bool:
        return session.state == "active" and now < session.expires_at

    def authenticate(self, token: str | None, now: datetime | None = None) -> SessionRecord | None:
        if not token:
            return None
        current = now or self._now()
        self.expire_due(current)
        session_id = self._sessions_by_token.get(token)
        if session_id is None:
            return None
        session = self._sessions[session_id]
        return session if self._session_is_active(session, current) else None

    def get_session(self, session_id: str) -> SessionRecord | None:
        return self._sessions.get(session_id)

    def expire_due(self, now: datetime | None = None) -> None:
        current = now or self._now()
        self._expire_pairings(current)
        for session in self._sessions.values():
            if session.state == "active" and current >= session.expires_at:
                session.state = "expired"
                session.reason = "expired"
                self._notify_inactive(session.session_id)

    def revoke_session(
        self,
        session_id: str,
        *,
        reason: SessionReason = "host_revoked",
        now: datetime | None = None,
    ) -> bool:
        self.expire_due(now)
        session = self._sessions.get(session_id)
        if session is None or session.state != "active":
            return False
        session.state = "revoked"
        session.reason = reason
        self._notify_inactive(session_id)
        return True

    def revoke_all(self, *, reason: SessionReason = "host_revoked") -> int:
        count = 0
        for session in self._sessions.values():
            if session.state == "active":
                session.state = "revoked"
                session.reason = reason
                self._notify_inactive(session.session_id)
                count += 1
        return count

    def set_permission(
        self,
        session_id: str,
        permission: Permission,
        now: datetime | None = None,
    ) -> SessionRecord | None:
        """本机管理入口修改活动会话权限；变更立即通知已连接客户端。"""
        if permission not in ("viewer", "controller"):
            raise ValueError("未知权限")
        current = now or self._now()
        self.expire_due(current)
        session = self._sessions.get(session_id)
        if session is None or session.state != "active":
            return None
        if session.permission != permission:
            session.permission = permission
            self._notify_state(session)
        return session

    def session_info(self, session: SessionRecord) -> dict[str, Any]:
        info: dict[str, Any] = {
            "permission": session.permission,
            "state": session.state,
            "issued_at": format_timestamp(session.issued_at),
            "expires_at": format_timestamp(session.expires_at),
        }
        if session.reason is not None:
            info["reason"] = session.reason
        return info

    def session_state_message(self, session: SessionRecord) -> dict[str, Any]:
        return {
            "schema_version": 2,
            "type": "session.state",
            "session": self.session_info(session),
        }

    def list_sessions(self, now: datetime | None = None) -> list[dict[str, Any]]:
        self.expire_due(now)
        return [
            {
                "session_id": session.session_id,
                "device_label": session.device_label,
                **self.session_info(session),
            }
            for session in self._sessions.values()
            if session.state == "active"
        ]

    def list_pending_pairings(self, now: datetime | None = None) -> list[dict[str, Any]]:
        self._expire_pairings(now or self._now())
        return [
            {
                "pairing_id": pairing.pairing_id,
                "request_id": pairing.request_id,
                "device_label": pairing.device_label,
                "verification_code": pairing.verification_code,
                "expires_at": format_timestamp(pairing.expires_at),
            }
            for pairing in self._pairings.values()
            if pairing.status == "pending"
        ]
