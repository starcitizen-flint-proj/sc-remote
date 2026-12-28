from __future__ import annotations

import copy
import math
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from sc_remote.contracts import load_example, validate_message
from sc_remote.normalize import (
    NormalizationError,
    Normalizer,
    diff_state,
    frame_identity,
    normalize_frame_events,
    normalize_sections,
    run_source,
)
from sc_remote.telemetry import (
    ConnectionClosed,
    ConnectionOpened,
    FrameReceived,
    JsonlReplaySource,
    MockTelemetrySource,
    SourceEvent,
)

R = Path(__file__).resolve().parents[1]
FRAMES_PATH = R / "contracts" / "v2" / "examples" / "source-frames.jsonl"
T0 = datetime(2026, 12, 20, tzinfo=UTC)


def _mock_from_replay(path: Path) -> MockTelemetrySource:
    events = list(JsonlReplaySource(path))
    normalized = [copy.deepcopy(event) for event in events]
    return MockTelemetrySource(normalized)


def _frame(sequence: str, game_time: str = "1766188800000", **extra: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "header": {"sequence": sequence, "game_time_unix_ms": game_time},
        "game": {"state": "GAME_STATE_IN_GAME", "menu_open": False},
    }
    payload.update(extra)
    return payload


def test_mock_and_replay_produce_identical_messages_and_final_state() -> None:
    expected = load_example("phase0-expected.json")
    replay_messages, replay_final = run_source(JsonlReplaySource(FRAMES_PATH))
    mock_messages, mock_final = run_source(_mock_from_replay(FRAMES_PATH))

    assert replay_messages == expected["messages"]
    assert replay_final == expected["final_state"]
    assert mock_messages == replay_messages
    assert mock_final == replay_final
    for message in replay_messages:
        validate_message(message)


def test_proto_defaults_apply_only_without_presence_and_sections_clear() -> None:
    # 无 presence 字段补协议默认值；有 presence 的 optional/消息字段保持缺失。
    assert normalize_sections({"game": {"state": "GAME_STATE_IN_GAME", "menu_open": False}}) == {
        "game": {"state": "GAME_STATE_IN_GAME", "menu_open": False, "game_mode": ""}
    }
    assert normalize_sections({"game": {}}) == {
        "game": {
            "state": "GAME_STATE_UNSPECIFIED",
            "menu_open": False,
            "game_mode": "",
        }
    }

    normalized = normalize_sections(
        {
            "vehicle": {"state": {"name": "A", "flight": {"instruments": {"speed": 1.0}}}},
        }
    )
    vehicle = normalized["vehicle"]
    assert vehicle["name"] == "A"
    assert vehicle["type"] == "VEHICLE_TYPE_UNSPECIFIED"
    assert vehicle["lights_enabled"] is False
    assert "manufacturer" not in vehicle
    assert "doors" not in vehicle
    instruments = vehicle["flight"]["instruments"]
    assert instruments["speed"] == 1.0
    assert instruments["vertical_speed_indicator"] == 0
    assert "quantum_fuel" not in instruments
    assert "g_meter" not in instruments
    assert "altitude" not in instruments

    events: list[SourceEvent] = [
        ConnectionOpened("conn-1", T0),
        FrameReceived(
            _frame("1", actor={"vitals": {"health": {"current": 100, "max": 100}}}),
            T0,
        ),
        FrameReceived(_frame("2"), T0 + timedelta(milliseconds=50)),
    ]
    messages, final = run_source(MockTelemetrySource(events))
    assert messages[0]["type"] == "snapshot"
    assert "actor" in messages[0]["state"]
    assert messages[1]["type"] == "delta"
    assert messages[1]["changes"]["actor"] == {"$clear": True}
    assert final is not None and "actor" not in final


def test_duplicate_frame_and_stale_detection_reset_rules() -> None:
    normalizer = Normalizer()
    normalizer.handle(ConnectionOpened("conn-stale", T0))

    def feed(received_at: datetime, frame: dict[str, Any]) -> list[dict[str, Any]]:
        messages = normalizer.handle(FrameReceived(frame, received_at))
        for message in messages:
            validate_message(message)
        return messages

    # 首帧：snapshot
    first = feed(T0, _frame("10"))
    assert first[0]["type"] == "snapshot"
    assert first[0]["state"]["frame"]["duplicate"] is False
    assert first[0]["state"]["frame"]["stale"] is False

    # +4s 重复帧：duplicate 置真，未到 5 秒不 STALE
    delta_dup = feed(T0 + timedelta(seconds=4), _frame("10"))
    assert delta_dup[0]["changes"] == {
        "frame": {
            "received_at": "2026-12-20T00:00:04.000Z",
            "duplicate": True,
        }
    }
    assert normalizer.state is not None
    assert normalizer.state["frame"]["stale"] is False

    # +5s 同一帧持续 5 秒：STALE
    delta_stale = feed(T0 + timedelta(seconds=5), _frame("10"))
    assert delta_stale[0]["changes"] == {
        "frame": {
            "received_at": "2026-12-20T00:00:05.000Z",
            "stale": True,
        }
    }
    assert normalizer.state is not None
    assert normalizer.state["frame"]["stale"] is True

    # 新序列清除重复与 STALE
    feed(T0 + timedelta(seconds=6), _frame("11"))
    assert normalizer.state is not None
    assert normalizer.state["frame"]["duplicate"] is False
    assert normalizer.state["frame"]["stale"] is False

    # 菜单打开时暂停 STALE 统计
    feed(
        T0 + timedelta(seconds=11),
        _frame("12", game={"state": "GAME_STATE_IN_GAME", "menu_open": True}),
    )
    assert normalizer.state is not None
    assert normalizer.state["frame"]["stale"] is False

    # 关闭菜单后重新开始计时，同一身份持续 5 秒后才 STALE
    feed(T0 + timedelta(seconds=12), _frame("13"))
    feed(T0 + timedelta(seconds=16), _frame("13"))
    assert normalizer.state is not None
    assert normalizer.state["frame"]["stale"] is False
    feed(T0 + timedelta(seconds=17), _frame("13"))
    assert normalizer.state is not None
    assert normalizer.state["frame"]["stale"] is True


