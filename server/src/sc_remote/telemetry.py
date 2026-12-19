"""TelemetrySource 抽象、Mock 与 JSONL 步进回放实现。"""

from __future__ import annotations

import json
from collections.abc import Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Literal, Protocol

from .timestamps import TimestampError, format_timestamp, parse_timestamp

SourceKind = Literal["live", "mock", "replay"]


@dataclass(frozen=True)
class ConnectionOpened:
    """上游游戏连接建立。"""

    connection_id: str
    opened_at: datetime


@dataclass(frozen=True)
class FrameReceived:
    """收到一帧协议 JSON（proto 字段名形状）。"""

    frame: Mapping[str, Any]
    received_at: datetime


@dataclass(frozen=True)
class ConnectionClosed:
    """上游游戏连接关闭。"""

    connection_id: str
    closed_at: datetime
    reason: str = "source_ended"


SourceEvent = ConnectionOpened | FrameReceived | ConnectionClosed


class TelemetrySource(Protocol):
    """实时游戏、Mock、录制回放共同的数据源接口。"""

    @property
    def kind(self) -> SourceKind: ...

    def __iter__(self) -> Iterator[SourceEvent]: ...


class MockTelemetrySource:
    """进程内事件序列数据源，用于离线验收与测试。"""

    def __init__(self, events: Sequence[SourceEvent]) -> None:
        self._events = tuple(events)

    @property
    def kind(self) -> SourceKind:
        return "mock"

    def __iter__(self) -> Iterator[SourceEvent]:
        yield from self._events


class ReplayFormatError(ValueError):
    """JSONL 回放样本格式不合法。"""


class JsonlReplaySource:
    """逐行读取 JSONL 连接事件与协议帧的步进回放源。"""

    def __init__(self, path: Path | None = None, *, lines: Iterable[str] | None = None) -> None:
        if (path is None) == (lines is None):
            raise ValueError("必须且只能提供 path 或 lines 之一")
        raw_lines = (
            path.read_text(encoding="utf-8").splitlines() if path is not None else list(lines or [])
        )
        self._events = [
            parse_source_line(line, line_number=number)
            for number, line in enumerate(raw_lines, start=1)
            if line.strip()
        ]

    @property
    def kind(self) -> SourceKind:
        return "replay"

    def __iter__(self) -> Iterator[SourceEvent]:
        yield from self._events


def parse_source_line(line: str, line_number: int = 0) -> SourceEvent:
    prefix = f"第 {line_number} 行" if line_number else "源行"
    try:
        raw: Any = json.loads(line)
    except json.JSONDecodeError as exc:
        raise ReplayFormatError(f"{prefix} 不是合法 JSON") from exc
    if not isinstance(raw, dict):
        raise ReplayFormatError(f"{prefix} 必须是 JSON 对象")
    event_type = raw.get("type")
    try:
        if event_type == "connection.opened":
            connection_id = _require_str(raw, "connection_id", prefix)
            opened_at = parse_timestamp(_require_str(raw, "opened_at", prefix))
            return ConnectionOpened(connection_id=connection_id, opened_at=opened_at)
        if event_type == "connection.closed":
            connection_id = _require_str(raw, "connection_id", prefix)
            closed_at = parse_timestamp(_require_str(raw, "closed_at", prefix))
            reason = raw.get("reason", "source_ended")
            if not isinstance(reason, str) or not reason:
                raise ReplayFormatError(f"{prefix} reason 必须是非空字符串")
            return ConnectionClosed(connection_id=connection_id, closed_at=closed_at, reason=reason)
        if event_type == "frame":
            received_at = parse_timestamp(_require_str(raw, "received_at", prefix))
            frame = raw.get("frame")
            if not isinstance(frame, dict):
                raise ReplayFormatError(f"{prefix} frame 必须是 JSON 对象")
            return FrameReceived(frame=frame, received_at=received_at)
    except TimestampError as exc:
        raise ReplayFormatError(f"{prefix} 时间戳不合法：{exc}") from exc
    raise ReplayFormatError(f"{prefix} 未知事件类型：{event_type!r}")


def _require_str(raw: Mapping[str, Any], key: str, prefix: str) -> str:
    value = raw.get(key)
    if not isinstance(value, str) or not value:
        raise ReplayFormatError(f"{prefix} 字段 {key} 必须是非空字符串")
    return value


def dump_source_line(event: SourceEvent) -> str:
    """把事件序列化为 JSONL 行（测试与工具使用）。"""
    if isinstance(event, ConnectionOpened):
        payload: dict[str, Any] = {
            "type": "connection.opened",
            "connection_id": event.connection_id,
            "opened_at": format_timestamp(event.opened_at),
        }
    elif isinstance(event, ConnectionClosed):
        payload = {
            "type": "connection.closed",
            "connection_id": event.connection_id,
            "closed_at": format_timestamp(event.closed_at),
            "reason": event.reason,
        }
    else:
        payload = {
            "type": "frame",
            "received_at": format_timestamp(event.received_at),
            "frame": event.frame,
        }
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
