"""服务进程启动：管理入口 + 动态切换的本机/局域网面板监听 + 游戏来源任务。"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import socket
from typing import Any

import uvicorn
from fastapi import FastAPI

from .admin_app import create_admin_app
from .config import ServerSettings
from .game_link import GrpcGameLink, parse_loopback_endpoint
from .panel_app import create_panel_app
from .paths import web_dist_dir
from .service import RemoteService, ServiceOptions
from .themes import ThemeCatalogError, load_theme_catalog
from .ui_packs import UiPackCatalogError, load_ui_pack_catalog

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


def _port_available(host: str, port: int) -> bool:
    probe = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        probe.bind((host, port))
        return True
    except OSError:
        return False
    finally:
        probe.close()


def preflight_report(settings: ServerSettings) -> tuple[bool, list[str]]:
    """正式启动前的离线自检：配置、端口、前端构建与可选路径。不输出任何口令。"""
    ok = True
    lines: list[str] = []
    try:
        host, port = parse_loopback_endpoint(settings.game_endpoint)
        lines.append(f"游戏端点：{host}:{port}（仅回环）")
    except ValueError as exc:
        lines.append(f"游戏端点：无效（{exc}）")
        ok = False
    if settings.game_passphrase is None:
        lines.append("游戏口令：未配置（仅启动面板，不连接游戏）")
    else:
        lines.append("游戏口令：已配置（内容已隐藏）")
    for label, host, port in (
        ("面板", "127.0.0.1", settings.panel_port),
        ("管理入口", settings.admin_host, settings.admin_port),
    ):
        if _port_available(host, port):
            lines.append(f"{label}端口 {host}:{port}：可用")
        else:
            lines.append(f"{label}端口 {host}:{port}：已被占用")
            ok = False
    web_dist = web_dist_dir()
    if (web_dist / "index.html").is_file():
        lines.append(f"前端构建：已就绪（{web_dist}）")
    else:
        lines.append("前端构建：未找到 web/dist/index.html（请先在 web 目录执行 npm run build）")
    if settings.lan_hosts:
        lines.append("局域网地址候选：" + ", ".join(settings.lan_hosts))
    else:
        lines.append("局域网地址候选：未检测到（可在 SC_REMOTE_LAN_HOSTS 指定）")
    if settings.record_path is not None:
        lines.append(f"录制路径：{settings.record_path}")
    try:
        catalog = load_theme_catalog(user_dir=settings.theme_dir)
    except ThemeCatalogError as exc:
        lines.append(f"主题色卡：加载失败（{exc}）")
        ok = False
    else:
        skipped = f"，跳过 {len(catalog.skipped)} 个无效用户色卡" if catalog.skipped else ""
        lines.append(f"主题色卡：{len(catalog.palettes)} 个可用{skipped}")
    try:
        pack_catalog = load_ui_pack_catalog(
            user_dir=settings.ui_packs_dir,
            settings_dir=settings.ui_pack_settings_dir,
        )
    except UiPackCatalogError as exc:
        lines.append(f"组件外观包：加载失败（{exc}）")
        ok = False
    else:
        skipped_packs = f"，跳过 {len(pack_catalog.skipped)} 个包" if pack_catalog.skipped else ""
        lines.append(f"组件外观包：{len(pack_catalog.packs)} 个可用{skipped_packs}")
        for item in pack_catalog.skipped:
            lines.append(f"外观包跳过：{item.name}（{item.reason}）")
        for pack_id, warning in pack_catalog.warnings():
            lines.append(f"外观包参数告警：{pack_id}: {warning}")
    return ok, lines


def build_runtime(settings: ServerSettings) -> tuple[RemoteService, FastAPI, FastAPI]:
    parse_loopback_endpoint(settings.game_endpoint)
    service = RemoteService(
        options=ServiceOptions(
            listeners=settings.listener_settings(),
            session_ttl_seconds=settings.session_ttl_seconds,
            pairing_window_seconds=settings.pairing_window_seconds,
            max_client_queue=settings.max_client_queue,
            record_path=settings.record_path,
            theme_dir=settings.theme_dir,
            ui_packs_dir=settings.ui_packs_dir,
            ui_pack_settings_dir=settings.ui_pack_settings_dir,
        )
    )
    panel_app = create_panel_app(service, static_dir=web_dist_dir())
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
