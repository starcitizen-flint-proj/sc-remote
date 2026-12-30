"""服务组合层：把会话、访问控制、录制、规范化与广播连在一起。"""

from __future__ import annotations

from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from .access import AccessController, ListenerSettings
from .actions import ActionGuard, ActionTransport, TriggerableActionSpec
from .context import ContextEngine
from .context_rules import builtin_context_rules
from .contracts import validate_message
from .hub import RealtimeHub
from .normalize import Normalizer
from .recording import JsonlRecorder
from .sessions import SessionManager, SessionRecord
from .telemetry import ConnectionClosed, ConnectionOpened, FrameReceived, SourceEvent
from .themes import load_theme_catalog
from .timestamps import format_timestamp
from .ui_packs import load_ui_pack_catalog


def utcnow() -> datetime:
    return datetime.now(UTC)


@dataclass
class ServiceOptions:
    listeners: ListenerSettings = field(default_factory=ListenerSettings)
    session_ttl_seconds: int = 8 * 3600
    pairing_window_seconds: int = 120
    max_client_queue: int = 128
    record_path: Path | None = None
    theme_dir: Path | None = None
    ui_packs_dir: Path | None = None
    ui_pack_settings_dir: Path | None = None


class RemoteService:
    def __init__(
        self,
        *,
        options: ServiceOptions | None = None,
        now_fn: Callable[[], datetime] = utcnow,
        normalizer: Normalizer | None = None,
        context_engine: ContextEngine | None = None,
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
        self.context = context_engine or ContextEngine(builtin_context_rules())
        self.hub = RealtimeHub(
            self.normalizer,
            max_queue=self.options.max_client_queue,
            context_engine=self.context,
        )
        self.recorder: JsonlRecorder | None = None
        if self.options.record_path is not None:
            self.recorder = JsonlRecorder(self.options.record_path)
        self.sessions.add_inactive_listener(self.hub.drop_session)
        self.sessions.add_state_listener(self._on_session_state)
        self.actions = ActionGuard(self.sessions, now_fn=now_fn)
        self.themes = load_theme_catalog(user_dir=self.options.theme_dir)
        self.ui_packs = load_ui_pack_catalog(
            user_dir=self.options.ui_packs_dir,
            settings_dir=self.options.ui_pack_settings_dir,
        )

    def _on_session_state(self, session: SessionRecord) -> None:
        message = self.sessions.session_state_message(session)
        validate_message(message)
        self.hub.send_to_session(session.session_id, message)

    def set_action_transport(
        self,
        transport: ActionTransport | None,
        *,
        live_enabled: bool | None = None,
    ) -> None:
        self.actions.set_transport(transport, live_enabled=live_enabled)

    def now(self) -> datetime:
        return self._now()

    def handle_source_event(self, event: SourceEvent) -> list[dict[str, Any]]:
        if self.recorder is not None:
            self.recorder.record(event)
        messages = self.normalizer.handle(event)
        if isinstance(event, ConnectionOpened):
            self.context.connection_opened(event.connection_id)
        elif isinstance(event, ConnectionClosed):
            if self.normalizer.connection_id is None:
                self.context.connection_closed()
        elif isinstance(event, FrameReceived):
            state = self.normalizer.state_view()
            if state is not None:
                messages.extend(
                    transition.to_message()
                    for transition in self.context.observe(
                        state,
                        self.normalizer.state_version,
                        event.received_at,
                    )
                )
        if (
            isinstance(event, ConnectionOpened)
            and self.actions.live_connection_id == event.connection_id
        ):
            specs_message = self._build_action_specs_message(
                event.connection_id,
                self.actions.current_action_specs(),
                event.opened_at,
            )
            self.hub.remember_action_specs(specs_message)
            messages.append(specs_message)
        elif isinstance(event, ConnectionClosed) and self.hub.has_live_action_specs():
            clear_message = self._build_action_specs_message(None, {}, event.closed_at)
            self.hub.remember_action_specs(clear_message)
            messages.append(clear_message)
        for message in messages:
            validate_message(message)
            self.hub.publish(message)
        return messages

    def _build_action_specs_message(
        self,
        connection_id: str | None,
        specs: Mapping[str, TriggerableActionSpec],
        sent_at: datetime,
    ) -> dict[str, Any]:
        actions = [
            {
                "action_name": spec.action_name,
                "category": spec.category,
                "holdable": spec.holdable,
            }
            for spec in sorted(specs.values(), key=lambda item: item.action_name)
        ]
        message: dict[str, Any] = {
            "schema_version": 2,
            "type": "action.specs",
            "sent_at": format_timestamp(sent_at),
            "actions": actions,
        }
        if connection_id is not None:
            message["game_connection_id"] = connection_id
        return message

    def close(self) -> None:
        self.hub.close()
        if self.recorder is not None:
            self.recorder.close()
