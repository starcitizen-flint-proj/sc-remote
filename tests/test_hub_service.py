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
    ConnectionClosed,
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
            "schema_version": 2,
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


def _on_foot_frame(sequence: str) -> dict[str, Any]:
    return _frame(
        sequence,
        actor={"state": {"locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT"}},
    )


def _ship_flight_frame(sequence: str) -> dict[str, Any]:
    return _frame(
        sequence,
        vehicle={"state": {"type": "VEHICLE_TYPE_SPACESHIP"}},
        actor={"state": {"locomotion": "ACTOR_LOCOMOTION_STATE_SEATED"}},
    )


async def _drain(subscriber: Any) -> list[dict[str, Any]]:
    got: list[dict[str, Any]] = []
    while not subscriber.queue.empty():
        got.append(await subscriber.queue.get())
    return got


def test_context_event_follows_snapshot_and_late_join_replays() -> None:
    service = RemoteService(options=ServiceOptions(max_client_queue=4))
    service.handle_source_event(ConnectionOpened("conn-ctx", T0))
    messages = service.handle_source_event(FrameReceived(_on_foot_frame("1"), T0))
    assert [message["type"] for message in messages] == ["snapshot", "context.changed"]
    snapshot, context = messages
    assert snapshot["state_version"] == 1
    validate_message(context)
    assert context == {
        "schema_version": 2,
        "type": "context.changed",
        "game_connection_id": "conn-ctx",
        "state_version": 1,
        "context_id": "on_foot",
        "priority": 40,
        "reason": "initial",
        "occurred_at": "2026-12-20T00:00:00.000Z",
    }

    async def collect() -> list[list[dict[str, Any]]]:
        first = service.hub.subscribe("sess-first")
        second = service.hub.subscribe("sess-second")
        got_first = await _drain(first)
        got_second = await _drain(second)
        service.hub.unsubscribe(first)
        service.hub.unsubscribe(second)
        return [got_first, got_second]

    first_messages, second_messages = asyncio.run(collect())
    assert [message["type"] for message in first_messages] == ["snapshot", "context.changed"]
    assert first_messages == second_messages
    assert first_messages[1]["reason"] == "initial"
    assert first_messages[1]["occurred_at"] == snapshot["sent_at"]
    assert "previous_context_id" not in first_messages[1]
    service.close()


def test_context_switch_broadcast_order_and_version() -> None:
    service = RemoteService(options=ServiceOptions(max_client_queue=8))
    service.handle_source_event(ConnectionOpened("conn-switch", T0))
    service.handle_source_event(FrameReceived(_on_foot_frame("1"), T0))

    async def run() -> list[list[dict[str, Any]]]:
        subscriber = service.hub.subscribe("sess-switch")
        initial = await _drain(subscriber)
        assert [message["type"] for message in initial] == ["snapshot", "context.changed"]

        assert service.handle_source_event(
            FrameReceived(_ship_flight_frame("2"), T0 + timedelta(milliseconds=1500))
        )
        first = await _drain(subscriber)
        assert [message["type"] for message in first] == ["delta"]

        switched = service.handle_source_event(
            FrameReceived(_ship_flight_frame("3"), T0 + timedelta(milliseconds=2000))
        )
        second = await _drain(subscriber)
        service.hub.unsubscribe(subscriber)
        return [first, second, switched]

    _, second, switched = asyncio.run(run())
    assert [message["type"] for message in second] == ["delta", "context.changed"]
    assert second == switched
    context = second[1]
    validate_message(context)
    assert context["context_id"] == "ship_flight"
    assert context["previous_context_id"] == "on_foot"
    assert context["reason"] == "priority"
    assert context["state_version"] == 3
    assert context["occurred_at"] == "2026-12-20T00:00:02.000Z"
    service.close()


def test_context_reconnect_resets_and_replays_initial() -> None:
    service = RemoteService()
    service.handle_source_event(ConnectionOpened("conn-a", T0))
    service.handle_source_event(FrameReceived(_on_foot_frame("1"), T0))
    assert service.context.current_context_id == "on_foot"

    closed = service.handle_source_event(ConnectionClosed("conn-a", T0 + timedelta(seconds=1)))
    assert closed == []
    assert service.context.current_context_id is None

    messages: list[dict[str, Any]] = []
    messages.extend(
        service.handle_source_event(ConnectionOpened("conn-b", T0 + timedelta(seconds=2)))
    )
    messages.extend(
        service.handle_source_event(
            FrameReceived(_ship_flight_frame("1"), T0 + timedelta(seconds=2))
        )
    )
    assert [message["type"] for message in messages] == ["snapshot", "context.changed"]
    context = messages[1]
    validate_message(context)
    assert context["game_connection_id"] == "conn-b"
    assert context["context_id"] == "ship_flight"
    assert context["reason"] == "initial"
    assert context["state_version"] == 1
    assert "previous_context_id" not in context

    async def collect() -> list[dict[str, Any]]:
        subscriber = service.hub.subscribe("sess-reconnected")
        got = await _drain(subscriber)
        service.hub.unsubscribe(subscriber)
        return got

    replayed = asyncio.run(collect())
    assert [message["type"] for message in replayed] == ["snapshot", "context.changed"]
    assert replayed[1]["game_connection_id"] == "conn-b"
    assert replayed[1]["reason"] == "initial"
    service.close()


