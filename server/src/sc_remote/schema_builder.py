"""从 proto 描述符生成契约 v2 的规范化状态与增量 schema 定义。

生成结果供 `tools/gen_messages_schema.py` 写入
`contracts/v2/messages.schema.json`，并由契约测试校验与描述符一致。
"""

from __future__ import annotations

from typing import Any

from google.protobuf.descriptor import FieldDescriptor

from .generated.sc.game.telemetry.v1 import types_pb2

SECTION_DEFS: dict[str, tuple[str, Any]] = {
    "game": ("GameFrame", types_pb2.GameFrame.DESCRIPTOR),
    "vehicle": ("VehicleState", types_pb2.VehicleState.DESCRIPTOR),
    "actor": ("ActorFrame", types_pb2.ActorFrame.DESCRIPTOR),
    "weapons": ("WeaponsFrame", types_pb2.WeaponsFrame.DESCRIPTOR),
    "turret": ("TurretFrame", types_pb2.TurretFrame.DESCRIPTOR),
    "force_feedback": ("ForceFeedbackFrame", types_pb2.ForceFeedbackFrame.DESCRIPTOR),
}

CLEAR_MARKER = {"$ref": "#/$defs/clearMarker"}
NO_DOLLAR_KEYS = {"pattern": "^[^$]"}


