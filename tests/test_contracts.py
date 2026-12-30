from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from sc_remote.contracts import (
    EXAMPLES_DIR,
    ContractViolation,
    assert_valid,
    load_example,
    load_schema,
    validate_message,
)


def test_action_name_accepts_official_camel_case_action() -> None:
    validate_message(
        {
            "schema_version": 2,
            "type": "action.specs",
            "game_connection_id": "conn-1",
            "sent_at": "2026-12-29T00:00:00.000Z",
            "actions": [
                {"action_name": "toggleEquipHelmet", "category": "player", "holdable": False},
            ],
        }
    )
    validate_message(
        {
            "schema_version": 2,
            "type": "action.command",
            "request_id": "req-act-0001",
            "action_name": "toggleEquipHelmet",
        }
    )
    with pytest.raises(ContractViolation):
        validate_message(
            {
                "schema_version": 2,
                "type": "action.command",
                "request_id": "req-act-0001",
                "action_name": "bad-action",
            }
        )


def test_schema_is_self_consistent_and_versioned() -> None:
    schema = load_schema()
    assert schema["$schema"] == "https://json-schema.org/draft/2020-12/schema"
    assert "snapshot" in schema["$defs"]
    assert "delta" in schema["$defs"]


def test_v2_state_schema_defs_match_proto_descriptors() -> None:
    from sc_remote.schema_builder import build_state_defs

    schema = load_schema()
    generated = build_state_defs()
    assert generated
    for name, definition in generated.items():
        assert schema["$defs"][name] == definition


def test_every_json_example_validates() -> None:
    example_files = sorted(EXAMPLES_DIR.glob("*.json"))
    assert example_files, "contracts 示例缺失"
    names = {path.name for path in example_files}
    expected = {
        "pair.request.json",
        "pair.pending.json",
        "pair.result.json",
        "session.state.json",
        "snapshot.request.json",
        "snapshot.json",
        "delta.json",
        "game.events.json",
        "context.changed.json",
        "action.specs.json",
        "action.command.json",
        "action.result.json",
        "error.json",
        "phase0-expected.json",
    }
    assert names == expected
    for path in example_files:
        if path.name == "phase0-expected.json":
            continue
        data: Any = json.loads(path.read_text(encoding="utf-8"))
        validate_message(data)


def test_phase0_expected_messages_all_validate() -> None:
    expected = load_example("phase0-expected.json")
    assert expected["schema_version"] == 2
    assert expected["messages"]
    for message in expected["messages"]:
        validate_message(message)
    validate_message(
        {
            "schema_version": 2,
            "type": "snapshot",
            "game_connection_id": "conn-phase0-2",
            "state_version": 1,
            "sent_at": "2026-12-20T00:00:05.350Z",
            "state": expected["final_state"],
        }
    )


@pytest.mark.parametrize(
    "bad_message",
    [
        {"schema_version": 3, "type": "snapshot"},
        {"schema_version": 2, "type": "unknown.message"},
        {
            "schema_version": 2,
            "type": "delta",
            "game_connection_id": "conn-1",
            "base_version": 1,
            "state_version": 2,
            "sent_at": "2026-12-20T00:00:00.050Z",
            "changes": {},
        },
        {
            "schema_version": 2,
            "type": "delta",
            "game_connection_id": "conn-1",
            "base_version": 1,
            "state_version": 2,
            "sent_at": "2026-12-20T00:00:00.050Z",
            "changes": {"game": {"$clear": False}},
        },
        {
            "schema_version": 2,
            "type": "snapshot",
            "game_connection_id": "conn-1",
            "state_version": 1,
            "sent_at": "2026-12-20 00:00:00",
            "state": {"frame": {}},
        },
        {
            "schema_version": 2,
            "type": "action.command",
            "request_id": "req-act-0001",
            "action_name": "v_lights",
            "hold_ms": 10001,
        },
        {
            "schema_version": 2,
            "type": "pair.result",
            "request_id": "req-pair-0001",
            "pairing_id": "pair-1",
            "status": "approved",
        },
        {
            "schema_version": 2,
            "type": "action.specs",
            "sent_at": "2026-12-20T00:00:00.000Z",
            "actions": [{"action_name": "v_lights", "category": "lights", "holdable": "no"}],
        },
        {
            "schema_version": 2,
            "type": "action.specs",
            "actions": [],
        },
    ],
)
def test_invalid_messages_are_rejected(bad_message: dict[str, Any]) -> None:
    with pytest.raises(ContractViolation):
        validate_message(bad_message)


@pytest.mark.parametrize(
    "case",
    json.loads(
        (Path(__file__).parent / "fixtures/v2-message-cases.json").read_text(encoding="utf-8")
    ),
)
def test_shared_contract_cases(case: dict[str, Any]) -> None:
    message = load_example(f"{case['example']}.json") | case["fields"]
    if case["valid"]:
        validate_message(message)
    else:
        with pytest.raises(ContractViolation):
            validate_message(message)


@pytest.mark.parametrize("value", [float("nan"), float("inf"), float("-inf")])
def test_non_finite_numbers_are_not_json(value: float) -> None:
    message = load_example("snapshot.json")
    message["state"]["vehicle"]["health"] = value
    with pytest.raises(ContractViolation):
        validate_message(message)


def test_assert_valid_wraps_violation() -> None:
    import jsonschema

    with pytest.raises(jsonschema.ValidationError):
        assert_valid({"schema_version": 2, "type": "error"})
    assert_valid(load_example("error.json"))


def test_validation_error_mentions_path() -> None:
    load_example("error.json")
    with pytest.raises(ContractViolation) as excinfo:
        validate_message({"schema_version": 2, "type": "error", "code": "unknown", "message": "x"})
    assert "/" in str(excinfo.value) or "<root>" in str(excinfo.value)


def test_examples_dir_exists() -> None:
    assert Path(EXAMPLES_DIR).is_dir()
