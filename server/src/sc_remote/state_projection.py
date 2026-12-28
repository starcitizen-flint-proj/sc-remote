"""从官方 proto 描述符派生规范化状态树（Normalization v2）。

投影规则：
- 顶层状态域对应固定 proto 消息（`vehicle` 取 `VehicleFrame.state`）；
- 无 presence 的标量/repeated/map 字段在父消息存在时补协议默认值；
- 有 presence 的 optional/消息字段缺失即省略，不做零值补齐；
- int64/uint64 输出十进制字符串，枚举输出协议名或原始整数，负零归一为 0；
- 数组整值保留，通用字段名禁止以 `$` 开头（预留给契约清除标记）。
"""

from __future__ import annotations

import base64
import copy
import math
from collections.abc import Mapping
from typing import Any, TypeGuard

from google.protobuf.descriptor import FieldDescriptor

from .generated.sc.game.telemetry.v1 import api_pb2, types_pb2
from .integers import decimal64

# 引用 api_pb2 以确保生成的 proto 描述符已注册；车辆子帧需要外层包装。
_VEHICLE_FRAME = api_pb2.TelemetryStreamResponse.DESCRIPTOR.fields_by_name["vehicle"].message_type

SECTION_DESCRIPTORS: dict[str, Any] = {
    "game": types_pb2.GameFrame.DESCRIPTOR,
    "vehicle": types_pb2.VehicleState.DESCRIPTOR,
    "actor": types_pb2.ActorFrame.DESCRIPTOR,
    "weapons": types_pb2.WeaponsFrame.DESCRIPTOR,
    "turret": types_pb2.TurretFrame.DESCRIPTOR,
    "force_feedback": types_pb2.ForceFeedbackFrame.DESCRIPTOR,
}

EVENTS_FRAME = types_pb2.EventsFrame.DESCRIPTOR
ACTOR_CONTRACT = types_pb2.ActorContract.DESCRIPTOR
CONTRACT_DETAILS = types_pb2.ContractDetails.DESCRIPTOR


class NormalizationError(ValueError):
    """协议帧或事件顺序不合法。"""


def _is_mapping(value: Any) -> TypeGuard[Mapping[str, Any]]:
    return isinstance(value, Mapping)


def _check_key(key: object, path: str) -> str:
    if not isinstance(key, str):
        raise NormalizationError(f"{path} 字段名必须是字符串")
    if key.startswith("$"):
        raise NormalizationError(f"{path} 字段名不得以 $ 开头")
    return key


def _clean_number(value: Any, field: str) -> float | int:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise NormalizationError(f"{field} 必须是数字")
    if isinstance(value, float) and not math.isfinite(value):
        raise NormalizationError(f"{field} 必须是有限数字")
    if value == 0:
        return 0
    return value


def _clean_int(value: Any, field: str, *, minimum: int, maximum: int) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not minimum <= value <= maximum:
        raise NormalizationError(f"{field} 必须是 {minimum}..{maximum} 范围内的整数")
    return value


def _clean_string(value: Any, field: str) -> str:
    if not isinstance(value, str):
        raise NormalizationError(f"{field} 必须是字符串")
    return value


def _clean_enum(value: Any, field: str) -> str | int:
    if isinstance(value, str):
        if not value or len(value) > 64:
            raise NormalizationError(f"{field} 枚举名长度必须在 1..64 之间")
        return value
    if isinstance(value, bool) or not isinstance(value, int):
        raise NormalizationError(f"{field} 必须是枚举字符串或整数")
    return value


def _project_unknown(value: Any, path: str) -> Any:
    """保留未知（未来新增）字段，只做 JSON 与保留键清洗。"""
    if value is None:
        raise NormalizationError(f"{path} 不能是 null")
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value
    if isinstance(value, (int, float)):
        return _clean_number(value, path)
    if _is_mapping(value):
        out: dict[str, Any] = {}
        for key, item in value.items():
            clean_key = _check_key(key, path)
            out[clean_key] = _project_unknown(item, f"{path}.{clean_key}")
        return out
    if isinstance(value, (list, tuple)):
        return [_project_unknown(item, f"{path}[]") for item in value]
    raise NormalizationError(f"{path} 不是合法 JSON 值")


def _is_map_field(field: Any) -> bool:
    return (
        field.is_repeated
        and field.message_type is not None
        and field.message_type.GetOptions().map_entry
    )


