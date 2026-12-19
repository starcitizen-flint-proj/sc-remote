"""UTC 时间戳解析与统一序列化（毫秒精度 `Z` 字符串）。"""

from __future__ import annotations

from datetime import UTC, datetime


class TimestampError(ValueError):
    """时间戳格式不合法。"""


def parse_timestamp(value: str) -> datetime:
    """解析带时区的 ISO-8601 时间戳并归一化到 UTC。"""
    if not isinstance(value, str) or not value.endswith("Z"):
        raise TimestampError("时间戳必须是 UTC 的 ISO-8601 字符串并以 Z 结尾")
    try:
        parsed = datetime.fromisoformat(value[:-1] + "+00:00")
    except ValueError as exc:
        raise TimestampError("时间戳格式不合法") from exc
    if parsed.tzinfo is None:
        raise TimestampError("时间戳必须包含时区")
    return parsed.astimezone(UTC)


def format_timestamp(value: datetime) -> str:
    """格式化为契约要求的 UTC 毫秒字符串。"""
    if value.tzinfo is None:
        raise TimestampError("时间戳必须包含时区")
    return value.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")
