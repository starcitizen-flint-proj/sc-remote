"""从 proto 描述符与 v1 信封定义生成契约 v2 的 messages.schema.json。

用法：
    uv run python tools/gen_messages_schema.py

v1 目录保留为历史契约；v2 的信封/非状态消息沿用 v1 定义并升级
schema_version，状态树与增量定义由 `sc_remote.schema_builder` 从 proto 描述符生成。
"""

from __future__ import annotations

import copy
import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server" / "src"))

from sc_remote.schema_builder import build_state_defs  # noqa: E402

V1_SCHEMA = ROOT / "contracts" / "v1" / "messages.schema.json"
V2_SCHEMA = ROOT / "contracts" / "v2" / "messages.schema.json"

ENVELOPE_DEFS = (
    "timestamp",
    "uint64Decimal",
    "int64Decimal",
    "opaqueId",
    "requestId",
    "actionName",
    "contextId",
    "stateVersion",
    "protoEnum",
    "permission",
    "errorCode",
    "errorDetail",
    "sessionInfo",
    "frameState",
    "frameChanges",
    "clearMarker",
    "pairRequest",
    "pairPending",
    "pairResult",
    "sessionState",
    "snapshot",
    "delta",
    "snapshotRequest",
    "contextChanged",
    "actionCommand",
    "actionResult",
    "errorMessage",
)


def _bump_versions(node: Any) -> Any:
    if isinstance(node, dict):
        updated = {key: _bump_versions(value) for key, value in node.items()}
        if type(updated.get("const")) is int and updated.get("const") == 1:
            updated["const"] = 2
        return updated
    if isinstance(node, list):
        return [_bump_versions(item) for item in node]
    return node


def build_schema(v1: dict[str, Any]) -> dict[str, Any]:
    v1_defs = v1["$defs"]
    defs: dict[str, Any] = {key: copy.deepcopy(v1_defs[key]) for key in ENVELOPE_DEFS}
    defs = _bump_versions(defs)
    state_defs = build_state_defs()
    defs["gameEvents"] = {
        "type": "object",
        "additionalProperties": False,
        "required": [
            "schema_version",
            "type",
            "game_connection_id",
            "state_version",
            "occurred_at",
            "events",
        ],
        "properties": {
            "schema_version": {"const": 2},
            "type": {"const": "game.events"},
            "game_connection_id": {"$ref": "#/$defs/opaqueId"},
            "state_version": {"$ref": "#/$defs/stateVersion"},
            "occurred_at": {"$ref": "#/$defs/timestamp"},
            "events": {
                "type": "array",
                "minItems": 1,
                "items": {"$ref": "#/$defs/GameEvent"},
            },
        },
    }
    defs["actionSpec"] = {
        "type": "object",
        "additionalProperties": False,
        "required": ["action_name", "category", "holdable"],
        "properties": {
            "action_name": {"$ref": "#/$defs/actionName"},
            "category": {"type": "string"},
            "holdable": {"type": "boolean"},
        },
    }
    defs["actionSpecs"] = {
        "type": "object",
        "additionalProperties": False,
        "required": ["schema_version", "type", "sent_at", "actions"],
        "properties": {
            "schema_version": {"const": 2},
            "type": {"const": "action.specs"},
            "game_connection_id": {"$ref": "#/$defs/opaqueId"},
            "sent_at": {"$ref": "#/$defs/timestamp"},
            "actions": {
                "type": "array",
                "items": {"$ref": "#/$defs/actionSpec"},
            },
        },
    }
    defs.update(state_defs)
    one_of = copy.deepcopy(v1["oneOf"])
    one_of.append({"$ref": "#/$defs/gameEvents"})
    one_of.append({"$ref": "#/$defs/actionSpecs"})
    return {
        "$schema": v1["$schema"],
        "$id": "https://sc-remote.invalid/contracts/v2/messages.schema.json",
        "title": "sc-remote browser contract v2",
        "description": "服务端与浏览器之间的版本化 JSON 契约（Normalization v2：描述符派生状态树）。规则与示例说明见 contracts/README.md。",
        "$defs": defs,
        "oneOf": one_of,
    }


def main() -> None:
    with V1_SCHEMA.open(encoding="utf-8") as handle:
        v1 = json.load(handle)
    schema = build_schema(v1)
    V2_SCHEMA.parent.mkdir(parents=True, exist_ok=True)
    V2_SCHEMA.write_text(
        json.dumps(schema, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