def test_hash_identity_fallback_ignores_game_debug() -> None:
    frame_a = {"game": {"state": "GAME_STATE_IN_GAME", "debug": {"fps": 30}}}
    frame_b = {"game": {"state": "GAME_STATE_IN_GAME", "debug": {"fps": 60}}}
    frame_c = {"game": {"state": "GAME_STATE_IN_GAME", "menu_open": True}}
    id_a, seq_a, time_a = frame_identity(frame_a)
    id_b, _, _ = frame_identity(frame_b)
    id_c, _, _ = frame_identity(frame_c)
    assert id_a.startswith("hash:")
    assert id_a == id_b
    assert id_a != id_c
    assert seq_a is None and time_a is None


def test_header_sequence_is_decimal_string_and_validates_range() -> None:
    identity, sequence, game_time = frame_identity(
        {"header": {"sequence": 42, "game_time_unix_ms": "1766188800000"}}
    )
    assert identity == "seq:42"
    assert sequence == "42"
    assert game_time == "1766188800000"
    with pytest.raises(NormalizationError):
        frame_identity({"header": {"sequence": -1}})
    with pytest.raises(NormalizationError):
        frame_identity({"header": {"sequence": "abc"}})
    with pytest.raises(NormalizationError):
        frame_identity({"header": {"sequence": True}})
    with pytest.raises(NormalizationError):
        frame_identity({"header": {"sequence": "1", "game_time_unix_ms": 2**64}})


def test_signed_game_clock_and_unsigned_sequence_roundtrip() -> None:
    normalizer = Normalizer()
    normalizer.handle(ConnectionOpened("conn-clock", T0))
    for i, clock in enumerate([-(2**63), "-1", 0, str(2**63 - 1)]):
        frame = {"header": {"sequence": 2**64 - 4 + i, "game_time_unix_ms": clock}}
        (message,) = normalizer.handle(FrameReceived(frame, T0))
        validate_message(message)
        state = normalizer.state
        assert state is not None
        assert state["frame"]["sequence"] == str(2**64 - 4 + i)
        assert state["frame"]["game_time_unix_ms"] == str(clock)

    assert frame_identity({"header": {"game_time_unix_ms": -1}})[1:] == (None, "-1")
    for invalid in (2**63, str(-(2**63) - 1), True, "+1", "1\n", "-"):
        with pytest.raises(NormalizationError, match="game_time_unix_ms"):
            frame_identity({"header": {"sequence": 1, "game_time_unix_ms": invalid}})
    with pytest.raises(NormalizationError, match="sequence"):
        frame_identity({"header": {"sequence": str(2**64)}})


def test_normalization_rejects_invalid_shapes_and_non_finite_numbers() -> None:
    with pytest.raises(NormalizationError):
        normalize_sections({"game": []})
    with pytest.raises(NormalizationError):
        normalize_sections({"game": {"menu_open": 1}})
    with pytest.raises(NormalizationError):
        normalize_sections({"game": {"state": True}})
    with pytest.raises(NormalizationError):
        normalize_sections({"vehicle": {"state": {"flight": {"instruments": {"speed": math.nan}}}}})
    with pytest.raises(NormalizationError):
        normalize_sections({"actor": {"vitals": {"health": {"current": math.inf}}}})
    with pytest.raises(NormalizationError):
        normalize_sections({"vehicle": {"state": {"name": 123}}})
    with pytest.raises(NormalizationError):
        normalize_sections({"vehicle": {"state": {"flight": {"instruments": {"boost": []}}}}})
    with pytest.raises(NormalizationError):
        normalize_sections({"actor": {"vitals": {"health": []}}})


def test_unknown_enum_integers_are_preserved() -> None:
    normalized = normalize_sections({"game": {"state": 99}, "vehicle": {"state": {"type": 42}}})
    assert normalized["game"]["state"] == 99
    assert normalized["vehicle"]["type"] == 42


