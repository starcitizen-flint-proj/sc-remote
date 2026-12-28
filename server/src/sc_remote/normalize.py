"""协议帧 → 规范化状态，以及快照/增量生成。"""

from __future__ import annotations

import copy
import hashlib
import json
import math
from collections.abc import Mapping
from datetime import datetime
from typing import Any, TypeGuard

from .integers import MAX_STATE_VERSION, decimal64
from .telemetry import (
    ConnectionClosed,
    ConnectionOpened,
    FrameReceived,
    SourceEvent,
)
from .timestamps import format_timestamp


class NormalizationError(ValueError):
    """协议帧或事件顺序不合法。"""


def _is_mapping(value: Any) -> TypeGuard[Mapping[str, Any]]:
    return isinstance(value, Mapping)


def _clean_number(value: Any, field: str) -> float | int:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise NormalizationError(f"{field} 必须是数字")
    if isinstance(value, float) and not math.isfinite(value):
        raise NormalizationError(f"{field} 必须是有限数字")
    if value == 0:
        return 0
    return value


def _clean_bool(value: Any, field: str) -> bool:
    if not isinstance(value, bool):
        raise NormalizationError(f"{field} 必须是布尔值")
    return value


def _clean_str(value: Any, field: str) -> str:
    if not isinstance(value, str):
        raise NormalizationError(f"{field} 必须是字符串")
    return value


def _clean_enum(value: Any, field: str) -> str | int:
    if isinstance(value, str):
        return value
    if isinstance(value, bool) or not isinstance(value, int):
        raise NormalizationError(f"{field} 必须是枚举字符串或整数")
    return value


def _copy_fields(
    source: Mapping[str, Any],
    target: dict[str, Any],
    cleaners: Mapping[str, Any],
) -> None:
    for key, cleaner in cleaners.items():
        if key in source:
            target[key] = cleaner(source[key], key)


def _normalize_game(frame: Mapping[str, Any]) -> dict[str, Any] | None:
    if "game" not in frame:
        return None
    game = frame["game"]
    if not _is_mapping(game):
        raise NormalizationError("game 必须是对象")
    out: dict[str, Any] = {}
    _copy_fields(
        game,
        out,
        {
            "state": _clean_enum,
            "menu_open": _clean_bool,
            "game_mode": _clean_str,
        },
    )
    return out or None


