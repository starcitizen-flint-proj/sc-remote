"""会话权限判定与游戏动作状态映射（Phase 0 只做契约层判定，不连接真实游戏）。"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Literal

Permission = Literal["viewer", "controller"]
SessionState = Literal["active", "revoked", "expired"]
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

GAME_STATUS_OUTCOMES: dict[int, ActionOutcome] = {
    1: "ok",
    2: "unknown_action",
    3: "map_inactive",
    4: "rate_limited",
    5: "failed",
    6: "hold_not_allowed",
    7: "filtered",
}


@dataclass(frozen=True)
class SessionPrincipal:
    """已通过会话校验的浏览器权限摘要（不含会话标识等秘密）。"""

    permission: Permission
    state: SessionState
    expires_at: datetime


@dataclass(frozen=True)
class AuthorizationDecision:
    allowed: bool
    error_code: str | None = None


def _session_live(session: SessionPrincipal, now: datetime) -> str | None:
    if session.state == "revoked":
        return "session_revoked"
    if session.state == "expired" or now >= session.expires_at:
        return "session_expired"
    return None


def can_receive_state(session: SessionPrincipal, now: datetime) -> bool:
    """Viewer 与 Controller 均可接收遥测，但失效会话不得接收。"""
    return _session_live(session, now) is None


def authorize_action(session: SessionPrincipal, now: datetime) -> AuthorizationDecision:
    """动作调用前复核当前会话状态与控制权限。"""
    error = _session_live(session, now)
    if error is not None:
        return AuthorizationDecision(allowed=False, error_code=error)
    if session.permission != "controller":
        return AuthorizationDecision(allowed=False, error_code="action_not_allowed")
    return AuthorizationDecision(allowed=True)


def map_trigger_status(status: int) -> ActionOutcome:
    """把游戏 `TriggerGameActionStatus` 整数映射为契约 outcome。

    UNSPECIFIED(0) 与未知新状态一律按失败处理，不误报成功；transport 层无法确认
    是否已发出时由调用方使用 `result_unknown`，不在此函数内自动重试。
    """
    if isinstance(status, bool):
        return "failed"
    return GAME_STATUS_OUTCOMES.get(status, "failed")
