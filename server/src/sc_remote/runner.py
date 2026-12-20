"""服务进程启动：管理入口 + 动态切换的本机/局域网面板监听 + 游戏来源任务。"""

from __future__ import annotations

import asyncio
import contextlib
import logging
from pathlib import Path
from typing import Any

import uvicorn
from fastapi import FastAPI

from .admin_app import create_admin_app
from .config import ServerSettings
from .game_link import GrpcGameLink, parse_loopback_endpoint
from .panel_app import create_panel_app
from .service import RemoteService, ServiceOptions

WEB_DIST = Path(__file__).resolve().parents[3] / "web" / "dist"
LOOPBACK_HOST = "127.0.0.1"
LAN_BIND_HOST = "0.0.0.0"


class Listener:
    """单个 uvicorn 监听器（用于管理入口或面板）。"""

    def __init__(
        self,
        app: FastAPI,
        *,
        host: str,
        port: int,
        log_level: str = "warning",
    ) -> None:
        self.app = app
        self.host = host
        self.port = port
        self._log_level = log_level
        self._server: uvicorn.Server | None = None
        self._task: asyncio.Task[None] | None = None

    async def start(self) -> None:
        if self._server is not None:
            return
        config = uvicorn.Config(
            self.app,
            host=self.host,
            port=self.port,
            log_level=self._log_level,
            access_log=False,
            lifespan="on",
        )
        server = uvicorn.Server(config)
        task = asyncio.create_task(server.serve())
        while not server.started:
            if task.done():
                await task
                raise RuntimeError("监听器启动失败")
            await asyncio.sleep(0.01)
        self._server = server
        self._task = task

    async def stop(self) -> None:
        server, task = self._server, self._task
        self._server = None
        self._task = None
        if server is None or task is None:
            return
        server.should_exit = True
        with contextlib.suppress(asyncio.CancelledError):
            await task


class PanelListenerManager:
    """按局域网开关在回环与局域网绑定之间切换同一个面板端口。"""

    def __init__(self, app: FastAPI, *, port: int, log_level: str = "warning") -> None:
        self._app = app
        self._port = port
        self._log_level = log_level
        self._listener: Listener | None = None
        self._lock = asyncio.Lock()

    @property
    def host(self) -> str | None:
        return self._listener.host if self._listener is not None else None

    async def start(self, *, lan_enabled: bool = False) -> None:
        host = LAN_BIND_HOST if lan_enabled else LOOPBACK_HOST
        async with self._lock:
            if self._listener is not None:
                return
            listener = Listener(self._app, host=host, port=self._port, log_level=self._log_level)
            await listener.start()
            self._listener = listener

    async def switch(self, lan_enabled: bool) -> None:
        target_host = LAN_BIND_HOST if lan_enabled else LOOPBACK_HOST
        async with self._lock:
            if self._listener is not None and self._listener.host == target_host:
                return
            if self._listener is not None:
                await self._listener.stop()
                self._listener = None
            listener = Listener(
                self._app,
                host=target_host,
                port=self._port,
                log_level=self._log_level,
            )
            await listener.start()
            self._listener = listener

    async def stop(self) -> None:
        async with self._lock:
            if self._listener is not None:
                await self._listener.stop()
                self._listener = None


def build_runtime(settings: ServerSettings) -> tuple[RemoteService, FastAPI, FastAPI]:
    parse_loopback_endpoint(settings.game_endpoint)
    service = RemoteService(
        options=ServiceOptions(
            listeners=settings.listener_settings(),
            session_ttl_seconds=settings.session_ttl_seconds,
            pairing_window_seconds=settings.pairing_window_seconds,
            max_client_queue=settings.max_client_queue,
            record_path=settings.record_path,
        )
    )
    panel_app = create_panel_app(service, static_dir=WEB_DIST)
    admin_app = create_admin_app(service)
    return service, panel_app, admin_app


async def serve(
    settings: ServerSettings,
    *,
    logger: logging.Logger | None = None,
    stop_event: asyncio.Event | None = None,
) -> None:
    log = logger or logging.getLogger("sc_remote")
    service, panel_app, admin_app = build_runtime(settings)
    loop = asyncio.get_running_loop()
    panel_manager = PanelListenerManager(panel_app, port=settings.panel_port)
    admin_listener = Listener(
        admin_app,
        host=settings.admin_host,
        port=settings.admin_port,
    )
    stop = stop_event or asyncio.Event()
    game_task: asyncio.Task[None] | None = None

    async def apply_lan(enabled: bool) -> None:
        try:
            await panel_manager.switch(enabled)
        except Exception:
            log.exception("切换面板监听范围失败")

    def on_lan_change(enabled: bool) -> None:
        loop.create_task(apply_lan(enabled))  # noqa: RUF006 - 任务在循环内自行运行

    service.access.add_listener(on_lan_change)
    try:
        await admin_listener.start()
        await panel_manager.start(lan_enabled=False)
        service.access.announce_startup()

        if settings.game_passphrase is not None:
            link = GrpcGameLink(settings.game_endpoint, settings.game_passphrase)
            service.set_action_transport(link)

            async def emit(event: Any) -> None:
                service.handle_source_event(event)

            game_task = asyncio.create_task(link.run(emit, stop))
        else:
            log.warning("未配置游戏口令，游戏连接任务未启动；面板将等待来源数据")

        await stop.wait()
    finally:
        if game_task is not None:
            game_task.cancel()
            await asyncio.gather(game_task, return_exceptions=True)
        await panel_manager.stop()
        await admin_listener.stop()
        service.close()