class _SchemaBuilder:
    def __init__(self) -> None:
        self.defs: dict[str, Any] = {}
        self._messages: set[str] = set()
        self._changes: set[str] = set()

    def _is_manufacturer(self, owner: str, field: Any) -> bool:
        return owner == "VehicleState" and field.name == "manufacturer"

    def _is_tracked_contract(self, owner: str, field: Any) -> bool:
        return owner == "ActorState" and field.name == "tracked_contract"

    @staticmethod
    def _is_map_field(field: Any) -> bool:
        return (
            field.is_repeated
            and field.message_type is not None
            and bool(field.message_type.GetOptions().map_entry)
        )

    def _singular_schema(self, field: Any) -> dict[str, Any]:
        field_type = field.type
        if field_type == FieldDescriptor.TYPE_MESSAGE:
            if field.message_type is None:
                raise RuntimeError(f"{field.name} 缺少消息定义")
            self.ensure_message(field.message_type)
            return {"$ref": f"#/$defs/{field.message_type.name}"}
        if field_type == FieldDescriptor.TYPE_ENUM:
            return {"$ref": "#/$defs/protoEnum"}
        if field_type == FieldDescriptor.TYPE_BOOL:
            return {"type": "boolean"}
        if field_type in (FieldDescriptor.TYPE_STRING, FieldDescriptor.TYPE_BYTES):
            return {"type": "string"}
        if field_type in (FieldDescriptor.TYPE_FLOAT, FieldDescriptor.TYPE_DOUBLE):
            return {"type": "number"}
        if field_type in (
            FieldDescriptor.TYPE_INT32,
            FieldDescriptor.TYPE_SINT32,
            FieldDescriptor.TYPE_SFIXED32,
        ):
            return {"type": "integer", "minimum": -(2**31), "maximum": 2**31 - 1}
        if field_type in (FieldDescriptor.TYPE_UINT32, FieldDescriptor.TYPE_FIXED32):
            return {"type": "integer", "minimum": 0, "maximum": 2**32 - 1}
        if field_type in (
            FieldDescriptor.TYPE_INT64,
            FieldDescriptor.TYPE_SINT64,
            FieldDescriptor.TYPE_SFIXED64,
        ):
            return {"$ref": "#/$defs/int64Decimal"}
        if field_type in (FieldDescriptor.TYPE_UINT64, FieldDescriptor.TYPE_FIXED64):
            return {"$ref": "#/$defs/uint64Decimal"}
        raise RuntimeError(f"{field.name} 字段类型不支持")

    def _field_schema(self, owner: str, field: Any) -> dict[str, Any]:
        if self._is_tracked_contract(owner, field):
            return {"$ref": "#/$defs/trackedContract"}
        if self._is_map_field(field):
            value_field = field.message_type.fields_by_name["value"] if field.message_type else None
            if value_field is None:
                raise RuntimeError(f"{field.name} map 缺少 value")
            return {
                "type": "object",
                "propertyNames": NO_DOLLAR_KEYS,
                "additionalProperties": self._singular_schema(value_field),
            }
        if field.is_repeated:
            return {"type": "array", "items": self._singular_schema(field)}
        return self._singular_schema(field)

    def ensure_message(self, descriptor: Any) -> str:
        name = str(descriptor.name)
        if name in self._messages:
            return name
        self._messages.add(name)
        properties: dict[str, Any] = {}
        required: list[str] = []
        for field in descriptor.fields:
            properties[field.name] = self._field_schema(name, field)
            if not field.has_presence and not self._is_manufacturer(name, field):
                required.append(field.name)
        schema: dict[str, Any] = {
            "type": "object",
            "propertyNames": NO_DOLLAR_KEYS,
            "additionalProperties": {"$ref": "#/$defs/genericStateValue"},
            "properties": properties,
        }
        if required:
            schema["required"] = required
        self.defs[name] = schema
        self.ensure_changes(descriptor)
        return name

    def _field_change_schema(self, owner: str, field: Any) -> dict[str, Any]:
        if self._is_manufacturer(owner, field):
            return {"anyOf": [{"type": "string"}, CLEAR_MARKER]}
        if self._is_tracked_contract(owner, field):
            self._ensure_tracked_contract_changes()
            return {"anyOf": [CLEAR_MARKER, {"$ref": "#/$defs/trackedContractChanges"}]}
        if self._is_map_field(field) or field.is_repeated or not field.has_presence:
            return self._field_schema(owner, field)
        if field.type == FieldDescriptor.TYPE_MESSAGE:
            if field.message_type is None:
                raise RuntimeError(f"{owner}.{field.name} 缺少消息定义")
            self.ensure_changes(field.message_type)
            return {
                "anyOf": [
                    CLEAR_MARKER,
                    {"$ref": f"#/$defs/{field.message_type.name}Changes"},
                ]
            }
        return {"anyOf": [self._singular_schema(field), CLEAR_MARKER]}

    def ensure_changes(self, descriptor: Any) -> str:
        name = f"{descriptor.name}Changes"
        if name in self._changes:
            return name
        self._changes.add(name)
        properties = {
            field.name: self._field_change_schema(descriptor.name, field)
            for field in descriptor.fields
        }
        self.defs[name] = {
            "type": "object",
            "minProperties": 1,
            "propertyNames": NO_DOLLAR_KEYS,
            "additionalProperties": {"$ref": "#/$defs/genericChange"},
            "properties": properties,
        }
        return name

    def _ensure_tracked_contract_changes(self) -> None:
        if "trackedContractChanges" in self.defs:
            return
        uint32 = {"type": "integer", "minimum": 0, "maximum": 2**32 - 1}
        self.defs["trackedContractChanges"] = {
            "anyOf": [
                CLEAR_MARKER,
                {
                    "type": "object",
                    "minProperties": 1,
                    "propertyNames": NO_DOLLAR_KEYS,
                    "additionalProperties": {"$ref": "#/$defs/genericChange"},
                    "properties": {
                        "revision": uint32,
                        "details_revision": {"anyOf": [uint32, CLEAR_MARKER]},
                        "pending": {"type": "boolean"},
                        "details": {
                            "anyOf": [
                                CLEAR_MARKER,
                                {"$ref": "#/$defs/ContractDetailsChanges"},
                            ]
                        },
                    },
                },
            ]
        }

    def build(self) -> dict[str, Any]:
        self.defs.update(
            {
                "genericStateValue": {
                    "anyOf": [
                        {"type": "string"},
                        {"type": "number"},
                        {"type": "boolean"},
                        {"type": "array", "items": {"$ref": "#/$defs/genericStateValue"}},
                        {"$ref": "#/$defs/genericStateObject"},
                    ]
                },
                "genericStateObject": {
                    "type": "object",
                    "propertyNames": NO_DOLLAR_KEYS,
                    "additionalProperties": {"$ref": "#/$defs/genericStateValue"},
                },
                "genericChange": {
                    "anyOf": [
                        CLEAR_MARKER,
                        {"type": "string"},
                        {"type": "number"},
                        {"type": "boolean"},
                        {
                            "type": "array",
                            "items": {"$ref": "#/$defs/genericStateValue"},
                        },
                        {"$ref": "#/$defs/genericChangesObject"},
                    ]
                },
                "genericChangesObject": {
                    "type": "object",
                    "minProperties": 1,
                    "propertyNames": NO_DOLLAR_KEYS,
                    "additionalProperties": {"$ref": "#/$defs/genericChange"},
                },
            }
        )
        for _, (_, descriptor) in SECTION_DEFS.items():
            self.ensure_message(descriptor)
        self.ensure_message(types_pb2.GameEvent.DESCRIPTOR)
        self.ensure_message(types_pb2.ContractDetails.DESCRIPTOR)
        self.ensure_changes(types_pb2.ContractDetails.DESCRIPTOR)
        self._ensure_tracked_contract_changes()

        uint32 = {"type": "integer", "minimum": 0, "maximum": 2**32 - 1}
        self.defs["trackedContract"] = {
            "type": "object",
            "propertyNames": NO_DOLLAR_KEYS,
            "additionalProperties": {"$ref": "#/$defs/genericStateValue"},
            "required": ["revision", "pending"],
            "properties": {
                "revision": uint32,
                "details_revision": uint32,
                "pending": {"type": "boolean"},
                "details": {"$ref": "#/$defs/ContractDetails"},
            },
        }
        self.defs["normalizedState"] = {
            "type": "object",
            "propertyNames": NO_DOLLAR_KEYS,
            "additionalProperties": {"$ref": "#/$defs/genericStateValue"},
            "required": ["frame"],
            "properties": {
                "frame": {"$ref": "#/$defs/frameState"},
                **{
                    section: {"$ref": f"#/$defs/{name}"}
                    for section, (name, _) in SECTION_DEFS.items()
                },
            },
        }
        self.defs["changes"] = {
            "type": "object",
            "minProperties": 1,
            "propertyNames": NO_DOLLAR_KEYS,
            "additionalProperties": {"$ref": "#/$defs/genericChange"},
            "properties": {
                "frame": {"$ref": "#/$defs/frameChanges"},
                **{
                    section: {
                        "anyOf": [
                            CLEAR_MARKER,
                            {"$ref": f"#/$defs/{name}Changes"},
                        ]
                    }
                    for section, (name, _) in SECTION_DEFS.items()
                },
            },
        }
        return self.defs


def build_state_defs() -> dict[str, Any]:
    """返回由 proto 描述符派生的全部状态/增量 schema 定义。"""
    return _SchemaBuilder().build()


__all__ = ["SECTION_DEFS", "build_state_defs"]