def _default_value(field: Any) -> Any:
    if _is_map_field(field):
        return {}
    if field.is_repeated:
        return []
    if field.type == FieldDescriptor.TYPE_MESSAGE:
        raise NormalizationError(f"{field.name} 是消息字段，无默认值")
    if field.type == FieldDescriptor.TYPE_ENUM:
        if field.enum_type is None:
            raise NormalizationError(f"{field.name} 缺少枚举定义")
        zero = field.enum_type.values_by_number.get(0)
        if zero is None:
            raise NormalizationError(f"{field.name} 枚举缺少 0 值")
        return zero.name
    if field.type == FieldDescriptor.TYPE_BOOL:
        return False
    if field.type == FieldDescriptor.TYPE_STRING:
        return ""
    if field.type == FieldDescriptor.TYPE_BYTES:
        return ""
    if field.type in (FieldDescriptor.TYPE_INT64, FieldDescriptor.TYPE_UINT64):
        return "0"
    if field.type in (
        FieldDescriptor.TYPE_INT32,
        FieldDescriptor.TYPE_UINT32,
        FieldDescriptor.TYPE_SINT32,
        FieldDescriptor.TYPE_FIXED32,
        FieldDescriptor.TYPE_SFIXED32,
        FieldDescriptor.TYPE_SINT64,
        FieldDescriptor.TYPE_FIXED64,
        FieldDescriptor.TYPE_SFIXED64,
        FieldDescriptor.TYPE_FLOAT,
        FieldDescriptor.TYPE_DOUBLE,
    ):
        return 0
    raise NormalizationError(f"{field.name} 字段类型不支持默认值")


def _project_scalar(field: Any, value: Any, path: str) -> Any:
    field_type = field.type
    if field_type == FieldDescriptor.TYPE_BOOL:
        if not isinstance(value, bool):
            raise NormalizationError(f"{path} 必须是布尔值")
        return value
    if field_type == FieldDescriptor.TYPE_STRING:
        return _clean_string(value, path)
    if field_type == FieldDescriptor.TYPE_BYTES:
        if not isinstance(value, str):
            raise NormalizationError(f"{path} 必须是 base64 字符串")
        try:
            base64.b64decode(value, validate=True)
        except ValueError as exc:
            raise NormalizationError(f"{path} 必须是合法 base64 字符串") from exc
        return value
    if field_type in (FieldDescriptor.TYPE_FLOAT, FieldDescriptor.TYPE_DOUBLE):
        return _clean_number(value, path)
    if field_type == FieldDescriptor.TYPE_ENUM:
        return _clean_enum(value, path)
    if field_type in (
        FieldDescriptor.TYPE_INT32,
        FieldDescriptor.TYPE_SINT32,
        FieldDescriptor.TYPE_SFIXED32,
    ):
        return _clean_int(value, path, minimum=-(2**31), maximum=2**31 - 1)
    if field_type in (FieldDescriptor.TYPE_UINT32, FieldDescriptor.TYPE_FIXED32):
        return _clean_int(value, path, minimum=0, maximum=2**32 - 1)
    if field_type in (
        FieldDescriptor.TYPE_INT64,
        FieldDescriptor.TYPE_SINT64,
        FieldDescriptor.TYPE_SFIXED64,
    ):
        try:
            return decimal64(value, signed=True)
        except ValueError as exc:
            raise NormalizationError(f"{path} {exc}") from exc
    if field_type in (FieldDescriptor.TYPE_UINT64, FieldDescriptor.TYPE_FIXED64):
        try:
            return decimal64(value, signed=False)
        except ValueError as exc:
            raise NormalizationError(f"{path} {exc}") from exc
    raise NormalizationError(f"{path} 字段类型不支持")


def _project_field(field: Any, value: Any, path: str) -> Any:
    if _is_map_field(field):
        if not _is_mapping(value):
            raise NormalizationError(f"{path} 必须是对象")
        value_field = field.message_type.fields_by_name["value"] if field.message_type else None
        if value_field is None:
            raise NormalizationError(f"{path} map 缺少 value 定义")
        out: dict[str, Any] = {}
        for key, item in value.items():
            clean_key = _check_key(key, path)
            out[clean_key] = _project_field_value(value_field, item, f"{path}.{clean_key}")
        return out
    if field.is_repeated:
        if not isinstance(value, (list, tuple)):
            raise NormalizationError(f"{path} 必须是数组")
        return [
            _project_field_value(field, item, f"{path}[{index}]")
            for index, item in enumerate(value)
        ]
    if field.type == FieldDescriptor.TYPE_MESSAGE:
        return _project_message(field.message_type, value, path)
    return _project_scalar(field, value, path)


def _project_field_value(field: Any, value: Any, path: str) -> Any:
    if field.type == FieldDescriptor.TYPE_MESSAGE and not _is_map_field(field):
        return _project_message(field.message_type, value, path)
    if field.type != FieldDescriptor.TYPE_MESSAGE and field.is_repeated:
        return _project_scalar(field, value, path)
    return _project_scalar(field, value, path)


