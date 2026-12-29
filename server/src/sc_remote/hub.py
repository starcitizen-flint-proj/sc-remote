"""WebSocket 多客户端订阅、独立有界队列与慢客户端隔离。"""

from __future__ import annotations

import asyncio
import copy
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from .context import ContextEngine

from .normalize import Normalizer
from .timestamps import parse_timestamp


@dataclass(eq=False)
class Subscriber:
    session_id: str
    queue: asyncio.Queue[dict[str, Any]]
    closed: asyncio.Event = field(default_factory=asyncio.Event)

    def try_enqueue(self, message: dict[str, Any]) -> bool:
        if self.closed.is_set():
            return False
        try:
            self.queue.put_nowait(message)
        except asyncio.QueueFull:
            return False
        return True


class RealtimeHub:
    """向每个已授权客户端维护独立队列；队列满即断开慢客户端，不阻塞发布。"""

    def __init__(
        self,
        normalizer: Normalizer,
        *,
        max_queue: int = 128,
        context_engine: ContextEngine | None = None,
    ) -> None:
        if max_queue < 1:
            raise ValueError("max_queue 必须大于 0")
        self._normalizer = normalizer
        self._max_queue = max_queue
        self._context_engine = context_engine
        self._action_specs_message: dict[str, Any] | None = None
        self._subscribers: list[Subscriber] = []

    @property
    def subscriber_count(self) -> int:
        return len(self._subscribers)

    def remember_action_specs(self, message: dict[str, Any] | None) -> None:
        """保存最新动作规格快照，供后续新订阅在初始消息后补发。"""
        self._action_specs_message = copy.deepcopy(message) if message is not None else None

    def has_live_action_specs(self) -> bool:
        message = self._action_specs_message
        if message is None:
            return False
        return bool(message.get("game_connection_id")) or bool(message.get("actions"))

    def subscribe(self, session_id: str) -> Subscriber:
        initial: list[dict[str, Any]] = []
        snapshot = self._normalizer.current_snapshot()
        if snapshot is not None:
            initial.append(snapshot)
            if self._context_engine is not None:
                replay = self._context_engine.replay_for_subscriber(
                    snapshot["state_version"],
                    parse_timestamp(snapshot["sent_at"]),
                )
                if replay is not None:
                    initial.append(replay)
        if self._action_specs_message is not None:
            initial.append(self._action_specs_message)
        # 初始订阅不可因历史补发而被误判为慢客户端。
        capacity = max(self._max_queue, len(initial), 1)
        subscriber = Subscriber(session_id=session_id, queue=asyncio.Queue(maxsize=capacity))
        for message in initial:
            subscriber.queue.put_nowait(message)
        self._subscribers.append(subscriber)
        return subscriber

    def unsubscribe(self, subscriber: Subscriber) -> None:
        subscriber.closed.set()
        if subscriber in self._subscribers:
            self._subscribers.remove(subscriber)

    def _drop(self, subscriber: Subscriber) -> None:
        subscriber.closed.set()
        if subscriber in self._subscribers:
            self._subscribers.remove(subscriber)

    def publish(self, message: dict[str, Any]) -> list[Subscriber]:
        """广播消息并返回因队列无法容纳而被断开的慢客户端。"""
        dropped: list[Subscriber] = []
        for subscriber in list(self._subscribers):
            if not subscriber.try_enqueue(message):
                self._drop(subscriber)
                dropped.append(subscriber)
        return dropped

    def send_to(self, subscriber: Subscriber, message: dict[str, Any]) -> bool:
        """按 request_id 定向返回给发起客户端；失败即断开该客户端。"""
        if subscriber.try_enqueue(message):
            return True
        self._drop(subscriber)
        return False

    def resend_snapshot(self, subscriber: Subscriber) -> bool:
        snapshot = self._normalizer.current_snapshot()
        if snapshot is None:
            return True
        return self.send_to(subscriber, snapshot)

    def drop_session(self, session_id: str) -> None:
        for subscriber in list(self._subscribers):
            if subscriber.session_id == session_id:
                self._drop(subscriber)

    def send_to_session(self, session_id: str, message: dict[str, Any]) -> None:
        """向同一会话的所有连接推送定向消息（如权限变更）；失败按慢客户端断开。"""
        for subscriber in list(self._subscribers):
            if subscriber.session_id == session_id and not subscriber.try_enqueue(message):
                self._drop(subscriber)

    def close(self) -> None:
        for subscriber in list(self._subscribers):
            subscriber.closed.set()
        self._subscribers.clear()
