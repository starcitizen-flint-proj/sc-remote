from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from sc_remote.telemetry import (
    ConnectionClosed,
    ConnectionOpened,
    FrameReceived,
    JsonlReplaySource,
    MockTelemetrySource,
    ReplayFormatError,
    dump_source_line,
    parse_source_line,
)

R = Path(__file__).resolve().parents[1]
FRAMES_PATH = R / "contracts" / "v1" / "examples" / "source-frames.jsonl"


def test_mock_source_is_reiterable_and_reports_events() -> None:
    opened_at = datetime(2026, 12, 20, tzinfo=UTC)
    events = [ConnectionOpened("conn-1", opened_at)]
    source = MockTelemetrySource(events)
    assert source.kind == "mock"
    assert list(source) == events
    assert list(source) == events


def test_replay_loads_checked_in_fixture() -> None:
    source = JsonlReplaySource(FRAMES_PATH)
    assert source.kind == "replay"
    events = list(source)
    assert isinstance(events[0], ConnectionOpened)
    assert isinstance(events[1], FrameReceived)
    assert isinstance(events[-1], ConnectionClosed)
    assert events[0].connection_id == "conn-phase0-1"
    assert events[-1].connection_id == "conn-phase0-2"


def test_replay_from_lines_ignores_blank_lines() -> None:
    lines = [
        "",
        json.dumps(
            {
                "type": "connection.opened",
                "connection_id": "conn-x",
                "opened_at": "2026-12-20T00:00:00.000Z",
            }
        ),
        "   ",
        json.dumps(
            {
                "type": "frame",
                "received_at": "2026-12-20T00:00:00.050Z",
                "frame": {"header": {"sequence": "1"}},
            }
        ),
    ]
    events = list(JsonlReplaySource(lines=lines))
    assert len(events) == 2
    assert isinstance(events[1], FrameReceived)
    assert events[1].received_at == datetime(2026, 12, 20, 0, 0, 0, 50000, tzinfo=UTC)


def test_replay_requires_exactly_one_input() -> None:
    with pytest.raises(ValueError):
        JsonlReplaySource()
    with pytest.raises(ValueError):
        JsonlReplaySource(FRAMES_PATH, lines=[])


def test_dump_and_parse_roundtrip_all_event_types() -> None:
    opened_at = datetime(2026, 12, 20, tzinfo=UTC)
    events: list[Any] = [
        ConnectionOpened("conn-1", opened_at),
        ConnectionClosed("conn-1", opened_at + timedelta(seconds=1), "source_ended"),
        FrameReceived({"header": {"sequence": "1"}}, opened_at + timedelta(seconds=2)),
    ]
    for event in events:
        line = dump_source_line(event)
        assert "\n" not in line
        parsed = parse_source_line(line)
        assert type(parsed) is type(event)
        assert dump_source_line(parsed) == line


def test_parse_source_line_errors_include_line_number() -> None:
    cases = [
        ("not json", "第 7 行"),
        ("[]", "第 7 行"),
        ('{"type":"frame"}', "第 7 行"),
        ('{"type":"connection.opened","connection_id":"c","opened_at":"bad"}', "第 7 行"),
        (
            '{"type":"connection.closed","connection_id":"c","closed_at":"2026-12-20T00:00:00.000Z","reason":""}',
            "第 7 行",
        ),
        (
            '{"type":"connection.closed","connection_id":"","closed_at":"2026-12-20T00:00:00.000Z"}',
            "字段 connection_id",
        ),
        ('{"type":"frame","received_at":"2026-12-20T00:00:00.000Z","frame":[]}', "frame"),
        ('{"type":"what"}', "未知事件类型"),
    ]
    for line, fragment in cases:
        with pytest.raises(ReplayFormatError) as excinfo:
            parse_source_line(line, line_number=7)
        assert fragment in str(excinfo.value)


def test_parse_rejects_invalid_timestamp_with_line_prefix() -> None:
    with pytest.raises(ReplayFormatError) as excinfo:
        parse_source_line(
            '{"type":"frame","received_at":"2026-12-20 00:00:00","frame":{}}',
            line_number=3,
        )
    assert "时间戳不合法" in str(excinfo.value)
