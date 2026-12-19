from __future__ import annotations

from datetime import UTC, datetime, timedelta, timezone

import pytest
from sc_remote.timestamps import TimestampError, format_timestamp, parse_timestamp


def test_parse_format_roundtrip_utc() -> None:
    text = "2026-12-20T00:00:05.150Z"
    parsed = parse_timestamp(text)
    assert parsed.tzinfo is UTC
    assert format_timestamp(parsed) == text


def test_parse_converts_offset_to_utc() -> None:
    parsed = parse_timestamp("2026-12-20T08:00:00.000Z")
    assert format_timestamp(parsed) == "2026-12-20T08:00:00.000Z"


def test_format_truncates_to_milliseconds() -> None:
    value = datetime(2026, 12, 20, 0, 0, 0, 123456, tzinfo=UTC)
    assert format_timestamp(value) == "2026-12-20T00:00:00.123Z"


def test_format_requires_timezone() -> None:
    with pytest.raises(TimestampError):
        format_timestamp(datetime(2026, 12, 20, 0, 0, 0))


@pytest.mark.parametrize(
    "bad",
    [
        "",
        "2026-12-20T00:00:00",
        "2026-12-20T00:00:00+08:00",
        "not-a-timestampZ",
        "2026-13-40T99:99:99.000Z",
    ],
)
def test_parse_rejects_non_utc_or_invalid(bad: str) -> None:
    with pytest.raises(TimestampError):
        parse_timestamp(bad)


def test_parse_rejects_non_string() -> None:
    with pytest.raises(TimestampError):
        parse_timestamp(123)  # type: ignore[arg-type]


def test_timezone_offset_equivalence() -> None:
    dt = datetime(2026, 12, 20, 8, 0, 0, tzinfo=timezone(timedelta(hours=8)))
    assert format_timestamp(dt) == "2026-12-20T00:00:00.000Z"
