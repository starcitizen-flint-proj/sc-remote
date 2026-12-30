"""浏览器面板 HTTP/WS 应用（不含管理接口）。"""

from __future__ import annotations

import asyncio
import contextlib
import json
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException
from starlette.responses import Response

from .actions import ActionRequest
from .contracts import ContractViolation, validate_message
from .hub import Subscriber
from .service import RemoteService
from .sessions import SessionRecord
from .web_security import panel_origin_allowed

SESSION_COOKIE = "sc_remote_session"
PAIR_COOKIE = "sc_remote_pair_pending"
PAIR_COOKIE_PATH = "/api/pair"


def error_response(
    code: str,
    message: str,
    *,
    status_code: int = 400,
    request_id: str | None = None,
) -> JSONResponse:
    payload: dict[str, Any] = {
        "schema_version": 2,
        "type": "error",
        "code": code,
        "message": message,
    }
    if request_id is not None:
        payload["request_id"] = request_id
    return JSONResponse(status_code=status_code, content=payload)


def _error_message(code: str, message: str, request_id: str | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "schema_version": 2,
        "type": "error",
        "code": code,
        "message": message,
    }
    if request_id is not None:
        payload["request_id"] = request_id
    validate_message(payload)
    return payload


def get_session(service: RemoteService, token: str | None) -> SessionRecord | None:
    return service.sessions.authenticate(token, service.now())


def create_panel_app(service: RemoteService, *, static_dir: Path | None = None) -> FastAPI:
    app = FastAPI(title="sc-remote panel", docs_url=None, redoc_url=None, openapi_url=None)

    if static_dir is not None and (static_dir / "index.html").is_file():
        assets_dir = static_dir / "assets"
        if assets_dir.is_dir():
            app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

        @app.get("/", include_in_schema=False)
        async def index() -> FileResponse:
            return FileResponse(static_dir / "index.html")

        @app.get("/pair", include_in_schema=False)
        async def pair_page() -> FileResponse:
            return FileResponse(static_dir / "index.html")

    @app.get("/api/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/api/themes")
    async def themes(request: Request) -> Response:
        session = get_session(service, request.cookies.get(SESSION_COOKIE))
        if session is None:
            return error_response("unauthenticated", "会话无效或已失效", status_code=401)
        response = JSONResponse(content=service.themes.as_dict())
        response.headers["Cache-Control"] = "no-store"
        return response

    def pack_headers(response: Response, cache_control: str = "private, no-store") -> Response:
        response.headers["Cache-Control"] = cache_control
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.get("/api/ui-packs")
    async def ui_packs(request: Request) -> Response:
        session = get_session(service, request.cookies.get(SESSION_COOKIE))
        if session is None:
            response = error_response("unauthenticated", "会话无效或已失效", status_code=401)
            return pack_headers(response)
        return pack_headers(JSONResponse(content=service.ui_packs.as_dict()))

    @app.get("/api/ui-packs/{pack_id}/{revision}/manifest")
    async def ui_pack_manifest(request: Request, pack_id: str, revision: str) -> Response:
        session = get_session(service, request.cookies.get(SESSION_COOKIE))
        if session is None:
            response = error_response("unauthenticated", "会话无效或已失效", status_code=401)
            return pack_headers(response)
        pack = service.ui_packs.get(pack_id, revision)
        if pack is None:
            response = error_response("not_found", "外观包不存在或修订已失效", status_code=404)
            return pack_headers(response)
        return pack_headers(JSONResponse(content=pack.manifest_payload()))

    @app.get("/api/ui-packs/{pack_id}/{revision}/assets/{asset_path:path}")
    async def ui_pack_asset(
        request: Request, pack_id: str, revision: str, asset_path: str
    ) -> Response:
        session = get_session(service, request.cookies.get(SESSION_COOKIE))
        if session is None:
            response = error_response("unauthenticated", "会话无效或已失效", status_code=401)
            return pack_headers(response)
        pack = service.ui_packs.get(pack_id, revision)
        if pack is None:
            return pack_headers(Response(status_code=404, content=b""))
        found = pack.asset(asset_path)
        if found is None:
            return pack_headers(Response(status_code=404, content=b""))
        content, media_type = found
        return pack_headers(Response(content=content, media_type=media_type))

    @app.post("/api/pair/request")
    async def pair_request(request: Request) -> Response:
        if not panel_origin_allowed(service.access, request.headers.get("origin")):
            return error_response("origin_mismatch", "请求来源校验失败", status_code=403)
        try:
            payload: Any = await request.json()
        except Exception:
            return error_response("invalid_request", "请求体不是合法 JSON")
        try:
            validate_message(payload)
        except ContractViolation:
            return error_response("invalid_request", "配对请求不符合契约")
        if not isinstance(payload, dict) or payload.get("type") != "pair.request":
            return error_response("invalid_request", "配对请求类型不匹配")
        request_id = str(payload["request_id"])
        raw_label = payload.get("device_label")
        device_label = raw_label if isinstance(raw_label, str) else None
        pairing, error_code = service.sessions.submit_pair_request(
            request_id=request_id,
            device_label=device_label,
            now=service.now(),
        )
        if pairing is None or error_code is not None:
            return error_response(
                error_code or "pairing_closed",
                "配对窗口未开启或已过期",
                status_code=403,
                request_id=request_id,
            )
        pending = service.sessions.pending_message(pairing)
        validate_message(pending)
        response = JSONResponse(content=pending)
        response.set_cookie(
            PAIR_COOKIE,
            pairing.pending_token,
            max_age=service.options.pairing_window_seconds,
            httponly=True,
            samesite="strict",
            path=PAIR_COOKIE_PATH,
        )
        return response

    @app.get("/api/pair/status")
    async def pair_status(request: Request) -> Response:
        token = request.cookies.get(PAIR_COOKIE)
        if not token:
            return error_response("unauthenticated", "没有待确认的配对请求", status_code=401)
        poll = service.sessions.poll_pairing(token, now=service.now())
        if poll is None:
            response = error_response("unauthenticated", "配对请求不存在", status_code=401)
            response.delete_cookie(PAIR_COOKIE, path=PAIR_COOKIE_PATH)
            return response
        if poll.pending:
            return JSONResponse(status_code=202, content={"status": "pending"})
        message = poll.message
        if message is None:  # pragma: no cover - poll_pairing 在非 pending 时必有 message
            return error_response("internal_error", "配对状态缺失", status_code=500)
        validate_message(message)
        response = JSONResponse(content=message)
        response.delete_cookie(PAIR_COOKIE, path=PAIR_COOKIE_PATH)
        if poll.session_token is not None:
            response.set_cookie(
                SESSION_COOKIE,
                poll.session_token,
                max_age=poll.session_max_age_seconds or service.options.session_ttl_seconds,
                httponly=True,
                samesite="strict",
                path="/",
            )
        return response

    @app.get("/api/session")
    async def session_state(request: Request) -> Response:
        session = get_session(service, request.cookies.get(SESSION_COOKIE))
        if session is None:
            return error_response("unauthenticated", "会话无效或已失效", status_code=401)
        message = service.sessions.session_state_message(session)
        validate_message(message)
        return JSONResponse(content=message)

    @app.websocket("/ws")
    async def websocket_endpoint(websocket: WebSocket) -> None:
        if not panel_origin_allowed(service.access, websocket.headers.get("origin")):
            # 先接受再以应用层关闭码关闭，浏览器才能收到 4401/4403 并停止重连。
            await websocket.accept()
            await websocket.close(code=4403)
            return
        session = get_session(service, websocket.cookies.get(SESSION_COOKIE))
        if session is None:
            await websocket.accept()
            await websocket.close(code=4401)
            return
        await websocket.accept()
        subscriber = service.hub.subscribe(session.session_id)
        close_task = asyncio.create_task(subscriber.closed.wait())
        sender = asyncio.create_task(_sender_loop(websocket, subscriber))
        receiver = asyncio.create_task(_receiver_loop(websocket, service, session, subscriber))
        try:
            await asyncio.wait(
                {sender, receiver, close_task},
                return_when=asyncio.FIRST_COMPLETED,
            )
        finally:
            for task in (sender, receiver, close_task):
                task.cancel()
            await asyncio.gather(sender, receiver, close_task, return_exceptions=True)
            service.hub.unsubscribe(subscriber)
            current = service.sessions.get_session(session.session_id)
            close_code = (
                1000
                if current is not None
                and current.state == "active"
                and service.now() < current.expires_at
                else 4401
            )
            with contextlib.suppress(RuntimeError, WebSocketDisconnect):
                await websocket.close(code=close_code)

    return app