def _project_message(descriptor: Any, raw: Any, path: str) -> dict[str, Any]:
    if descriptor is None:
        raise NormalizationError(f"{path} 缺少 proto 消息定义")
    if not _is_mapping(raw):
        raise NormalizationError(f"{path} 必须是对象")
    out: dict[str, Any] = {}
    known = {field.name for field in descriptor.fields}
    for field in descriptor.fields:
        field_path = f"{path}.{field.name}"
        if field.name in raw:
            out[field.name] = _project_field(field, raw[field.name], field_path)
        elif not field.has_presence:
            out[field.name] = _default_value(field)
    for key, value in raw.items():
        if key in known:
            continue
        clean_key = _check_key(key, path)
        out[clean_key] = _project_unknown(value, f"{path}.{clean_key}")
    return out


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


def _normalize_tracked_contract(
    raw: Mapping[str, Any],
    previous: Mapping[str, Any] | None,
    path: str,
) -> dict[str, Any]:
    projected = _project_message(ACTOR_CONTRACT, raw, path)
    revision = projected.get("revision")
    if not isinstance(revision, int) or isinstance(revision, bool):
        raise NormalizationError(f"{path}.revision 必须是整型")
    extras = {key: value for key, value in projected.items() if key not in {"revision", "details"}}
    if "details" in projected:
        details_raw = raw.get("details")
        details = _project_message(CONTRACT_DETAILS, details_raw, f"{path}.details")
        return {
            **extras,
            "revision": revision,
            "details_revision": revision,
            "pending": False,
            "details": details,
        }

    previous_details = previous.get("details") if _is_mapping(previous) else None
    if _is_mapping(previous) and _is_mapping(previous_details):
        out: dict[str, Any] = {
            **extras,
            "revision": revision,
            "details": copy.deepcopy(dict(previous_details)),
        }
        previous_details_revision = previous.get("details_revision")
        if isinstance(previous_details_revision, int) and not isinstance(
            previous_details_revision, bool
        ):
            out["details_revision"] = previous_details_revision
        same_revision = previous.get("revision") == revision and previous.get("pending") is False
        out["pending"] = not same_revision
        return out
    return {**extras, "revision": revision, "pending": True}


def normalize_sections(
    frame: Mapping[str, Any],
    *,
    previous_state: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    """按 proto 描述符投影当前帧的状态域（不含 frame 元数据与 events 通道）。"""
    if not _is_mapping(frame):
        raise NormalizationError("frame 必须是对象")
    out: dict[str, Any] = {}
    for key, raw in frame.items():
        if key in {"header", "events"}:
            continue
        if not isinstance(key, str):
            raise NormalizationError("frame 字段名必须是字符串")
        if key == "vehicle":
            if not _is_mapping(raw):
                raise NormalizationError("vehicle 必须是对象")
            wrapped = _project_message(_VEHICLE_FRAME, raw, "vehicle")
            if "state" in wrapped:
                out["vehicle"] = wrapped["state"]
            continue
        descriptor = SECTION_DESCRIPTORS.get(key)
        if descriptor is not None:
            out[key] = _project_message(descriptor, raw, key)
            continue
        clean_key = _check_key(key, "frame")
        out[clean_key] = _project_unknown(raw, clean_key)

    # 覆盖层：manufacturer 空串按“无厂商”省略；tracked_contract 保留详情缓存语义。
    vehicle = out.get("vehicle")
    if isinstance(vehicle, dict) and vehicle.get("manufacturer") == "":
        del vehicle["manufacturer"]

    actor = out.get("actor")
    if isinstance(actor, dict):
        actor_state = actor.get("state")
        if isinstance(actor_state, dict) and "tracked_contract" in actor_state:
            raw_actor = frame.get("actor")
            raw_state = raw_actor.get("state") if _is_mapping(raw_actor) else None
            raw_tracked = raw_state.get("tracked_contract") if _is_mapping(raw_state) else None
            if not _is_mapping(raw_tracked):
                raise NormalizationError("actor.state.tracked_contract 必须是对象")
            actor_state["tracked_contract"] = _normalize_tracked_contract(
                raw_tracked,
                _previous_tracked_contract(previous_state),
                "actor.state.tracked_contract",
            )
    return out


def normalize_frame_events(frame: Mapping[str, Any]) -> list[dict[str, Any]]:
    """提取当前帧的离散事件列表；无事件返回空列表。"""
    if "events" not in frame:
        return []
    raw = frame["events"]
    projected = _project_message(EVENTS_FRAME, raw, "events")
    events = projected.get("events")
    if not isinstance(events, list):
        raise NormalizationError("events.events 必须是数组")
    return events


def project_proto_message(descriptor: Any, raw: Any, path: str) -> dict[str, Any]:
    """供测试与 schema 校验复用的通用消息投影入口。"""
    return _project_message(descriptor, raw, path)


__all__ = [
    "ACTOR_CONTRACT",
    "CONTRACT_DETAILS",
    "EVENTS_FRAME",
    "NormalizationError",
    "SECTION_DESCRIPTORS",
    "normalize_frame_events",
    "normalize_sections",
    "project_proto_message",
]