def test_scene_fields_normalize_and_omit_missing_values() -> None:
    normalized = normalize_sections(
        {
            "vehicle": {
                "state": {
                    "name": "RSI Aurora Mk I MR",
                    "class_name": "RSI_Aurora_MR",
                    "manufacturer": "Roberts Space Industries",
                    "master_mode": {"mode": "VEHICLE_MASTER_MODE_NAVIGATION", "spooled": True},
                    "quantum_travel": {
                        "state": "QUANTUM_TRAVEL_STATE_TRAVELING",
                        "spool_ratio": 1.0,
                        "calibration_ratio": 1.0,
                        "destination": {"id": "stanton1_area18", "display_name": "Area18"},
                        "eta_seconds": 45.5,
                        "remaining_distance_m": 1200000.0,
                    },
                }
            },
            "actor": {
                "state": {
                    "locomotion": "ACTOR_LOCOMOTION_STATE_SEATED",
                    "operator_mode": "ACTOR_OPERATOR_MODE_FLIGHT",
                }
            },
            "turret": {"light_amplification": True},
        }
    )
    vehicle = normalized["vehicle"]
    assert vehicle["name"] == "RSI Aurora Mk I MR"
    assert vehicle["class_name"] == "RSI_Aurora_MR"
    assert vehicle["manufacturer"] == "Roberts Space Industries"
    assert vehicle["type"] == "VEHICLE_TYPE_UNSPECIFIED"
    assert vehicle["lights_enabled"] is False
    assert "shields" not in vehicle and "power" not in vehicle
    assert vehicle["master_mode"] == {
        "mode": "VEHICLE_MASTER_MODE_NAVIGATION",
        "spooled": True,
    }
    assert vehicle["quantum_travel"] == {
        "state": "QUANTUM_TRAVEL_STATE_TRAVELING",
        "spool_ratio": 1.0,
        "calibration_ratio": 1.0,
        "destination": {"id": "stanton1_area18", "display_name": "Area18"},
        "eta_seconds": 45.5,
        "remaining_distance_m": 1200000.0,
    }
    actor_state = normalized["actor"]["state"]
    assert actor_state == {
        "locomotion": "ACTOR_LOCOMOTION_STATE_SEATED",
        "crew_role": "ACTOR_CREW_ROLE_UNSPECIFIED",
        "seat_name": "",
        "uec_balance": "0",
        "operator_mode": "ACTOR_OPERATOR_MODE_FLIGHT",
        "crime_stat": 0,
        "player_name": "",
    }
    assert normalized["turret"] == {"light_amplification": True}

    # manufacturer 空串按无厂商省略；空对象按描述符补无 presence 字段默认值
    no_manufacturer = normalize_sections(
        {"vehicle": {"state": {"manufacturer": "", "master_mode": {}, "quantum_travel": {}}}}
    )
    vehicle = no_manufacturer["vehicle"]
    assert "manufacturer" not in vehicle
    assert vehicle["master_mode"] == {"mode": "VEHICLE_MASTER_MODE_UNSPECIFIED", "spooled": False}
    assert vehicle["quantum_travel"] == {
        "state": "QUANTUM_TRAVEL_STATE_UNSPECIFIED",
        "spool_ratio": 0,
        "calibration_ratio": 0,
    }
    on_foot = normalize_sections({"actor": {"state": {"locomotion": "ACTOR_LOCOMOTION_STATE_EVA"}}})
    assert on_foot["actor"]["state"]["locomotion"] == "ACTOR_LOCOMOTION_STATE_EVA"
    assert normalize_sections({"turret": {}}) == {"turret": {"light_amplification": False}}
    partial = normalize_sections(
        {"vehicle": {"state": {"quantum_travel": {"state": "QUANTUM_TRAVEL_STATE_IDLE"}}}}
    )
    assert partial["vehicle"]["quantum_travel"] == {
        "state": "QUANTUM_TRAVEL_STATE_IDLE",
        "spool_ratio": 0,
        "calibration_ratio": 0,
    }

    # 未知枚举整数原样保留
    unknown = normalize_sections(
        {
            "vehicle": {
                "state": {
                    "master_mode": {"mode": 42},
                    "quantum_travel": {"state": 7},
                }
            },
            "actor": {"state": {"locomotion": 99, "operator_mode": 123}},
        }
    )
    assert unknown["vehicle"]["master_mode"] == {"mode": 42, "spooled": False}
    assert unknown["vehicle"]["quantum_travel"]["state"] == 7
    assert unknown["actor"]["state"]["locomotion"] == 99
    assert unknown["actor"]["state"]["operator_mode"] == 123


