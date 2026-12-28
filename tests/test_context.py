from __future__ import annotations

import ast
from collections.abc import Mapping
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from sc_remote.context import ContextEngine, ContextRule
from sc_remote.context_rules import builtin_context_rules
from sc_remote.contracts import validate_message

T0 = datetime(2026, 12, 27, 0, 0, 0, tzinfo=UTC)


def at(ms: int) -> datetime:
    return T0 + timedelta(milliseconds=ms)


def base(**extra: Any) -> dict[str, Any]:
    state: dict[str, Any] = {"game": {"state": "GAME_STATE_IN_GAME", "menu_open": False}}
    state.update(extra)
    return state


def state_on_foot() -> dict[str, Any]:
    return base(actor={"state": {"locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT"}})


def state_ship_flight() -> dict[str, Any]:
    return base(
        vehicle={"state": {}},
        actor={"state": {"locomotion": "ACTOR_LOCOMOTION_STATE_SEATED"}},
    )


def state_turret() -> dict[str, Any]:
    return base(
        turret={"light_amplification": False},
        actor={
            "state": {
                "locomotion": "ACTOR_LOCOMOTION_STATE_SEATED",
                "operator_mode": "ACTOR_OPERATOR_MODE_TURRET",
            }
        },
    )


def make_engine(connection_id: str = "conn-1") -> ContextEngine:
    return ContextEngine(builtin_context_rules(), connection_id=connection_id)


@pytest.mark.parametrize(
    ("expected", "state"),
    [
        (
            "menu_loading",
            base(
                game={"state": "GAME_STATE_FRONT_END"},
                actor={"state": {"locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT"}},
            ),
        ),
        ("turret", state_turret()),
        (
            "quantum_travel",
            base(
                vehicle={"quantum_travel": {"state": "QUANTUM_TRAVEL_STATE_TRAVELING"}},
                actor={"state": {"locomotion": "ACTOR_LOCOMOTION_STATE_SEATED"}},
            ),
        ),
        (
            "mining",
            base(
                actor={
                    "state": {
                        "locomotion": "ACTOR_LOCOMOTION_STATE_SEATED",
                        "operator_mode": "ACTOR_OPERATOR_MODE_MINING",
                    }
                }
            ),
        ),
        (
            "salvage",
            base(
                actor={
                    "state": {
                        "locomotion": "ACTOR_LOCOMOTION_STATE_SEATED",
                        "operator_mode": "ACTOR_OPERATOR_MODE_SALVAGE",
                    }
                }
            ),
        ),
        (
            "ship_combat",
            base(
                vehicle={"state": {}},
                actor={
                    "state": {
                        "locomotion": "ACTOR_LOCOMOTION_STATE_SEATED",
                        "operator_mode": "ACTOR_OPERATOR_MODE_COMBAT",
                    }
                },
            ),
        ),
        ("ship_flight", state_ship_flight()),
        ("on_foot", state_on_foot()),
    ],
)
def test_each_builtin_context_initial(expected: str, state: dict[str, Any]) -> None:
    engine = make_engine()
    events = engine.observe(state, 1, T0)
    assert len(events) == 1
    event = events[0]
    assert event.context_id == expected
    assert event.reason == "initial"
    assert event.previous_context_id is None
    assert engine.current_context_id == expected
    message = event.to_message()
    validate_message(message)
    assert message == {
        "schema_version": 1,
        "type": "context.changed",
        "game_connection_id": "conn-1",
        "state_version": 1,
        "context_id": expected,
        "priority": event.priority,
        "reason": "initial",
        "occurred_at": "2026-12-27T00:00:00.000Z",
    }


def test_menu_open_true_and_priority() -> None:
    engine = make_engine()
    state = base(
        game={"state": "GAME_STATE_IN_GAME", "menu_open": True},
        turret={"light_amplification": False},
    )
    event = engine.observe(state, 1, T0)[0]
    assert event.context_id == "menu_loading"
    assert event.priority == 100


