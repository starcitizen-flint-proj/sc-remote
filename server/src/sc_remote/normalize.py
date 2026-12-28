"""协议帧 → 规范化状态，以及快照/增量/事件消息生成。"""

from __future__ import annotations

import copy
import hashlib
import json
from collections.abc import Mapping
from datetime import datetime
from typing import Any, TypeGuard

from .integers import MAX_STATE_VERSION, decimal64
from .state_projection import (
    NormalizationError,
    normalize_frame_events,
    normalize_sections,
)
from .telemetry import (
    ConnectionClosed,
    ConnectionOpened,
    FrameReceived,
    SourceEvent,
)
from .timestamps import format_timestamp

SCHEMA_VERSION = 2


def _is_mapping(value: Any) -> TypeGuard[Mapping[str, Any]]:
    return isinstance(value, Mapping)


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
    """计算从 old 到 new 的增量树：省略不变字段，删除显式 `$clear`；数组整值替换。"""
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
    """把单个上游连接的事件流归一化为 snapshot / delta / game.events 消息。"""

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
            "schema_version": SCHEMA_VERSION,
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
        messages: list[dict[str, Any]] = []
        if self._state is None:
            self._version = 1
            self._state = new_state
            messages.append(
                {
                    "schema_version": SCHEMA_VERSION,
                    "type": "snapshot",
                    "game_connection_id": self._connection_id,
                    "state_version": self._version,
                    "sent_at": timestamp,
                    "state": copy.deepcopy(new_state),
                }
            )
        else:
            changes = diff_state(self._state, new_state)
            if changes:
                if self._version >= MAX_STATE_VERSION:
                    raise NormalizationError("状态版本已达上限，需重新建立游戏连接")
                base_version = self._version
                self._version += 1
                self._state = new_state
                messages.append(
                    {
                        "schema_version": SCHEMA_VERSION,
                        "type": "delta",
                        "game_connection_id": self._connection_id,
                        "base_version": base_version,
                        "state_version": self._version,
                        "sent_at": timestamp,
                        "changes": changes,
                    }
                )

        # 重复帧不重发离散事件，避免重传造成重复提示或重复驱动。
        events = [] if duplicate else normalize_frame_events(frame)
        if events:
            messages.append(
                {
                    "schema_version": SCHEMA_VERSION,
                    "type": "game.events",
                    "game_connection_id": self._connection_id,
                    "state_version": self._version,
                    "occurred_at": timestamp,
                    "events": events,
                }
            )
        return messages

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
    "SCHEMA_VERSION",
    "ConnectionClosed",
    "ConnectionOpened",
    "FrameReceived",
    "NormalizationError",
    "Normalizer",
    "diff_state",
    "frame_identity",
    "normalize_frame_events",
    "normalize_sections",
    "run_source",
]