async def _sender_loop(websocket: WebSocket, subscriber: Subscriber) -> None:
    try:
        while True:
            message = await subscriber.queue.get()
            await websocket.send_json(message)
    except WebSocketDisconnect, RuntimeError, HTTPException:
        subscriber.closed.set()


async def _receiver_loop(
    websocket: WebSocket,
    service: RemoteService,
    session: SessionRecord,
    subscriber: Subscriber,
) -> None:
    while True:
        try:
            raw = await websocket.receive_text()
        except WebSocketDisconnect:
            subscriber.closed.set()
            return
        try:
            message: Any = json.loads(raw)
        except json.JSONDecodeError:
            service.hub.send_to(
                subscriber,
                _error_message("invalid_request", "消息不是合法 JSON"),
            )
            continue
        if not isinstance(message, dict):
            service.hub.send_to(
                subscriber,
                _error_message("invalid_request", "消息必须是 JSON 对象"),
            )
            continue
        message_type = message.get("type")
        if message_type == "snapshot.request":
            try:
                validate_message(message)
            except ContractViolation:
                service.hub.send_to(
                    subscriber,
                    _error_message("invalid_request", "快照请求不符合契约"),
                )
                continue
            if service.normalizer.current_snapshot() is None:
                request_id = message.get("request_id")
                service.hub.send_to(
                    subscriber,
                    _error_message(
                        "snapshot_required",
                        "当前没有可用的状态快照",
                        str(request_id) if isinstance(request_id, str) else None,
                    ),
                )
            else:
                service.hub.resend_snapshot(subscriber)
            continue
        if message_type == "action.command":
            try:
                validate_message(message)
            except ContractViolation:
                request_id = message.get("request_id")
                service.hub.send_to(
                    subscriber,
                    _error_message(
                        "invalid_request",
                        "动作命令不符合契约",
                        str(request_id) if isinstance(request_id, str) else None,
                    ),
                )
                continue
            raw_hold = message.get("hold_ms")
            action_request = ActionRequest(
                session_id=session.session_id,
                request_id=str(message["request_id"]),
                action_name=str(message["action_name"]),
                hold_ms=raw_hold if isinstance(raw_hold, int) else None,
            )
            result = await service.actions.execute(action_request)
            # 仅返回给发起客户端，不改变其他客户端状态；所有校验在 Action Guard 内完成。
            service.hub.send_to(subscriber, result)
            continue
        request_id = message.get("request_id")
        service.hub.send_to(
            subscriber,
            _error_message(
                "invalid_request",
                "不支持的消息类型",
                str(request_id) if isinstance(request_id, str) else None,
            ),
        )
        # session 参数保留给后续控制权限/审计接入；当前阶段只读。
        _ = session