def test_priority_picks_highest() -> None:
    engine = make_engine()
    state = base(
        turret={"light_amplification": False},
        vehicle={"quantum_travel": {"state": "QUANTUM_TRAVEL_STATE_TRAVELING"}},
        actor={
            "state": {
                "locomotion": "ACTOR_LOCOMOTION_STATE_SEATED",
                "operator_mode": "ACTOR_OPERATOR_MODE_MINING",
            }
        },
    )
    assert engine.observe(state, 1, T0)[0].context_id == "turret"


def test_debounce_waits_and_cancels() -> None:
    engine = make_engine()
    engine.observe(state_on_foot(), 1, at(0))
    assert engine.observe(state_turret(), 2, at(1500)) == []
    assert engine.observe(state_turret(), 3, at(1899)) == []
    events = engine.observe(state_turret(), 4, at(1900))
    assert [(e.context_id, e.reason) for e in events] == [("turret", "priority")]

    engine2 = make_engine()
    engine2.observe(state_on_foot(), 1, at(0))
    assert engine2.observe(state_turret(), 2, at(1500)) == []
    assert engine2.observe(state_on_foot(), 3, at(1700)) == []
    assert engine2.observe(state_turret(), 4, at(1800)) == []  # 重新计时
    assert engine2.observe(state_turret(), 5, at(2199)) == []
    events = engine2.observe(state_turret(), 6, at(2200))
    assert [(e.context_id, e.reason) for e in events] == [("turret", "priority")]


def test_min_hold_blocks_switch() -> None:
    engine = make_engine()
    engine.observe(state_on_foot(), 1, at(0))  # on_foot min_hold 1500
    assert engine.observe(state_ship_flight(), 2, at(500)) == []  # debounce 开始
    assert engine.observe(state_ship_flight(), 3, at(1000)) == []  # 防抖已满但 min_hold 未满
    events = engine.observe(state_ship_flight(), 4, at(1500))
    assert [(e.context_id, e.reason) for e in events] == [("ship_flight", "priority")]


def test_preempts_min_hold_and_restore() -> None:
    engine = make_engine()
    engine.observe(state_on_foot(), 1, at(0))
    events = engine.observe(
        state_on_foot() | {"game": {"state": "GAME_STATE_IN_GAME", "menu_open": True}},
        2,
        at(100),
    )
    assert [(e.context_id, e.reason) for e in events] == [("menu_loading", "priority")]
    assert engine.suspended_context_ids == ("on_foot",)
    assert engine.observe(state_on_foot(), 3, at(2000)) == []  # on_foot debounce 400
    events = engine.observe(state_on_foot(), 4, at(2400))
    assert [(e.context_id, e.reason, e.previous_context_id) for e in events] == [
        ("on_foot", "restored", "menu_loading")
    ]
    assert not engine.suspended_context_ids


def test_turret_restores_previous_context() -> None:
    engine = make_engine()
    engine.observe(state_on_foot(), 1, at(0))
    assert engine.observe(state_turret(), 2, at(1500)) == []
    events = engine.observe(state_turret(), 3, at(1900))
    assert [(e.context_id, e.reason) for e in events] == [("turret", "priority")]
    assert engine.observe(state_on_foot(), 4, at(2000)) == []
    # turret 的 min_hold 1500 到 3400；on_foot 防抖 400 早已满足
    assert engine.observe(state_on_foot(), 5, at(3399)) == []
    events = engine.observe(state_on_foot(), 6, at(3400))
    assert [(e.context_id, e.reason) for e in events] == [("on_foot", "restored")]


def test_no_candidate_keeps_current() -> None:
    engine = make_engine()
    engine.observe(state_ship_flight(), 1, at(0))
    assert engine.observe({}, 2, at(1000)) == []
    assert engine.observe({"game": {"state": "GAME_STATE_IN_GAME"}}, 3, at(5000)) == []
    assert engine.current_context_id == "ship_flight"


def test_reconnect_resets_and_initial() -> None:
    engine = make_engine("conn-1")
    first = engine.observe(state_on_foot(), 1, at(0))[0]
    assert first.game_connection_id == "conn-1"
    engine.connection_closed()
    assert engine.current_context_id is None
    engine.connection_opened("conn-2")
    events = engine.observe(state_ship_flight(), 1, at(10000))
    assert len(events) == 1
    msg = events[0].to_message()
    assert msg["reason"] == "initial"
    assert msg["game_connection_id"] == "conn-2"
    assert "previous_context_id" not in msg
    validate_message(msg)


