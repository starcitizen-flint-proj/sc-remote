"""8 个内置场景的默认规则与阈值（服务端配置，集中在此便于联调调整）。

引擎本身不内置任何场景；调用方可追加或替换自定义 ContextRule。
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from .context import ContextRule


def _get(state: Mapping[str, Any], *path: str) -> object:
    current: object = state
    for key in path:
        if not isinstance(current, Mapping) or key not in current:
            return None
        current = current[key]
    return current


def _has_subframe(state: Mapping[str, Any], name: str) -> bool:
    return isinstance(state.get(name), Mapping)


def _menu_loading(state: Mapping[str, Any]) -> bool:
    game_state = _get(state, "game", "state")
    return game_state in {"GAME_STATE_FRONT_END", "GAME_STATE_LOADING"} or (
        _get(state, "game", "menu_open") is True
    )


def _turret(state: Mapping[str, Any]) -> bool:
    return (
        _has_subframe(state, "turret")
        or _get(state, "actor", "state", "operator_mode") == "ACTOR_OPERATOR_MODE_TURRET"
    )


def _quantum_travel(state: Mapping[str, Any]) -> bool:
    # 仅 ALIGNING / TRAVELING；COOLDOWN 归属待联调确认。
    return _get(state, "vehicle", "quantum_travel", "state") in {
        "QUANTUM_TRAVEL_STATE_ALIGNING",
        "QUANTUM_TRAVEL_STATE_TRAVELING",
    }


def _mining(state: Mapping[str, Any]) -> bool:
    return _get(state, "actor", "state", "operator_mode") == "ACTOR_OPERATOR_MODE_MINING"


def _salvage(state: Mapping[str, Any]) -> bool:
    return _get(state, "actor", "state", "operator_mode") == "ACTOR_OPERATOR_MODE_SALVAGE"


def _seated(state: Mapping[str, Any]) -> bool:
    return _get(state, "actor", "state", "locomotion") == "ACTOR_LOCOMOTION_STATE_SEATED"


def _in_vehicle(state: Mapping[str, Any]) -> bool:
    return _has_subframe(state, "vehicle") or _seated(state)


def _ship_combat(state: Mapping[str, Any]) -> bool:
    # 默认不并入 MISSILE；是否并入待确认。
    return (
        _in_vehicle(state)
        and _get(state, "actor", "state", "operator_mode") == "ACTOR_OPERATOR_MODE_COMBAT"
    )


def _ship_flight(state: Mapping[str, Any]) -> bool:
    if _has_subframe(state, "vehicle") and _seated(state):
        return True
    return _get(state, "actor", "state", "operator_mode") in {
        "ACTOR_OPERATOR_MODE_FLIGHT",
        "ACTOR_OPERATOR_MODE_QUANTUM_NAVIGATION",
        "ACTOR_OPERATOR_MODE_INACTIVE",
    }


def _on_foot(state: Mapping[str, Any]) -> bool:
    locomotion = _get(state, "actor", "state", "locomotion")
    if locomotion not in {"ACTOR_LOCOMOTION_STATE_ON_FOOT", "ACTOR_LOCOMOTION_STATE_EVA"}:
        return False
    return not (_has_subframe(state, "vehicle") and _seated(state))


def builtin_context_rules() -> list[ContextRule]:
    """首批 8 个上下文；优先级、防抖与最小保持为默认值。"""
    return [
        ContextRule(
            "menu_loading",
            100,
            _menu_loading,
            enter_debounce_ms=0,
            min_hold_ms=0,
            preempts_min_hold=True,
        ),
        ContextRule(
            "turret",
            80,
            _turret,
            enter_debounce_ms=400,
            min_hold_ms=1500,
        ),
        ContextRule(
            "quantum_travel",
            70,
            _quantum_travel,
            enter_debounce_ms=300,
            min_hold_ms=1000,
        ),
        ContextRule(
            "mining",
            65,
            _mining,
            enter_debounce_ms=400,
            min_hold_ms=1500,
        ),
        ContextRule(
            "salvage",
            65,
            _salvage,
            enter_debounce_ms=400,
            min_hold_ms=1500,
        ),
        ContextRule(
            "ship_combat",
            60,
            _ship_combat,
            enter_debounce_ms=400,
            min_hold_ms=1000,
        ),
        ContextRule(
            "ship_flight",
            50,
            _ship_flight,
            enter_debounce_ms=500,
            min_hold_ms=1500,
        ),
        ContextRule(
            "on_foot",
            40,
            _on_foot,
            enter_debounce_ms=400,
            min_hold_ms=1500,
        ),
    ]