def test_scene_fields_deltas_and_clear_semantics() -> None:
    normalizer = Normalizer()
    normalizer.handle(ConnectionOpened("conn-scene", T0))

    def feed(sequence: str, received_at: datetime, **extra: Any) -> list[dict[str, Any]]:
        messages = normalizer.handle(FrameReceived(_frame(sequence, **extra), received_at))
        for message in messages:
            validate_message(message)
        return messages

    first = feed(
        "1",
        T0,
        vehicle={
            "state": {
                "manufacturer": "Roberts Space Industries",
                "master_mode": {"mode": "VEHICLE_MASTER_MODE_SCM", "spooled": False},
                "quantum_travel": {
                    "state": "QUANTUM_TRAVEL_STATE_TRAVELING",
                    "spool_ratio": 1.0,
                    "calibration_ratio": 1.0,
                    "destination": {"id": "stanton1_area18", "display_name": "Area18"},
                    "eta_seconds": 45.5,
                    "remaining_distance_m": 1200000.0,
                },
            }
        },
        actor={
            "state": {
                "locomotion": "ACTOR_LOCOMOTION_STATE_SEATED",
                "operator_mode": "ACTOR_OPERATOR_MODE_FLIGHT",
            }
        },
        turret={"light_amplification": True},
    )
    assert first[0]["type"] == "snapshot"
    assert first[0]["state"]["vehicle"]["manufacturer"] == "Roberts Space Industries"
    assert first[0]["state"]["turret"] == {"light_amplification": True}

    # 字段消失、空串与可选子字段清除
    second = feed(
        "2",
        T0 + timedelta(milliseconds=50),
        vehicle={
            "state": {
                "manufacturer": "",
                "quantum_travel": {
                    "state": "QUANTUM_TRAVEL_STATE_COOLDOWN",
                    "spool_ratio": 0.0,
                    "calibration_ratio": 0.0,
                },
            }
        },
        actor={"state": {"locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT"}},
    )
    assert second[0]["type"] == "delta"
    changes = second[0]["changes"]
    assert changes["vehicle"]["manufacturer"] == {"$clear": True}
    assert changes["vehicle"]["master_mode"] == {"$clear": True}
    assert changes["vehicle"]["quantum_travel"] == {
        "state": "QUANTUM_TRAVEL_STATE_COOLDOWN",
        "spool_ratio": 0,
        "calibration_ratio": 0,
        "destination": {"$clear": True},
        "eta_seconds": {"$clear": True},
        "remaining_distance_m": {"$clear": True},
    }
    assert changes["actor"]["state"] == {
        "locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT",
        "operator_mode": {"$clear": True},
    }
    assert changes["turret"] == {"$clear": True}
    final = normalizer.state
    assert final is not None
    assert "manufacturer" not in final["vehicle"]
    assert "master_mode" not in final["vehicle"]
    assert "turret" not in final
    assert "operator_mode" not in final["actor"]["state"]


def test_localized_display_text_changes_are_plain_deltas() -> None:
    normalizer = Normalizer()
    normalizer.handle(ConnectionOpened("conn-i18n", T0))
    common: dict[str, Any] = {
        "vehicle": {
            "state": {
                "manufacturer": "Roberts Space Industries",
                "quantum_travel": {
                    "state": "QUANTUM_TRAVEL_STATE_ALIGNING",
                    "destination": {"id": "stanton1_area18", "display_name": "Area18"},
                },
            }
        }
    }
    first = normalizer.handle(FrameReceived(_frame("1", **common), T0))
    validate_message(first[0])

    changed = copy.deepcopy(common)
    changed["vehicle"]["state"]["manufacturer"] = "罗伯特空间工业"
    changed["vehicle"]["state"]["quantum_travel"]["destination"]["display_name"] = "18区"
    second = normalizer.handle(
        FrameReceived(_frame("2", **changed), T0 + timedelta(milliseconds=50))
    )
    validate_message(second[0])
    changes = second[0]["changes"]["vehicle"]
    assert changes["manufacturer"] == "罗伯特空间工业"
    assert changes["quantum_travel"] == {"destination": {"display_name": "18区"}}


def test_scene_fields_reject_invalid_shapes() -> None:
    invalid_shapes: list[dict[str, Any]] = [
        {"vehicle": {"state": {"manufacturer": 123}}},
        {"vehicle": {"state": {"master_mode": []}}},
        {"vehicle": {"state": {"master_mode": {"mode": True}}}},
        {"vehicle": {"state": {"master_mode": {"spooled": 1}}}},
        {"vehicle": {"state": {"quantum_travel": []}}},
        {"vehicle": {"state": {"quantum_travel": {"state": []}}}},
        {"vehicle": {"state": {"quantum_travel": {"spool_ratio": math.nan}}}},
        {"vehicle": {"state": {"quantum_travel": {"eta_seconds": math.inf}}}},
        {"vehicle": {"state": {"quantum_travel": {"destination": []}}}},
        {"vehicle": {"state": {"quantum_travel": {"destination": {"id": 1}}}}},
        {"actor": {"state": {"locomotion": True}}},
        {"actor": {"state": {"operator_mode": []}}},
        {"turret": []},
        {"turret": {"light_amplification": 1}},
    ]
    for payload in invalid_shapes:
        with pytest.raises(NormalizationError):
            normalize_sections(payload)


def test_normalizer_errors_on_frame_without_connection_and_accepts_close() -> None:
    normalizer = Normalizer()
    with pytest.raises(NormalizationError):
        normalizer.handle(FrameReceived(_frame("1"), T0))

    normalizer.handle(ConnectionOpened("conn-1", T0))
    normalizer.handle(FrameReceived(_frame("1"), T0))
    normalizer.handle(ConnectionClosed("conn-1", T0 + timedelta(seconds=1)))
    with pytest.raises(NormalizationError):
        normalizer.handle(FrameReceived(_frame("2"), T0 + timedelta(seconds=2)))
    # 关闭后仍保留最终状态供快照/断言读取
    assert normalizer.state is not None
    assert normalizer.connection_id is None


def test_new_connection_resets_version_and_snapshot() -> None:
    normalizer = Normalizer()
    normalizer.handle(ConnectionOpened("conn-1", T0))
    first = normalizer.handle(FrameReceived(_frame("1"), T0))
    assert first[0]["type"] == "snapshot" and first[0]["state_version"] == 1
    normalizer.handle(ConnectionOpened("conn-2", T0 + timedelta(seconds=1)))
    second = normalizer.handle(FrameReceived(_frame("1"), T0 + timedelta(seconds=1)))
    assert second[0]["type"] == "snapshot"
    assert second[0]["game_connection_id"] == "conn-2"
    assert second[0]["state_version"] == 1
    assert normalizer.state_version == 1