def test_replay_for_subscriber() -> None:
    engine = make_engine()
    assert engine.replay_for_subscriber(1, at(0)) is None
    engine.observe(state_on_foot(), 1, at(0))
    replay = engine.replay_for_subscriber(7, at(100))
    assert replay is not None
    validate_message(replay)
    assert replay["context_id"] == "on_foot"
    assert replay["reason"] == "initial"
    assert replay["state_version"] == 7
    assert "previous_context_id" not in replay


def test_observe_requires_connection() -> None:
    engine = ContextEngine(builtin_context_rules())
    with pytest.raises(RuntimeError):
        engine.observe(state_on_foot(), 1, T0)
    with pytest.raises(ValueError):
        engine.connection_opened("")


def test_observe_validates_arguments() -> None:
    engine = make_engine()
    with pytest.raises(TypeError):
        engine.observe([], 1, T0)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        engine.observe(state_on_foot(), -1, T0)
    with pytest.raises(ValueError):
        engine.observe(state_on_foot(), 1, datetime(2026, 12, 27))


def test_custom_context_rules_work_alongside_builtin() -> None:
    def docking(state: Mapping[str, Any]) -> bool:
        custom = state.get("custom")
        return isinstance(custom, Mapping) and custom.get("docking") is True

    engine = ContextEngine(
        [
            *builtin_context_rules(),
            ContextRule("docking", 75, docking, enter_debounce_ms=200, min_hold_ms=300),
        ],
        connection_id="conn-custom",
    )
    engine.observe(state_ship_flight(), 1, at(0))
    state = state_ship_flight() | {"custom": {"docking": True}}
    assert engine.observe(state, 2, at(1500)) == []
    events = engine.observe(state, 3, at(1700))
    assert [(e.context_id, e.reason, e.priority) for e in events] == [("docking", "priority", 75)]

    def custom2(state: Mapping[str, Any]) -> bool:
        custom = state.get("custom")
        return isinstance(custom, Mapping) and custom.get("phase") == "warp"

    engine.register(ContextRule("custom_phase_2", 90, custom2, preempts_min_hold=True))
    state2 = state_ship_flight() | {"custom": {"phase": "warp"}}
    events = engine.observe(state2, 4, at(1700))
    assert [(e.context_id, e.reason) for e in events] == [("custom_phase_2", "priority")]
    validate_message(events[0].to_message())


def test_rule_validation_and_replace() -> None:
    with pytest.raises(ValueError):
        ContextRule("Bad Id", 10, lambda _state: False)
    with pytest.raises(ValueError):
        ContextRule("ok_id", 101, lambda _state: False)
    with pytest.raises(ValueError):
        ContextRule("ok_id", 10, lambda _state: False, enter_debounce_ms=-1)
    with pytest.raises(TypeError):
        ContextRule("ok_id", 10, None)  # type: ignore[arg-type]
    engine = ContextEngine([ContextRule("alpha", 10, lambda _state: True)])
    with pytest.raises(ValueError):
        engine.register(ContextRule("alpha", 20, lambda _state: True))
    with pytest.raises(TypeError):
        engine.register("alpha")  # type: ignore[arg-type]
    engine.register(ContextRule("alpha", 20, lambda _state: False), replace=True)
    assert engine.rules[0].priority == 20
    assert engine.current_context_id is None


def test_context_modules_do_not_reference_action_chain() -> None:
    server_dir = Path(__file__).resolve().parent.parent / "server" / "src" / "sc_remote"
    forbidden = {"actions", "sc_remote.actions", ".actions"}
    for name in ("context.py", "context_rules.py"):
        source = (server_dir / name).read_text(encoding="utf-8")
        tree = ast.parse(source)
        for node in ast.walk(tree):
            if isinstance(node, ast.ImportFrom):
                assert node.module not in forbidden, f"{name} 不得引用动作链路"
            if isinstance(node, ast.Import):
                for alias in node.names:
                    assert alias.name not in forbidden, f"{name} 不得引用动作链路"
        assert "ActionGuard" not in source
