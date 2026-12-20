from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field
from types import SimpleNamespace
from typing import Any

import grpc
import pytest
from sc_remote.actions import ActionTransportError
from sc_remote.config import Passphrase
from sc_remote.game_link import (
    GrpcGameLink,
    classify_error,
    ensure_loopback_endpoint,
    message_to_dict,
    parse_loopback_endpoint,
    retry_delay,
)
from sc_remote.generated.sc.game.telemetry.v1 import api_pb2, types_pb2
from sc_remote.service import RemoteService
from sc_remote.telemetry import (
    ConnectionClosed,
    ConnectionOpened,
    FrameReceived,
    SourceEvent,
)


class FakeRpcError(Exception):
    def __init__(self, code: grpc.StatusCode, details: str = "") -> None:
        super().__init__(code.name)
        self._code = code
        self._details = details

    def code(self) -> grpc.StatusCode:
        return self._code

    def details(self) -> str:
        return self._details


class FakeStream:
    def __init__(self, frames: list[Any], gate: asyncio.Event | None = None) -> None:
        self._frames = frames
        self._gate = gate

    def __aiter__(self) -> FakeStream:
        return self

    async def __anext__(self) -> Any:
        if self._gate is not None and not self._gate.is_set():
            await self._gate.wait()
        if not self._frames:
            raise StopAsyncIteration
        return self._frames.pop(0)


@dataclass
class FakeStub:
    calls: list[tuple[str, tuple[tuple[str, str], ...]]]
    list_error: Exception | None = None
    frames: list[Any] | None = None
    stream_actions: list[str] | None = None
    action_holdable: set[str] = field(default_factory=set)
    stream_gate: asyncio.Event | None = None
    action_status: int = 1
    action_message: str = ""
    action_error: Exception | None = None
    action_requests: list[tuple[str, int | None, tuple[tuple[str, str], ...]]] = field(
        default_factory=list
    )

    async def ListTriggerableActions(
        self,
        request: Any,
        timeout: float | None = None,
        metadata: tuple[tuple[str, str], ...] | None = None,
    ) -> Any:
        _ = request, timeout
        self.calls.append(("list", tuple(metadata or ())))
        if self.list_error is not None:
            raise self.list_error
        actions = [
            SimpleNamespace(
                action_name=name,
                category="test",
                holdable=name in self.action_holdable,
            )
            for name in (self.stream_actions or ["v_lights"])
        ]
        return SimpleNamespace(actions=actions)

    def TelemetryStream(
        self,
        request: Any,
        metadata: tuple[tuple[str, str], ...] | None = None,
    ) -> FakeStream:
        _ = request
        self.calls.append(("stream", tuple(metadata or ())))
        return FakeStream(list(self.frames or []), gate=self.stream_gate)

    async def TriggerGameAction(
        self,
        request: Any,
        timeout: float | None = None,
        metadata: tuple[tuple[str, str], ...] | None = None,
    ) -> Any:
        _ = timeout
        hold_ms = request.hold_ms if request.HasField("hold_ms") else None
        self.action_requests.append((request.action_name, hold_ms, tuple(metadata or ())))
        if self.action_error is not None:
            raise self.action_error
        return SimpleNamespace(status=self.action_status, message=self.action_message)


def _pb_frame(sequence: int) -> api_pb2.TelemetryStreamResponse:
    frame = api_pb2.TelemetryStreamResponse()
    frame.header.sequence = sequence
    frame.header.game_time_unix_ms = 1766188800000 + sequence
    frame.game.state = types_pb2.GAME_STATE_IN_GAME
    frame.game.menu_open = False
    return frame


@pytest.mark.parametrize(
    ("endpoint", "expected"),
    [
        ("127.0.0.1:2942", ("127.0.0.1", 2942)),
        ("http://127.0.0.1:2942", ("127.0.0.1", 2942)),
        ("localhost:2942/path", ("localhost", 2942)),
        ("[::1]:2942", ("::1", 2942)),
    ],
)
def test_parse_loopback_endpoint_accepts_loopback(endpoint: str, expected: tuple[str, int]) -> None:
    assert parse_loopback_endpoint(endpoint) == expected


@pytest.mark.parametrize(
    "endpoint",
    [
        "192.168.1.20:2942",
        "https://127.0.0.1:2942",
        "127.0.0.1",
        "127.0.0.1:abc",
        "127.0.0.1:0",
        "127.0.0.1:70000",
        "[::1:2942",
    ],
)
def test_parse_loopback_endpoint_rejects_non_loopback_or_malformed(endpoint: str) -> None:
    with pytest.raises(ValueError):
        parse_loopback_endpoint(endpoint)