def test_unchanged_frame_produces_no_message() -> None:
    normalizer = Normalizer()
    normalizer.handle(ConnectionOpened("conn-1", T0))
    normalizer.handle(FrameReceived(_frame("1"), T0))
    # 第二帧同一身份：duplicate 标志翻转，仍产生增量
    second = normalizer.handle(FrameReceived(_frame("1"), T0))
    assert second[0]["changes"] == {"frame": {"duplicate": True}}
    # 第三帧与第二帧完全一致：状态无变化，不产生消息也不递增版本
    version = normalizer.state_version
    assert normalizer.handle(FrameReceived(_frame("1"), T0)) == []
    assert normalizer.state_version == version


def test_diff_state_handles_nested_set_clear_and_array_replace() -> None:
    old = {"a": {"b": 1, "c": 2}, "d": [1, 2], "e": "x"}
    new = {"a": {"b": 1, "c": 3, "f": {"g": 4}}, "d": [1], "h": True}
    changes = diff_state(old, new)
    assert changes == {
        "a": {"c": 3, "f": {"g": 4}},
        "d": [1],
        "e": {"$clear": True},
        "h": True,
    }
    assert diff_state(old, copy.deepcopy(old)) == {}
    # bool 与数字不混淆
    assert diff_state({"x": 1}, {"x": True}) == {"x": True}
    assert diff_state({"x": [1, True]}, {"x": [1, 1]}) == {"x": [1, 1]}


def test_tracked_contract_details_cache_pending_and_clear() -> None:
    normalizer = Normalizer()
    normalizer.handle(ConnectionOpened("conn-contract", T0))
    base_actor = {"vitals": {"health": {"current": 100, "max": 100}, "heart_rate": 70}}

    def contract_frame(
        sequence: str,
        *,
        actor_extra: dict[str, Any],
    ) -> dict[str, Any]:
        actor = copy.deepcopy(base_actor)
        actor.update(actor_extra)
        return _frame(sequence, actor=actor)

    def feed(
        sequence: str, received_at: datetime, actor_extra: dict[str, Any]
    ) -> list[dict[str, Any]]:
        messages = normalizer.handle(
            FrameReceived(contract_frame(sequence, actor_extra=actor_extra), received_at)
        )
        for message in messages:
            validate_message(message)
        return messages

    details_v1 = {
        "contract_id": "contract-1",
        "title": "Deliver cargo",
        "giver_name": "Tadeo",
        "current_objective": {"text": "Deliver 1/3 boxes"},
        "objectives_completed": 1,
        "objectives_total": 3,
        "ends_at_unix_ms": 1766188800000,
    }
    first = feed(
        "1",
        T0,
        {"state": {"tracked_contract": {"revision": 1, "details": details_v1}}},
    )
    assert first[0]["type"] == "snapshot"
    assert first[0]["state"]["actor"]["state"]["tracked_contract"] == {
        "revision": 1,
        "details_revision": 1,
        "pending": False,
        "details": {
            "contract_id": "contract-1",
            "title": "Deliver cargo",
            "giver_name": "Tadeo",
            "current_objective": {"text": "Deliver 1/3 boxes"},
            "objectives_completed": 1,
            "objectives_total": 3,
            "ends_at_unix_ms": "1766188800000",
        },
    }

    # 同一 revision 后续帧不带 details：沿用缓存详情，不标记 pending
    feed(
        "2",
        T0 + timedelta(milliseconds=50),
        {"state": {"tracked_contract": {"revision": 1}}},
    )
    state = normalizer.state
    assert state is not None
    tracked = state["actor"]["state"]["tracked_contract"]
    assert tracked["pending"] is False
    assert tracked["details_revision"] == 1
    assert tracked["details"]["title"] == "Deliver cargo"

    # 新 revision 详情迟到：保留旧详情但标记 pending，并保留旧详情对应 revision
    delta_pending = feed(
        "3",
        T0 + timedelta(milliseconds=100),
        {"state": {"tracked_contract": {"revision": 2}}},
    )
    assert delta_pending[0]["type"] == "delta"
    state = normalizer.state
    assert state is not None
    tracked = state["actor"]["state"]["tracked_contract"]
    assert tracked["revision"] == 2
    assert tracked["pending"] is True
    assert tracked["details_revision"] == 1
    assert tracked["details"]["title"] == "Deliver cargo"

    # 详情到达：更新详情并清除 pending
    delta_arrived = feed(
        "4",
        T0 + timedelta(milliseconds=150),
        {
            "state": {
                "tracked_contract": {
                    "revision": 2,
                    "details": {
                        **details_v1,
                        "title": "Deliver cargo v2",
                        "objectives_completed": 2,
                    },
                }
            }
        },
    )
    assert delta_arrived[0]["type"] == "delta"
    state = normalizer.state
    assert state is not None
    tracked = state["actor"]["state"]["tracked_contract"]
    assert tracked["revision"] == 2
    assert tracked["details_revision"] == 2
    assert tracked["pending"] is False
    assert tracked["details"]["title"] == "Deliver cargo v2"
    assert tracked["details"]["objectives_completed"] == 2

    # 取消跟踪：显式清除 actor.state
    cleared = feed("5", T0 + timedelta(milliseconds=200), {})
    assert cleared[0]["type"] == "delta"
    assert cleared[0]["changes"]["actor"]["state"] == {"$clear": True}
    state = normalizer.state
    assert state is not None
    assert "state" not in state["actor"]


