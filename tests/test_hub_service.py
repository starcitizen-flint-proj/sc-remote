from __future__ import annotations

import asyncio
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from sc_remote.contracts import validate_message
from sc_remote.normalize import Normalizer
from sc_remote.recording import JsonlRecorder
from sc_remote.service import RemoteService, ServiceOptions
from sc_remote.telemetry import (
    ConnectionOpened,
    FrameReceived,
    JsonlReplaySource,
    MockTelemetrySource,
    SourceEvent,
)

T0 = datetime(2026, 12, 20, tzinfo=UTC)


def _frame(sequence: str, **extra: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "header": {"sequence": sequence, "game_time_unix_ms": "1766188800000"},
        "game": {"state": "GAME_STATE_IN_GAME", "menu_open": False},
    }
    payload.update(extra)
    return payload


def test_hub_subscriber_late_join_and_slow_client_isolation() -> None:
    service = RemoteService(options=ServiceOptions(max_client_queue=2))
    service.handle_source_event(ConnectionOpened("conn-hub-1", T0))
    first_messages = service.handle_source_event(FrameReceived(_frame("1"), T0))
    assert first_messages and first_messages[0]["type"] == "snapshot"

    async def run() -> None:
        late = service.hub.subscribe("sess-late")
        queued = await late.queue.get()
        assert queued["type"] == "snapshot"
        assert queued["state_version"] == 1
        service.hub.unsubscribe(late)

        slow = service.hub.subscribe("sess-slow")
        fast = service.hub.subscribe("sess-fast")
        # 清掉刚加入时自动入队的快照
        for subscriber in (slow, fast):
            while not subscriber.queue.empty():
                await subscriber.queue.get()

        delta = {
            "schema_version": 1,
            "type": "delta",
            "game_connection_id": "conn-hub-1",
            "base_version": 1,
            "state_version": 2,
            "sent_at": "2026-12-20T00:00:00.050Z",
            "changes": {"frame": {"duplicate": True}},
        }
        validate_message(delta)

        assert service.hub.publish(delta) == []
        assert (await fast.queue.get())["type"] == "delta"
        # fast 消费掉，slow 不消费；再发一条 slow 队列满被断开
        assert service.hub.publish(delta) == []
        assert (await fast.queue.get())["type"] == "delta"
        dropped = service.hub.publish(delta)
        assert dropped == [slow]
        assert slow.closed.is_set()
        assert (await fast.queue.get())["type"] == "delta"
        assert service.hub.subscriber_count == 1  # fast；slow 已被移除
        assert service.hub.publish(delta) == []
        await fast.queue.get()

        service.hub.unsubscribe(fast)
        assert service.hub.subscriber_count == 0

    asyncio.run(run())
    service.close()


def test_slow_client_does_not_block_other_subscribers_or_publish() -> None:
    async def run() -> None:
        normalizer = Normalizer()
        normalizer.handle(ConnectionOpened("conn-slow", T0))
        normalizer.handle(FrameReceived(_frame("1"), T0))
        from sc_remote.hub import RealtimeHub

        hub = RealtimeHub(normalizer, max_queue=1)
        slow = hub.subscribe("sess-slow")
        # 清空自动快照，然后不消费
        while not slow.queue.empty():
            await slow.queue.get()
        fast = hub.subscribe("sess-fast")
        while not fast.queue.empty():
            await fast.queue.get()

        first = {"type": "delta", "state_version": 2}
        second = {"type": "delta", "state_version": 3}
        assert hub.publish(first) == []
        assert (await fast.queue.get()) == first
        dropped = hub.publish(second)
        assert dropped == [slow]
        assert (await fast.queue.get()) == second
        assert hub.subscriber_count == 1

        hub.drop_session("sess-fast")
        assert fast.closed.is_set()
        assert hub.subscriber_count == 0

    asyncio.run(run())


def test_game_reconnect_pushes_new_snapshot_after_old_state() -> None:
    service = RemoteService()
    source = MockTelemetrySource(
        [
            ConnectionOpened("conn-a", T0),
            FrameReceived(_frame("10"), T0),
            ConnectionOpened("conn-b", T0 + timedelta(seconds=1)),
            FrameReceived(_frame("20"), T0 + timedelta(seconds=1)),
        ]
    )
    messages: list[dict[str, Any]] = []
    for event in source:
        messages.extend(service.handle_source_event(event))

    async def collect() -> list[dict[str, Any]]:
        subscriber = service.hub.subscribe("sess")
        got: list[dict[str, Any]] = []
        while not subscriber.queue.empty():
            got.append(await subscriber.queue.get())
        return got

    queued = asyncio.run(collect())
    assert queued[0]["type"] == "snapshot"
    assert queued[0]["game_connection_id"] == "conn-b"
    assert queued[0]["state_version"] == 1
    assert [message["type"] for message in messages] == [
        "snapshot",
        "snapshot",
    ]
    service.close()


def test_recorder_writes_replayable_jsonl_without_secrets(tmp_path: Path) -> None:
    path = tmp_path / "recordings" / "session.jsonl"
    recorder = JsonlRecorder(path)
    events: list[SourceEvent] = [
        ConnectionOpened("conn-rec", T0),
        FrameReceived(_frame("1"), T0),
        FrameReceived(_frame("2"), T0 + timedelta(milliseconds=50)),
    ]
    for event in events:
        recorder.record(event)
    recorder.close()
    lines = path.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 3
    assert "passphrase" not in path.read_text(encoding="utf-8").lower()

    replay = list(JsonlReplaySource(path))
    assert len(replay) == 3
    assert isinstance(replay[0], ConnectionOpened)
    assert replay[0].connection_id == "conn-rec"

    # 重建相同事件流与录制回放结果一致
    direct = RemoteService()
    replayed = RemoteService()
    direct_messages: list[dict[str, Any]] = []
    replay_messages: list[dict[str, Any]] = []
    for event in events:
        direct_messages.extend(direct.handle_source_event(event))
    for event in replay:
        replay_messages.extend(replayed.handle_source_event(event))
    assert direct_messages == replay_messages
    assert direct.normalizer.state == replayed.normalizer.state
    direct.close()
    replayed.close()