def test_ensure_loopback_endpoint_format() -> None:
    assert ensure_loopback_endpoint("http://localhost:2942") == "localhost:2942"
    assert ensure_loopback_endpoint("[::1]:2942") == "[::1]:2942"


def test_retry_delay_backoff_and_jitter() -> None:
    assert retry_delay(0, jitter=0) == 1.0
    assert retry_delay(1, jitter=0) == 2.0
    assert retry_delay(5, jitter=0) == 30.0
    assert retry_delay(-3, jitter=0) == 1.0
    value = retry_delay(0, rng=__import__("random").Random(42))
    assert 0.8 <= value <= 1.2


def test_message_to_dict_preserves_fields_and_defaults() -> None:
    message = _pb_frame(7)
    message.vehicle.state.name = "Aurora"
    data = message_to_dict(message)
    assert data["header"]["sequence"] == "7"
    assert data["game"]["state"] == "GAME_STATE_IN_GAME"
    assert data["game"]["menu_open"] is False
    assert data["vehicle"]["state"]["name"] == "Aurora"


def test_classify_error_maps_grpc_statuses() -> None:
    assert classify_error(FakeRpcError(grpc.StatusCode.UNAUTHENTICATED)) == "unauthenticated"
    assert classify_error(FakeRpcError(grpc.StatusCode.RESOURCE_EXHAUSTED)) == "rate_limited"
    assert classify_error(FakeRpcError(grpc.StatusCode.UNAVAILABLE)) == "unavailable"
    assert classify_error(FakeRpcError(grpc.StatusCode.DEADLINE_EXCEEDED)) == "deadline_exceeded"
    malformed = FakeRpcError(
        grpc.StatusCode.INTERNAL,
        "failed to decode Protobuf message: bad",
    )
    assert classify_error(malformed) == "malformed_frame"
    assert classify_error(FakeRpcError(grpc.StatusCode.INTERNAL, "other")) == "rpc"
    assert classify_error(ValueError("boom")) == "connect"


def test_game_link_success_streams_events_with_expected_metadata() -> None:
    stub = FakeStub(calls=[], frames=[_pb_frame(1), _pb_frame(2)])
    link = GrpcGameLink(
        "127.0.0.1:2942",
        Passphrase("secret-pass"),
        stub_factory=lambda endpoint: (None, stub),
        backoff_base_s=0.0,
        jitter=0.0,
    )
    events: list[SourceEvent] = []
    stop = asyncio.Event()

    async def emit(event: SourceEvent) -> None:
        events.append(event)
        if isinstance(event, ConnectionClosed):
            stop.set()

    asyncio.run(asyncio.wait_for(link.run(emit, stop), timeout=2))
    assert [type(event) for event in events] == [
        ConnectionOpened,
        FrameReceived,
        FrameReceived,
        ConnectionClosed,
    ]
    opened = events[0]
    assert isinstance(opened, ConnectionOpened)
    assert opened.connection_id.startswith("conn-")
    closed = events[-1]
    assert isinstance(closed, ConnectionClosed)
    assert closed.reason == "stream_ended"
    assert link.actions == ()
    assert link.state == "disconnected"
    assert stub.calls[0] == ("list", (("authorization", "Bearer secret-pass"),))
    assert stub.calls[1][0] == "stream"


def test_game_link_feeds_service_normalization() -> None:
    stub = FakeStub(calls=[], frames=[_pb_frame(1)], stream_actions=["v_lights", "v_doors"])
    link = GrpcGameLink(
        "127.0.0.1:2942",
        None,
        stub_factory=lambda endpoint: (None, stub),
        backoff_base_s=0.0,
        jitter=0.0,
    )
    service = RemoteService()
    messages: list[dict[str, Any]] = []
    stop = asyncio.Event()

    async def emit(event: SourceEvent) -> None:
        messages.extend(service.handle_source_event(event))
        if isinstance(event, ConnectionClosed):
            stop.set()

    asyncio.run(asyncio.wait_for(link.run(emit, stop), timeout=2))
    assert [message["type"] for message in messages] == ["snapshot"]
    state = service.normalizer.state
    assert state is not None
    assert state["frame"]["sequence"] == "1"
    assert state["game"]["state"] == "GAME_STATE_IN_GAME"
    assert stub.calls[0] == ("list", ())
    service.close()