def test_tracked_contract_initial_missing_details_then_arrives() -> None:
    normalizer = Normalizer()
    normalizer.handle(ConnectionOpened("conn-contract-2", T0))
    first = normalizer.handle(
        FrameReceived(
            _frame(
                "10",
                actor={"state": {"tracked_contract": {"revision": 7}}},
            ),
            T0,
        )
    )
    validate_message(first[0])
    tracked = first[0]["state"]["actor"]["state"]["tracked_contract"]
    assert tracked == {"revision": 7, "pending": True}
    assert "details" not in tracked

    second = normalizer.handle(
        FrameReceived(
            _frame(
                "11",
                actor={
                    "state": {
                        "tracked_contract": {
                            "revision": 7,
                            "details": {"title": "Late details"},
                        }
                    }
                },
            ),
            T0 + timedelta(milliseconds=50),
        )
    )
    validate_message(second[0])
    state = normalizer.state
    assert state is not None
    tracked = state["actor"]["state"]["tracked_contract"]
    assert tracked["revision"] == 7
    assert tracked["pending"] is False
    assert tracked["details_revision"] == 7
    assert tracked["details"] == {
        "contract_id": "",
        "title": "Late details",
        "giver_name": "",
        "objectives_completed": 0,
        "objectives_total": 0,
    }


def test_tracked_contract_rejects_invalid_values() -> None:
    with pytest.raises(NormalizationError):
        normalize_sections({"actor": {"state": {"tracked_contract": {"revision": -1}}}})
    with pytest.raises(NormalizationError):
        normalize_sections({"actor": {"state": {"tracked_contract": {"revision": 2**32}}}})
    with pytest.raises(NormalizationError):
        normalize_sections({"actor": {"state": {"tracked_contract": {"revision": "1"}}}})
    with pytest.raises(NormalizationError):
        normalize_sections({"actor": {"state": {"tracked_contract": []}}})
    with pytest.raises(NormalizationError):
        normalize_sections(
            {
                "actor": {
                    "state": {
                        "tracked_contract": {"revision": 1, "details": {"objectives_total": -1}}
                    }
                }
            }
        )
    with pytest.raises(NormalizationError):
        normalize_sections(
            {
                "actor": {
                    "state": {
                        "tracked_contract": {"revision": 1, "details": {"ends_at_unix_ms": "bad"}}
                    }
                }
            }
        )
    with pytest.raises(NormalizationError):
        normalize_sections(
            {"actor": {"state": {"tracked_contract": {"revision": 1, "details": []}}}}
        )


