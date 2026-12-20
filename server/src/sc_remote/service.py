"""服务组合层：把会话、访问控制、录制、规范化与广播连在一起。"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from .access import AccessController, ListenerSettings
from .contracts import validate_message
from .hub import RealtimeHub
from .normalize import Normalizer
from .recording import JsonlRecorder
from .sessions import SessionManager
from .telemetry import SourceEvent


def utcnow() -> datetime:
    return datetime.now(UTC)


@dataclass
class ServiceOptions:
    listeners: ListenerSettings = field(default_factory=ListenerSettings)
    session_ttl_seconds: int = 8 * 3600
    pairing_window_seconds: int = 120
    max_client_queue: int = 128
    record_path: Path | None = None


class RemoteService:
    def __init__(
        self,
        *,
        options: ServiceOptions | None = None,
        now_fn: Callable[[], datetime] = utcnow,
        normalizer: Normalizer | None = None,
    ) -> None:
        self.options = options or ServiceOptions()
        self._now = now_fn
        self.sessions = SessionManager(
            now_fn=now_fn,
            session_ttl=timedelta(seconds=self.options.session_ttl_seconds),
            pairing_window=timedelta(seconds=self.options.pairing_window_seconds),
        )
        self.access = AccessController(self.sessions, self.options.listeners)
        self.normalizer = normalizer or Normalizer()
        self.hub = RealtimeHub(self.normalizer, max_queue=self.options.max_client_queue)
        self.recorder: JsonlRecorder | None = None
        if self.options.record_path is not None:
            self.recorder = JsonlRecorder(self.options.record_path)
        self.sessions.add_inactive_listener(self.hub.drop_session)

    def now(self) -> datetime:
        return self._now()

    def handle_source_event(self, event: SourceEvent) -> list[dict[str, Any]]:
        if self.recorder is not None:
            self.recorder.record(event)
        messages = self.normalizer.handle(event)
        for message in messages:
            validate_message(message)
            self.hub.publish(message)
        return messages

    def close(self) -> None:
        self.hub.close()
        if self.recorder is not None:
            self.recorder.close()