def test_game_link_unauthenticated_stops_without_retry(
    caplog: pytest.LogCaptureFixture,
) -> None:
    calls = 0

    def factory(endpoint: str) -> tuple[None, FakeStub]:
        nonlocal calls
        calls += 1
        return None, FakeStub(
            calls=[],
            list_error=FakeRpcError(grpc.StatusCode.UNAUTHENTICATED),
        )

    logger = logging.getLogger("test.game_link.auth")
    caplog.set_level(logging.INFO, logger=logger.name)
    link = GrpcGameLink(
        "127.0.0.1:2942",
        Passphrase("secret-pass"),
        stub_factory=factory,
        logger=logger,
        backoff_base_s=0.0,
        jitter=0.0,
    )
    events: list[SourceEvent] = []

    async def emit(event: SourceEvent) -> None:
        events.append(event)

    asyncio.run(asyncio.wait_for(link.run(emit, asyncio.Event()), timeout=1))
    assert calls == 1
    assert events == []
    assert link.state == "unauthenticated"
    assert link.actions == ()
    assert "secret-pass" not in caplog.text


def test_game_link_retries_on_unavailable_then_connects(
    caplog: pytest.LogCaptureFixture,
) -> None:
    stubs = [
        FakeStub(calls=[], list_error=FakeRpcError(grpc.StatusCode.UNAVAILABLE)),
        FakeStub(calls=[], frames=[_pb_frame(5)]),
    ]
    created: list[FakeStub] = []

    def factory(endpoint: str) -> tuple[None, FakeStub]:
        stub = stubs.pop(0)
        created.append(stub)
        return None, stub

    logger = logging.getLogger("test.game_link.retry")
    caplog.set_level(logging.INFO, logger=logger.name)
    link = GrpcGameLink(
        "127.0.0.1:2942",
        None,
        stub_factory=factory,
        logger=logger,
        backoff_base_s=0.0,
        jitter=0.0,
    )
    events: list[SourceEvent] = []
    stop = asyncio.Event()

    async def emit(event: SourceEvent) -> None:
        events.append(event)
        if isinstance(event, ConnectionClosed):
            stop.set()

    asyncio.run(asyncio.wait_for(link.run(emit, stop), timeout=2))
    assert len(created) == 2
    assert isinstance(events[0], ConnectionOpened)
    assert isinstance(events[1], FrameReceived)
    assert isinstance(events[2], ConnectionClosed)
    assert "unavailable" in caplog.text


def test_game_link_action_specs_and_trigger_during_active_connection() -> None:
    async def run() -> None:
        gate = asyncio.Event()
        stub = FakeStub(
            calls=[],
            frames=[],
            stream_actions=["v_lights", "v_charge"],
            action_holdable={"v_charge"},
            stream_gate=gate,
            action_status=1,
            action_message="done",
        )
        link = GrpcGameLink(
            "127.0.0.1:2942",
            Passphrase("secret-pass"),
            stub_factory=lambda endpoint: (None, stub),
            backoff_base_s=0.0,
            jitter=0.0,
        )
        opened = asyncio.Event()
        stop = asyncio.Event()

        async def emit(event: SourceEvent) -> None:
            if isinstance(event, ConnectionOpened):
                opened.set()

        task = asyncio.create_task(link.run(emit, stop))
        await asyncio.wait_for(opened.wait(), timeout=2)
        assert link.connection_id is not None
        specs = link.action_specs
        assert set(specs) == {"v_lights", "v_charge"}
        assert specs["v_lights"].holdable is False
        assert specs["v_charge"].holdable is True

        response = await link.trigger_game_action("v_charge", 800)
        assert response.status == 1
        assert response.message == "done"
        assert stub.action_requests[0] == (
            "v_charge",
            800,
            (("authorization", "Bearer secret-pass"),),
        )

        await link.trigger_game_action("v_lights", None)
        assert stub.action_requests[1][0] == "v_lights"
        assert stub.action_requests[1][1] is None

        stub.action_error = FakeRpcError(grpc.StatusCode.DEADLINE_EXCEEDED)
        with pytest.raises(ActionTransportError) as error:
            await link.trigger_game_action("v_lights", None)
        assert error.value.kind == "deadline_exceeded"

        stop.set()
        gate.set()
        await asyncio.wait_for(task, timeout=2)
        assert link.connection_id is None
        assert link.action_specs == {}
        with pytest.raises(ActionTransportError) as disconnected:
            await link.trigger_game_action("v_lights", None)
        assert disconnected.value.kind == "source_unavailable"

    asyncio.run(run())