def test_v2_generic_projection_covers_vehicle_weapons_actor_and_debug() -> None:
    normalized = normalize_sections(
        {
            "game": {
                "state": "GAME_STATE_IN_GAME",
                "menu_open": False,
                "game_mode": "SC_Default",
                "debug": {
                    "fps": 60.0,
                    "frame_time_ms": 16.6,
                    "main_thread_ms": 8.1,
                    "render_thread_ms": 5.2,
                    "gpu_ms": 9.5,
                    "vram": {"used_mb": 4096, "budget_mb": 8192},
                    "network": {
                        "ping_ms": 32.5,
                        "packet_loss_percent": 0.0,
                        "bits_per_second_in": 12000,
                        "bits_per_second_out": 8000,
                    },
                    "server": {
                        "fps": 30.0,
                        "min_frame_time_ms": 20.0,
                        "max_frame_time_ms": 45.0,
                        "hitch_count": 1,
                    },
                    "universe_time_unix_ms": 1766188800000,
                    "shard_id": "shard-demo",
                },
            },
            "vehicle": {
                "state": {
                    "name": "RSI Aurora",
                    "class_name": "RSI_Aurora",
                    "manufacturer": "Roberts Space Industries",
                    "type": "VEHICLE_TYPE_SPACESHIP",
                    "lights_enabled": True,
                    "doors": {
                        "open_state": "DOOR_OPEN_STATE_CLOSED",
                        "lock_state": "DOOR_LOCK_STATE_UNLOCKED",
                    },
                    "annunciators": {"pwr": "ANNUNCIATOR_STATE_NOMINAL"},
                    "flight": {
                        "state": {"is_landed": False},
                        "settings": {"ifcs_coupled": {"enabled": True, "active": True}},
                        "instruments": {"speed": 12.5, "g_meter": {"current": 1.1, "max": 2.2}},
                    },
                    "power": {"engines": True},
                    "shields": {"level": 0.8, "faces": [0.9, 0.7, 0.8, 0.8]},
                    "master_mode": {"mode": "VEHICLE_MASTER_MODE_SCM", "spooled": True},
                }
            },
            "actor": {
                "vitals": {
                    "health": {"current": 100.0, "max": 100.0},
                    "oxygen": {"current": 95.0, "max": 100.0},
                    "heart_rate": 72.0,
                },
                "state": {
                    "locomotion": "ACTOR_LOCOMOTION_STATE_SEATED",
                    "crew_role": "ACTOR_CREW_ROLE_PILOT",
                    "seat_name": "Pilot",
                    "uec_balance": 5000,
                    "operator_mode": "ACTOR_OPERATOR_MODE_FLIGHT",
                    "location": {
                        "hierarchy": [
                            {"id": "stanton", "display_name": "Stanton"},
                        ],
                        "armistice_zone": False,
                    },
                    "crime_stat": 0,
                    "player_name": "Demo",
                },
                "environment": {
                    "external_temperature": -42.0,
                    "ambient_radiation_rate": 0.0,
                    "breathable_atmosphere": False,
                },
            },
            "weapons": {
                "settings": {"gimbals_locked": False},
                "preset_index": 0,
                "preset_name": "All Weapons",
                "weapons": [
                    {
                        "name": "CF-227",
                        "is_powered": True,
                        "ready_to_fire": True,
                        "contained_in_preset": True,
                    }
                ],
                "countermeasures": [
                    {"type": "COUNTERMEASURE_TYPE_DECOY", "amount": 60},
                ],
            },
            "force_feedback": {"gunfire": 0.5, "stick_shaker": 0.0},
        }
    )
    debug = normalized["game"]["debug"]
    assert debug["universe_time_unix_ms"] == "1766188800000"
    assert debug["gpu_ms"] == 9.5
    assert "shard_name" not in debug
    vehicle = normalized["vehicle"]
    assert vehicle["lights_enabled"] is True
    assert vehicle["doors"] == {
        "open_state": "DOOR_OPEN_STATE_CLOSED",
        "lock_state": "DOOR_LOCK_STATE_UNLOCKED",
    }
    assert vehicle["annunciators"]["wpn"] == "ANNUNCIATOR_STATE_UNSPECIFIED"
    assert vehicle["shields"] == {"level": 0.8, "faces": [0.9, 0.7, 0.8, 0.8]}
    assert vehicle["power"]["engines"] is True
    assert vehicle["power"]["weapons"] is False
    assert vehicle["flight"]["settings"]["ifcs_coupled"] == {"enabled": True, "active": True}
    assert vehicle["flight"]["settings"]["flight_light_amplification"] is False
    assert vehicle["flight"]["instruments"]["g_meter"] == {"current": 1.1, "max": 2.2}
    assert vehicle["flight"]["instruments"]["vertical_speed_indicator"] == 0
    actor_state = normalized["actor"]["state"]
    assert actor_state["uec_balance"] == "5000"
    assert actor_state["location"] == {
        "hierarchy": [{"id": "stanton", "display_name": "Stanton"}],
        "armistice_zone": False,
    }
    assert normalized["actor"]["vitals"]["oxygen"] == {"current": 95.0, "max": 100.0}
    assert normalized["actor"]["environment"]["breathable_atmosphere"] is False
    weapons = normalized["weapons"]
    assert weapons["weapons"][0]["name"] == "CF-227"
    assert weapons["countermeasures"] == [{"type": "COUNTERMEASURE_TYPE_DECOY", "amount": 60}]
    assert weapons["settings"]["magnified_ui"] is False
    assert normalized["force_feedback"]["gunfire"] == 0.5
    assert "linear" not in normalized["force_feedback"]


def test_arrays_replace_whole_and_presence_fields_clear() -> None:
    normalizer = Normalizer()
    normalizer.handle(ConnectionOpened("conn-arrays", T0))

    def feed(sequence: str, received_at: datetime, **extra: Any) -> list[dict[str, Any]]:
        messages = normalizer.handle(FrameReceived(_frame(sequence, **extra), received_at))
        for message in messages:
            validate_message(message)
        return messages

    first = feed(
        "1",
        T0,
        vehicle={
            "state": {
                "shields": {"level": 1.0, "faces": [1.0, 1.0, 1.0, 1.0]},
                "doors": {"open_state": "DOOR_OPEN_STATE_CLOSED"},
            }
        },
        weapons={
            "weapons": [
                {"name": "A", "is_powered": True, "ready_to_fire": True},
                {"name": "B", "is_powered": True, "ready_to_fire": True},
            ],
            "countermeasures": [{"type": "COUNTERMEASURE_TYPE_DECOY", "amount": 60}],
        },
    )
    snapshot = first[0]["state"]
    assert snapshot["vehicle"]["shields"]["faces"] == [1.0, 1.0, 1.0, 1.0]
    assert snapshot["vehicle"]["doors"] == {
        "open_state": "DOOR_OPEN_STATE_CLOSED",
        "lock_state": "DOOR_LOCK_STATE_UNSPECIFIED",
    }
    assert snapshot["weapons"]["weapons"][1]["contained_in_preset"] is False
    assert "force_feedback" not in snapshot

    second = feed(
        "2",
        T0 + timedelta(milliseconds=50),
        vehicle={"state": {"shields": {"level": 0.5, "faces": [0.5, 0.25]}}},
        weapons={
            "weapons": [
                {"name": "A", "is_powered": False, "ready_to_fire": False},
            ],
            "countermeasures": [{"type": "COUNTERMEASURE_TYPE_NOISE", "amount": 10}],
        },
    )
    changes = second[0]["changes"]
    assert changes["vehicle"]["shields"] == {"level": 0.5, "faces": [0.5, 0.25]}
    assert changes["vehicle"]["doors"] == {"$clear": True}
    assert "lights_enabled" not in changes["vehicle"]
    assert "manufacturer" not in changes["vehicle"]
    assert changes["weapons"]["weapons"] == [
        {
            "name": "A",
            "is_powered": False,
            "ready_to_fire": False,
            "contained_in_preset": False,
        }
    ]
    assert changes["weapons"]["countermeasures"] == [
        {"type": "COUNTERMEASURE_TYPE_NOISE", "amount": 10}
    ]
    third = feed(
        "3",
        T0 + timedelta(milliseconds=100),
        vehicle={"state": {"shields": {"level": 0.5, "faces": [0.5, 0.25]}}},
        weapons={
            "weapons": [
                {"name": "A", "is_powered": False, "ready_to_fire": False},
            ],
            "countermeasures": [{"type": "COUNTERMEASURE_TYPE_NOISE", "amount": 10}],
        },
    )
    assert set(third[0]["changes"]) == {"frame"}