def test_context_events_are_deterministic_across_replay() -> None:
    events: list[SourceEvent] = [
        ConnectionOpened("conn-det", T0),
        FrameReceived(_on_foot_frame("1"), T0),
        FrameReceived(_on_foot_frame("2"), T0 + timedelta(milliseconds=100)),
        FrameReceived(_ship_flight_frame("3"), T0 + timedelta(milliseconds=1600)),
        FrameReceived(_ship_flight_frame("4"), T0 + timedelta(milliseconds=2100)),
        FrameReceived(_ship_flight_frame("5"), T0 + timedelta(milliseconds=2200)),
        ConnectionClosed("conn-det", T0 + timedelta(milliseconds=2300)),
        ConnectionOpened("conn-det-2", T0 + timedelta(milliseconds=2400)),
        FrameReceived(_on_foot_frame("1"), T0 + timedelta(milliseconds=2400)),
    ]

    def run_service() -> list[dict[str, Any]]:
        service = RemoteService()
        messages: list[dict[str, Any]] = []
        for event in events:
            messages.extend(service.handle_source_event(event))
        service.close()
        return messages

    first = run_service()
    second = run_service()
    assert first == second
    context_messages = [message for message in first if message["type"] == "context.changed"]
    assert [(m["context_id"], m["reason"]) for m in context_messages] == [
        ("on_foot", "initial"),
        ("ship_flight", "priority"),
        ("on_foot", "initial"),
    ]
    for message in first:
        validate_message(message)


class _LiveActionTransport:
    def __init__(self) -> None:
        from sc_remote.actions import TriggerableActionSpec

        self.connection_id: str | None = "conn-live-spec"
        self._specs = {
            "v_lights": TriggerableActionSpec("v_lights", "lights_controller", False),
            "v_charge": TriggerableActionSpec("v_charge", "resource_network", True),
        }

    @property
    def action_specs(self) -> dict[str, Any]:
        return dict(self._specs)

    async def trigger_game_action(self, action_name: str, hold_ms: int | None) -> Any:
        from sc_remote.actions import ActionTransportResponse

        return ActionTransportResponse(status=1, message="")


def test_action_specs_broadcast_replay_and_clear_on_disconnect() -> None:
    service = RemoteService()
    transport = _LiveActionTransport()
    service.set_action_transport(transport)

    opened = service.handle_source_event(ConnectionOpened("conn-live-spec", T0))
    assert [message["type"] for message in opened] == ["action.specs"]
    specs_message = opened[0]
    validate_message(specs_message)
    assert specs_message["game_connection_id"] == "conn-live-spec"
    assert specs_message["sent_at"] == "2026-12-20T00:00:00.000Z"
    assert specs_message["actions"] == [
        {"action_name": "v_charge", "category": "resource_network", "holdable": True},
        {"action_name": "v_lights", "category": "lights_controller", "holdable": False},
    ]

    snapshots = service.handle_source_event(FrameReceived(_frame("1"), T0))
    assert snapshots and snapshots[0]["type"] == "snapshot"

    async def collect() -> list[dict[str, Any]]:
        subscriber = service.hub.subscribe("sess-spec")
        got: list[dict[str, Any]] = []
        while not subscriber.queue.empty():
            got.append(await subscriber.queue.get())
        service.hub.unsubscribe(subscriber)
        return got

    replayed = asyncio.run(collect())
    assert [message["type"] for message in replayed] == ["snapshot", "action.specs"]
    assert replayed[1] == specs_message

    closed = service.handle_source_event(
        ConnectionClosed("conn-live-spec", T0 + timedelta(seconds=1))
    )
    assert [message["type"] for message in closed] == ["action.specs"]
    clear_message = closed[0]
    validate_message(clear_message)
    assert clear_message["actions"] == []
    assert "game_connection_id" not in clear_message
    assert clear_message["sent_at"] == "2026-12-20T00:00:01.000Z"

    # 已清空后重复退出来源不再重复广播清空消息
    again = service.handle_source_event(
        ConnectionClosed("conn-live-spec", T0 + timedelta(seconds=2))
    )
    assert again == []
    service.close()