def _normalize_flight_state(flight_state: Mapping[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    _copy_fields(
        flight_state,
        out,
        {
            "is_landed": _clean_bool,
            "gear": _clean_enum,
            "vtol": _clean_enum,
            "transformation": _clean_enum,
        },
    )
    return out


def _normalize_instruments(instruments: Mapping[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    numeric_fields = (
        "speed",
        "hydrogen_fuel",
        "quantum_fuel",
        "altitude",
        "radar_altitude",
        "vertical_speed_indicator",
        "atmospheric_density",
        "heading",
    )
    for key in numeric_fields:
        if key in instruments:
            out[key] = _clean_number(instruments[key], f"instruments.{key}")
    if "boost" in instruments:
        boost = instruments["boost"]
        if not _is_mapping(boost):
            raise NormalizationError("instruments.boost 必须是对象")
        boost_out: dict[str, Any] = {}
        _copy_fields(
            boost,
            boost_out,
            {
                "engaged": _clean_bool,
                "output": _clean_number,
                "reserves": _clean_number,
                "critical": _clean_bool,
            },
        )
        if boost_out:
            out["boost"] = boost_out
    return out


def _normalize_flight(flight: Mapping[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    if "state" in flight:
        state = flight["state"]
        if not _is_mapping(state):
            raise NormalizationError("flight.state 必须是对象")
        state_out = _normalize_flight_state(state)
        if state_out:
            out["state"] = state_out
    if "instruments" in flight:
        instruments = flight["instruments"]
        if not _is_mapping(instruments):
            raise NormalizationError("flight.instruments 必须是对象")
        instruments_out = _normalize_instruments(instruments)
        if instruments_out:
            out["instruments"] = instruments_out
    return out


def _normalize_master_mode(raw: Mapping[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    _copy_fields(raw, out, {"mode": _clean_enum, "spooled": _clean_bool})
    return out


def _normalize_location_name(raw: Mapping[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    _copy_fields(raw, out, {"id": _clean_str, "display_name": _clean_str})
    return out


def _normalize_quantum_travel(raw: Mapping[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    _copy_fields(
        raw,
        out,
        {
            "state": _clean_enum,
            "spool_ratio": _clean_number,
            "calibration_ratio": _clean_number,
            "eta_seconds": _clean_number,
            "remaining_distance_m": _clean_number,
        },
    )
    if "destination" in raw:
        destination = raw["destination"]
        if not _is_mapping(destination):
            raise NormalizationError("quantum_travel.destination 必须是对象")
        destination_out = _normalize_location_name(destination)
        if destination_out:
            out["destination"] = destination_out
    return out


def _normalize_vehicle(frame: Mapping[str, Any]) -> dict[str, Any] | None:
    if "vehicle" not in frame:
        return None
    vehicle_frame = frame["vehicle"]
    if not _is_mapping(vehicle_frame):
        raise NormalizationError("vehicle 必须是对象")
    if "state" not in vehicle_frame:
        return None
    state = vehicle_frame["state"]
    if not _is_mapping(state):
        raise NormalizationError("vehicle.state 必须是对象")
    out: dict[str, Any] = {}
    _copy_fields(
        state,
        out,
        {
            "name": _clean_str,
            "class_name": _clean_str,
            "type": _clean_enum,
            "health": _clean_number,
        },
    )
    if "manufacturer" in state:
        manufacturer = _clean_str(state["manufacturer"], "manufacturer")
        if manufacturer:
            out["manufacturer"] = manufacturer
    if "flight" in state:
        flight = state["flight"]
        if not _is_mapping(flight):
            raise NormalizationError("vehicle.state.flight 必须是对象")
        flight_out = _normalize_flight(flight)
        if flight_out:
            out["flight"] = flight_out
    if "master_mode" in state:
        master_mode = state["master_mode"]
        if not _is_mapping(master_mode):
            raise NormalizationError("vehicle.state.master_mode 必须是对象")
        master_mode_out = _normalize_master_mode(master_mode)
        if master_mode_out:
            out["master_mode"] = master_mode_out
    if "quantum_travel" in state:
        quantum_travel = state["quantum_travel"]
        if not _is_mapping(quantum_travel):
            raise NormalizationError("vehicle.state.quantum_travel 必须是对象")
        quantum_travel_out = _normalize_quantum_travel(quantum_travel)
        if quantum_travel_out:
            out["quantum_travel"] = quantum_travel_out
    return out or None


def _clean_uint32(value: Any, field: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= 2**32 - 1:
        raise NormalizationError(f"{field} 必须是 uint32 整数")
    return value


def _normalize_contract_details(raw: Mapping[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key in ("contract_id", "title", "giver_name"):
        if key in raw:
            out[key] = _clean_str(raw[key], key)
    if "current_objective" in raw:
        objective = raw["current_objective"]
        if not _is_mapping(objective):
            raise NormalizationError("current_objective 必须是对象")
        objective_out: dict[str, Any] = {}
        if "text" in objective:
            objective_out["text"] = _clean_str(objective["text"], "current_objective.text")
        if objective_out:
            out["current_objective"] = objective_out
    for key in ("objectives_completed", "objectives_total"):
        if key in raw:
            out[key] = _clean_uint32(raw[key], key)
    if "ends_at_unix_ms" in raw:
        try:
            out["ends_at_unix_ms"] = decimal64(raw["ends_at_unix_ms"], signed=True)
        except ValueError as exc:
            raise NormalizationError(f"ends_at_unix_ms {exc}") from exc
    return out


def _normalize_tracked_contract(
    raw: Mapping[str, Any],
    previous: Mapping[str, Any] | None,
) -> dict[str, Any]:
    revision = _clean_uint32(raw.get("revision", 0), "tracked_contract.revision")
    if "details" in raw:
        details_raw = raw["details"]
        if not _is_mapping(details_raw):
            raise NormalizationError("tracked_contract.details 必须是对象")
        return {
            "revision": revision,
            "details_revision": revision,
            "pending": False,
            "details": _normalize_contract_details(details_raw),
        }

    previous_details = previous.get("details") if _is_mapping(previous) else None
    if _is_mapping(previous) and _is_mapping(previous_details):
        out: dict[str, Any] = {
            "revision": revision,
            "details": copy.deepcopy(previous_details),
        }
        previous_details_revision = previous.get("details_revision")
        if isinstance(previous_details_revision, int) and not isinstance(
            previous_details_revision, bool
        ):
            out["details_revision"] = previous_details_revision
        same_revision = previous.get("revision") == revision and previous.get("pending") is False
        out["pending"] = not same_revision
        return out
    return {"revision": revision, "pending": True}


def _normalize_actor(
    frame: Mapping[str, Any],
    previous_tracked: Mapping[str, Any] | None = None,
) -> dict[str, Any] | None:
    if "actor" not in frame:
        return None
    actor = frame["actor"]
    if not _is_mapping(actor):
        raise NormalizationError("actor 必须是对象")
    out: dict[str, Any] = {}
    if "vitals" in actor:
        vitals = actor["vitals"]
        if not _is_mapping(vitals):
            raise NormalizationError("actor.vitals 必须是对象")
        vitals_out: dict[str, Any] = {}
        if "health" in vitals:
            health = vitals["health"]
            if not _is_mapping(health):
                raise NormalizationError("actor.vitals.health 必须是对象")
            health_out: dict[str, Any] = {}
            _copy_fields(
                health,
                health_out,
                {
                    "current": _clean_number,
                    "max": _clean_number,
                },
            )
            if health_out:
                vitals_out["health"] = health_out
        if "heart_rate" in vitals:
            vitals_out["heart_rate"] = _clean_number(vitals["heart_rate"], "vitals.heart_rate")
        if vitals_out:
            out["vitals"] = vitals_out
    if "state" in actor:
        actor_state = actor["state"]
        if not _is_mapping(actor_state):
            raise NormalizationError("actor.state 必须是对象")
        state_out: dict[str, Any] = {}
        _copy_fields(
            actor_state,
            state_out,
            {
                "locomotion": _clean_enum,
                "operator_mode": _clean_enum,
            },
        )
        if "tracked_contract" in actor_state:
            contract_raw = actor_state["tracked_contract"]
            if not _is_mapping(contract_raw):
                raise NormalizationError("actor.state.tracked_contract 必须是对象")
            state_out["tracked_contract"] = _normalize_tracked_contract(
                contract_raw, previous_tracked
            )
        if state_out:
            out["state"] = state_out
    return out or None


def _normalize_turret(frame: Mapping[str, Any]) -> dict[str, Any] | None:
    if "turret" not in frame:
        return None
    turret_frame = frame["turret"]
    if not _is_mapping(turret_frame):
        raise NormalizationError("turret 必须是对象")
    out: dict[str, Any] = {}
    _copy_fields(turret_frame, out, {"light_amplification": _clean_bool})
    return out or None


def _previous_tracked_contract(
    previous_state: Mapping[str, Any] | None,
) -> Mapping[str, Any] | None:
    if not _is_mapping(previous_state):
        return None
    actor = previous_state.get("actor")
    if not _is_mapping(actor):
        return None
    actor_state = actor.get("state")
    if not _is_mapping(actor_state):
        return None
    tracked = actor_state.get("tracked_contract")
    return tracked if _is_mapping(tracked) else None


def normalize_sections(
    frame: Mapping[str, Any],
    *,
    previous_state: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    """只保留契约已定义的规范化子域；缺失字段保持缺失，不用零值补齐。"""
    out: dict[str, Any] = {}
    game = _normalize_game(frame)
    if game is not None:
        out["game"] = game
    vehicle = _normalize_vehicle(frame)
    if vehicle is not None:
        out["vehicle"] = vehicle
    actor = _normalize_actor(frame, _previous_tracked_contract(previous_state))
    if actor is not None:
        out["actor"] = actor
    turret = _normalize_turret(frame)
    if turret is not None:
        out["turret"] = turret
    return out


def _header_integer(value: object, field: str, *, signed: bool) -> str:
    try:
        return decimal64(value, signed=signed)
    except ValueError as exc:
        raise NormalizationError(f"header.{field} {exc}") from exc


def frame_identity(frame: Mapping[str, Any]) -> tuple[str, str | None, str | None]:
    """返回 (identity, sequence, game_time_unix_ms)。

    优先使用 header.sequence；没有时对除 game.debug 外的子帧做哈希。
    """
    header = frame.get("header")
    game_time = None
    if _is_mapping(header):
        time_raw = header.get("game_time_unix_ms")
        if time_raw is not None:
            game_time = _header_integer(time_raw, "game_time_unix_ms", signed=True)
        sequence_raw = header.get("sequence")
        if sequence_raw is not None:
            sequence = _header_integer(sequence_raw, "sequence", signed=False)
            return f"seq:{sequence}", sequence, game_time
    comparable: dict[str, Any] = {}
    for key, value in frame.items():
        if key == "header":
            continue
        if key == "game" and _is_mapping(value):
            comparable[key] = {k: v for k, v in value.items() if k != "debug"}
        else:
            comparable[key] = value
    canonical = json.dumps(comparable, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    return f"hash:{digest}", None, game_time


def diff_state(old: Mapping[str, Any], new: Mapping[str, Any]) -> dict[str, Any]:
    """计算从 old 到 new 的增量树：省略不变字段，删除显式 `$clear`。"""
    changes: dict[str, Any] = {}
    for key, new_value in new.items():
        if key not in old:
            changes[key] = copy.deepcopy(new_value)
            continue
        old_value = old[key]
        if _is_mapping(old_value) and _is_mapping(new_value):
            nested = diff_state(old_value, new_value)
            if nested:
                changes[key] = nested
        elif not _json_equal(old_value, new_value):
            changes[key] = copy.deepcopy(new_value)
    for key in old:
        if key not in new:
            changes[key] = {"$clear": True}
    return changes


def _json_equal(left: Any, right: Any) -> bool:
    if isinstance(left, bool) or isinstance(right, bool):
        return isinstance(left, bool) and isinstance(right, bool) and left is right
    if _is_mapping(left) and _is_mapping(right):
        if set(left) != set(right):
            return False
        return all(_json_equal(left[key], right[key]) for key in left)
    if isinstance(left, list) and isinstance(right, list):
        return len(left) == len(right) and all(
            _json_equal(a, b) for a, b in zip(left, right, strict=True)
        )
    if isinstance(left, (int, float)) and isinstance(right, (int, float)):
        return bool(left == right)
    return type(left) is type(right) and bool(left == right)


class Normalizer:
    """把单个上游连接的事件流归一化为 snapshot / delta 消息。"""

    def __init__(self, *, stale_after_s: float = 5.0) -> None:
        self._stale_after_s = stale_after_s
        self._connection_id: str | None = None
        self._state: dict[str, Any] | None = None
        self._version = 0
        self._last_identity: str | None = None
        self._active_identity: str | None = None
        self._active_since: datetime | None = None

    @property
    def connection_id(self) -> str | None:
        return self._connection_id

    @property
    def state_version(self) -> int:
        return self._version

    @property
    def state(self) -> dict[str, Any] | None:
        return copy.deepcopy(self._state)

    def state_view(self) -> Mapping[str, Any] | None:
        """当前规范化状态的只读视图，供领域模块逐帧读取；调用方不得修改。"""
        return self._state

    def current_snapshot(self) -> dict[str, Any] | None:
        """为晚加入/重连的客户端生成当前版本的完整快照。"""
        if self._state is None or self._connection_id is None:
            return None
        sent_at = self._state["frame"]["received_at"]
        return {
            "schema_version": 1,
            "type": "snapshot",
            "game_connection_id": self._connection_id,
            "state_version": self._version,
            "sent_at": sent_at,
            "state": copy.deepcopy(self._state),
        }

    def handle(self, event: SourceEvent) -> list[dict[str, Any]]:
        if isinstance(event, ConnectionOpened):
            self._open_connection(event)
            return []
        if isinstance(event, ConnectionClosed):
            if self._connection_id == event.connection_id:
                self._connection_id = None
            return []
        if isinstance(event, FrameReceived):
            return self._handle_frame(event)
        raise NormalizationError("不支持的来源事件")

    def _open_connection(self, event: ConnectionOpened) -> None:
        if not event.connection_id:
            raise NormalizationError("connection_id 不能为空")
        self._connection_id = event.connection_id
        self._state = None
        self._version = 0
        self._last_identity = None
        self._active_identity = None
        self._active_since = None

    def _handle_frame(self, event: FrameReceived) -> list[dict[str, Any]]:
        if self._connection_id is None:
            raise NormalizationError("收到帧前必须先有 connection.opened")
        frame = event.frame
        if not _is_mapping(frame):
            raise NormalizationError("frame 必须是对象")
        identity, sequence, game_time = frame_identity(frame)
        sections = normalize_sections(frame, previous_state=self._state)
        duplicate = self._last_identity is not None and identity == self._last_identity
        stale = self._update_stale(identity, sections, event.received_at)
        self._last_identity = identity

        frame_state: dict[str, Any] = {}
        if sequence is not None:
            frame_state["sequence"] = sequence
        if game_time is not None:
            frame_state["game_time_unix_ms"] = game_time
        frame_state["received_at"] = format_timestamp(event.received_at)
        frame_state["duplicate"] = duplicate
        frame_state["stale"] = stale
        new_state: dict[str, Any] = {"frame": frame_state, **sections}

        timestamp = format_timestamp(event.received_at)
        if self._state is None:
            self._version = 1
            self._state = new_state
            return [
                {
                    "schema_version": 1,
                    "type": "snapshot",
                    "game_connection_id": self._connection_id,
                    "state_version": self._version,
                    "sent_at": timestamp,
                    "state": copy.deepcopy(new_state),
                }
            ]

        changes = diff_state(self._state, new_state)
        if not changes:
            return []
        if self._version >= MAX_STATE_VERSION:
            raise NormalizationError("状态版本已达上限，需重新建立游戏连接")
        base_version = self._version
        self._version += 1
        self._state = new_state
        return [
            {
                "schema_version": 1,
                "type": "delta",
                "game_connection_id": self._connection_id,
                "base_version": base_version,
                "state_version": self._version,
                "sent_at": timestamp,
                "changes": changes,
            }
        ]

    def _update_stale(
        self,
        identity: str,
        sections: Mapping[str, Any],
        received_at: datetime,
    ) -> bool:
        game = sections.get("game")
        game_state = game.get("state") if _is_mapping(game) else None
        menu_open = game.get("menu_open") if _is_mapping(game) else None
        active = game_state == "GAME_STATE_IN_GAME" and menu_open is not True
        if not active:
            self._active_identity = None
            self._active_since = None
            return False
        if self._active_identity != identity or self._active_since is None:
            self._active_identity = identity
            self._active_since = received_at
            return False
        elapsed = (received_at - self._active_since).total_seconds()
        return elapsed >= self._stale_after_s


def run_source(source: Any) -> tuple[list[dict[str, Any]], dict[str, Any] | None]:
    """离线跑通一个 TelemetrySource，返回全部状态消息与最终状态。"""
    normalizer = Normalizer()
    messages: list[dict[str, Any]] = []
    for event in source:
        messages.extend(normalizer.handle(event))
    return messages, normalizer.state


__all__ = [
    "ConnectionClosed",
    "ConnectionOpened",
    "FrameReceived",
    "NormalizationError",
    "Normalizer",
    "diff_state",
    "frame_identity",
    "normalize_sections",
    "run_source",
]