def test_events_use_separate_channel_and_skip_duplicate_frames() -> None:
    normalizer = Normalizer()
    normalizer.handle(ConnectionOpened("conn-events", T0))
    frame = _frame(
        "50",
        events={"events": [{"type": "GAME_EVENT_TYPE_ACTOR_ENTER_SEAT"}]},
    )
    first = normalizer.handle(FrameReceived(frame, T0))
    for message in first:
        validate_message(message)
    assert [message["type"] for message in first] == ["snapshot", "game.events"]
    assert "events" not in first[0]["state"]
    event_message = first[1]
    assert event_message == {
        "schema_version": 2,
        "type": "game.events",
        "game_connection_id": "conn-events",
        "state_version": 1,
        "occurred_at": "2026-12-20T00:00:00.000Z",
        "events": [{"type": "GAME_EVENT_TYPE_ACTOR_ENTER_SEAT"}],
    }

    # 同 sequence 重发：跳过离散事件，仅保留重复帧状态增量
    duplicate = normalizer.handle(FrameReceived(frame, T0 + timedelta(milliseconds=50)))
    for message in duplicate:
        validate_message(message)
    assert [message["type"] for message in duplicate] == ["delta"]
    assert duplicate[0]["changes"]["frame"]["duplicate"] is True

    # 新 sequence 的事件：保留未知事件字段并允许未知枚举整数
    next_frame = _frame(
        "51",
        events={"events": [{"type": "GAME_EVENT_TYPE_ACTOR_DEAD", "future": 1}, {"type": 42}]},
    )
    third = normalizer.handle(FrameReceived(next_frame, T0 + timedelta(milliseconds=100)))
    for message in third:
        validate_message(message)
    assert [message["type"] for message in third] == ["delta", "game.events"]
    assert third[1]["events"] == [
        {"type": "GAME_EVENT_TYPE_ACTOR_DEAD", "future": 1},
        {"type": 42},
    ]
    assert third[1]["state_version"] == third[0]["state_version"]

    # 空事件数组不产生事件消息；事件通道不出现在状态树中
    empty = _frame("52", events={"events": []})
    fourth = normalizer.handle(FrameReceived(empty, T0 + timedelta(milliseconds=150)))
    for message in fourth:
        validate_message(message)
    assert [message["type"] for message in fourth] == ["delta"]


def test_unknown_fields_forward_compatible_and_reserved_fields_rejected() -> None:
    normalized = normalize_sections(
        {
            "game": {"state": "GAME_STATE_IN_GAME", "future_game_field": {"x": [1, True]}},
            "future_section": {"nested": "kept"},
            "vehicle": {"state": {"name": "A", "future_vehicle_field": 3}},
        }
    )
    assert normalized["game"]["future_game_field"] == {"x": [1, True]}
    assert normalized["future_section"] == {"nested": "kept"}
    assert normalized["vehicle"]["future_vehicle_field"] == 3

    reserved_payloads: list[dict[str, Any]] = [
        {"future": {"$bad": 1}},
        {"game": {"future": {"$bad": 1}}},
        {"future": [{"$bad": 1}]},
        {"future": None},
        {"future": math.nan},
    ]
    for payload in reserved_payloads:
        with pytest.raises(NormalizationError):
            normalize_sections(payload)


def test_new_field_invalid_shapes_are_rejected() -> None:
    invalid_shapes: list[dict[str, Any]] = [
        {"vehicle": {"state": {"doors": []}}},
        {"vehicle": {"state": {"shields": {"faces": "bad"}}}},
        {"vehicle": {"state": {"shields": {"faces": [True]}}}},
        {"vehicle": {"state": {"power": {"engines": 1}}}},
        {"weapons": {"weapons": [{"name": "A", "is_powered": 1}]}},
        {"weapons": {"countermeasures": [{"type": "COUNTERMEASURE_TYPE_DECOY", "amount": -1}]}},
        {"weapons": {"countermeasures": [{"type": "COUNTERMEASURE_TYPE_DECOY", "amount": 2**32}]}},
        {"actor": {"state": {"uec_balance": 1.5}}},
        {"actor": {"state": {"uec_balance": "1\n"}}},
        {"actor": {"state": {"location": {"hierarchy": {}}}}},
        {"actor": {"vitals": {"oxygen": []}}},
        {"actor": {"environment": {"breathable_atmosphere": "yes"}}},
        {"game": {"debug": {"fps": math.nan}}},
        {"game": {"debug": {"universe_time_unix_ms": "bad"}}},
        {"events": []},
        {"events": {"events": "bad"}},
        {"events": {"events": [{"type": True}]}},
    ]
    for payload in invalid_shapes:
        with pytest.raises(NormalizationError):
            if "events" in payload:
                normalize_frame_events(payload)
            else:
                normalize_sections(payload)
