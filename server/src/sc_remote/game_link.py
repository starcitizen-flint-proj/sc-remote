"""游戏本机 gRPC GameLink：仅回环、Bearer 认证、白名单读取、流读取与重连退避。"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import random
import secrets
from collections.abc import Awaitable, Callable, Mapping
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

import grpc
from google.protobuf.json_format import MessageToDict
from google.protobuf.message import Message

from .actions import ActionTransportError, ActionTransportResponse, TriggerableActionSpec
from .config import Passphrase
from .generated.sc.game.telemetry.v1 import api_pb2, api_pb2_grpc
from .telemetry import ConnectionClosed, ConnectionOpened, FrameReceived, SourceEvent

ConnectionState = Literal["disconnected", "connecting", "connected", "unauthenticated"]
StubFactory = Callable[[str], tuple[Any, Any]]
EmitFn = Callable[[SourceEvent], Awaitable[None]]

LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}
AUTH_RETRY_GAP_S = 1.0
BACKOFF_MIN_S = 1.0
BACKOFF_MAX_S = 30.0
BACKOFF_JITTER = 0.2


def utcnow() -> datetime:
    return datetime.now(UTC)


def parse_loopback_endpoint(endpoint: str) -> tuple[str, int]:
    """解析游戏端点并强制为本机回环地址；只接受明文 h2c。"""
    text = endpoint.strip()
    if "://" in text:
        scheme, rest = text.split("://", 1)
        if scheme.lower() != "http":
            raise ValueError("游戏端点只允许明文 http（仅本机回环）")
        text = rest
    if "/" in text:
        text = text.split("/", 1)[0]
    if text.startswith("["):
        end = text.find("]")
        if end < 0 or end + 1 >= len(text) or text[end + 1] != ":":
            raise ValueError("游戏端点格式不合法")
        host = text[1:end]
        port_text = text[end + 2 :]
    else:
        if ":" not in text:
            raise ValueError("游戏端点必须包含端口")
        host, port_text = text.rsplit(":", 1)
    host = host.lower()
    if host not in LOOPBACK_HOSTS:
        raise ValueError("游戏端点必须为本机回环地址（127.0.0.1 / localhost / ::1）")
    if not port_text.isdigit():
        raise ValueError("游戏端口必须是数字")
    port = int(port_text)
    if not 1 <= port <= 65535:
        raise ValueError("游戏端口超出范围")
    return host, port


def retry_delay(
    attempt: int,
    *,
    base: float = BACKOFF_MIN_S,
    cap: float = BACKOFF_MAX_S,
    jitter: float = BACKOFF_JITTER,
    rng: random.Random | None = None,
) -> float:
    exponent = max(0, min(attempt, 16))
    delay = min(cap, base * (2**exponent))
    if jitter <= 0:
        return delay
    generator = rng if rng is not None else random.Random()
    return delay * (1.0 + generator.uniform(-jitter, jitter))


def message_to_dict(message: Message) -> dict[str, Any]:
    """保留 proto 字段名与无 presence 默认值，带 presence 字段缺失语义不变。"""
    result = MessageToDict(
        message,
        preserving_proto_field_name=True,
        always_print_fields_with_no_presence=True,
    )
    if not isinstance(result, dict):
        raise ValueError("proto 消息无法转换为 JSON 对象")
    return dict(result)


def _rpc_code_name(exc: Exception) -> str | None:
    code_getter = getattr(exc, "code", None)
    if not callable(code_getter):
        return None
    try:
        code = code_getter()
    except Exception:  # pragma: no cover - 防御异常实现
        return None
    name = getattr(code, "name", None)
    return str(name) if name is not None else str(code)


def classify_error(exc: Exception) -> str:
    code = _rpc_code_name(exc)
    if code == "UNAUTHENTICATED":
        return "unauthenticated"
    if code == "RESOURCE_EXHAUSTED":
        return "rate_limited"
    if code == "UNAVAILABLE":
        return "unavailable"
    if code == "DEADLINE_EXCEEDED":
        return "deadline_exceeded"
    if code == "INTERNAL":
        details_getter = getattr(exc, "details", None)
        details = ""
        if callable(details_getter):
            try:
                raw_details = details_getter()
                if isinstance(raw_details, str):
                    details = raw_details
            except Exception:  # pragma: no cover - 防御异常实现
                details = ""
        if details.startswith("failed to decode Protobuf message"):
            return "malformed_frame"
        return "rpc"
    return "rpc" if code is not None else "connect"


def _default_stub_factory(endpoint: str) -> tuple[Any, Any]:
    channel = grpc.aio.insecure_channel(endpoint)
    # 生成的 grpc stub 类没有类型注解；只忽略这一处调用检查。
    stub = api_pb2_grpc.GameTelemetryServiceStub(channel)  # type: ignore[no-untyped-call]
    return channel, stub


class GrpcGameLink:
    """单个游戏遥测连接任务：按来源事件流输出到服务层，并维护重连退避。"""

    def __init__(
        self,
        endpoint: str,
        passphrase: Passphrase | None,
        *,
        connect_timeout_s: float = 5.0,
        rpc_timeout_s: float = 5.0,
        action_timeout_s: float = 3.0,
        backoff_base_s: float = BACKOFF_MIN_S,
        backoff_cap_s: float = BACKOFF_MAX_S,
        jitter: float = BACKOFF_JITTER,
        rng: random.Random | None = None,
        now_fn: Callable[[], datetime] = utcnow,
        stub_factory: StubFactory | None = None,
        logger: logging.Logger | None = None,
    ) -> None:
        host, port = parse_loopback_endpoint(endpoint)
        self.endpoint = f"[{host}]:{port}" if host == "::1" else f"{host}:{port}"
        self._passphrase = passphrase
        self._connect_timeout_s = connect_timeout_s
        self._rpc_timeout_s = rpc_timeout_s
        self._action_timeout_s = action_timeout_s
        self._backoff_base_s = backoff_base_s
        self._backoff_cap_s = backoff_cap_s
        self._jitter = jitter
        self._rng = rng
        self._now = now_fn
        self._stub_factory = stub_factory or _default_stub_factory
        self._logger = logger or logging.getLogger("sc_remote.game_link")
        self._state: ConnectionState = "disconnected"
        self._actions: tuple[str, ...] = ()
        self._action_specs: dict[str, TriggerableActionSpec] = {}
        self._connection_id: str | None = None
        self._stub: Any = None

    @property
    def state(self) -> ConnectionState:
        return self._state

    @property
    def actions(self) -> tuple[str, ...]:
        return self._actions

    @property
    def connection_id(self) -> str | None:
        return self._connection_id

    @property
    def action_specs(self) -> Mapping[str, TriggerableActionSpec]:
        return dict(self._action_specs)

    @property
    def has_passphrase(self) -> bool:
        return self._passphrase is not None

    def _clear_connection(self) -> None:
        self._actions = ()
        self._action_specs = {}
        self._connection_id = None
        self._stub = None

    async def trigger_game_action(
        self,
        action_name: str,
        hold_ms: int | None,
    ) -> ActionTransportResponse:
        stub = self._stub
        if stub is None or self._connection_id is None:
            raise ActionTransportError("source_unavailable")
        request = api_pb2.TriggerGameActionRequest(action_name=action_name)
        if hold_ms is not None:
            request.hold_ms = hold_ms
        try:
            response: Any = await stub.TriggerGameAction(
                request,
                timeout=self._action_timeout_s,
                metadata=self._metadata(),
            )
        except Exception as exc:
            raise ActionTransportError(classify_error(exc)) from exc
        return ActionTransportResponse(
            status=int(response.status),
            message=str(response.message),
        )

    def _metadata(self) -> tuple[tuple[str, str], ...]:
        if self._passphrase is None:
            return ()
        return (("authorization", f"Bearer {self._passphrase.reveal()}"),)

    async def run(self, emit: EmitFn, stop: asyncio.Event) -> None:
        attempt = 0
        while not stop.is_set():
            channel: Any = None
            connection_id: str | None = None
            session_started: datetime | None = None
            failure: str | None = None
            self._state = "connecting"
            try:
                channel, stub = self._stub_factory(self.endpoint)
                metadata = self._metadata()
                list_response: Any = await stub.ListTriggerableActions(
                    api_pb2.ListTriggerableActionsRequest(),
                    timeout=self._connect_timeout_s,
                    metadata=metadata,
                )
                actions = getattr(list_response, "actions", ())
                self._action_specs = {
                    str(action.action_name): TriggerableActionSpec(
                        action_name=str(action.action_name),
                        category=str(getattr(action, "category", "")),
                        holdable=bool(getattr(action, "holdable", False)),
                    )
                    for action in actions
                }
                self._actions = tuple(self._action_specs)
                connection_id = f"conn-{secrets.token_hex(8)}"
                session_started = self._now()
                self._connection_id = connection_id
                self._stub = stub
                self._state = "connected"
                self._logger.info("游戏遥测已连接：实时动作白名单 %d 项", len(self._action_specs))
                await emit(ConnectionOpened(connection_id, session_started))
                stream: Any = stub.TelemetryStream(
                    api_pb2.TelemetryStreamRequest(),
                    metadata=metadata,
                )
                async for raw_frame in stream:
                    if stop.is_set():
                        break
                    await emit(FrameReceived(message_to_dict(raw_frame), self._now()))
                reason = "stopped" if stop.is_set() else "stream_ended"
                await emit(ConnectionClosed(connection_id, self._now(), reason))
                connection_id = None
            except asyncio.CancelledError:
                if connection_id is not None:
                    self._clear_connection()
                    self._state = "disconnected"
                    with contextlib.suppress(Exception):
                        await asyncio.shield(
                            emit(ConnectionClosed(connection_id, self._now(), "stopped"))
                        )
                raise
            except Exception as exc:
                failure = classify_error(exc)
                if _rpc_code_name(exc) is None:
                    self._logger.exception("游戏连接处理异常")
                if connection_id is not None:
                    self._clear_connection()
                    self._state = "disconnected"
                    with contextlib.suppress(Exception):
                        await emit(ConnectionClosed(connection_id, self._now(), failure))
                    connection_id = None
            finally:
                self._clear_connection()
                if channel is not None and hasattr(channel, "close"):
                    with contextlib.suppress(Exception):
                        close_result = channel.close()
                        if asyncio.iscoroutine(close_result):
                            await close_result
                if self._state == "connecting":
                    self._state = "disconnected"

            if failure == "unauthenticated":
                self._state = "unauthenticated"
                self._clear_connection()
                self._logger.error("游戏口令被拒绝：停止重连，需更新口令后重启服务")
                return
            if stop.is_set():
                self._state = "disconnected"
                break
            if session_started is not None and self._now() - session_started >= timedelta(
                seconds=1
            ):
                attempt = 0
            delay = (
                AUTH_RETRY_GAP_S
                if failure == "rate_limited"
                else retry_delay(
                    attempt,
                    base=self._backoff_base_s,
                    cap=self._backoff_cap_s,
                    jitter=self._jitter,
                    rng=self._rng,
                )
            )
            attempt += 1
            self._logger.warning(
                "游戏连接中断（%s），%.2f 秒后重连（第 %d 次）",
                failure or "stream_ended",
                delay,
                attempt,
            )
            with contextlib.suppress(TimeoutError):
                await asyncio.wait_for(stop.wait(), timeout=max(delay, 0.0))
        self._clear_connection()
        if self._state != "unauthenticated":
            self._state = "disconnected"


def ensure_loopback_endpoint(endpoint: str) -> str:
    host, port = parse_loopback_endpoint(endpoint)
    return f"[{host}]:{port}" if host == "::1" else f"{host}:{port}"


__all__ = [
    "GrpcGameLink",
    "classify_error",
    "ensure_loopback_endpoint",
    "message_to_dict",
    "parse_loopback_endpoint",
    "retry_delay",
]
