"""监听范围、启动提示与局域网开关（提示不随浏览器连接重复输出）。"""

from __future__ import annotations

import logging
from collections.abc import Callable
from dataclasses import dataclass

from .sessions import SessionManager

LAN_WARNING = "建议仅在你信任的私人网络中开启局域网访问。HTTP/WS 传输未加密，数据可能被窃听或篡改。"


@dataclass(frozen=True)
class ListenerSettings:
    panel_host: str = "127.0.0.1"
    panel_port: int = 8765
    admin_host: str = "127.0.0.1"
    admin_port: int = 8766
    lan_hosts: tuple[str, ...] = ()


class AccessController:
    """维护是否开启局域网访问，并在状态切换时产生一次提示与撤销动作。"""

    def __init__(
        self,
        sessions: SessionManager,
        settings: ListenerSettings | None = None,
        *,
        logger: logging.Logger | None = None,
    ) -> None:
        self._sessions = sessions
        self._settings = settings or ListenerSettings()
        self._logger = logger or logging.getLogger("sc_remote")
        self._lan_enabled = False
        self._listeners: list[Callable[[bool], None]] = []

    def add_listener(self, callback: Callable[[bool], None]) -> None:
        """注册监听范围切换回调（参数为新的 lan_enabled 状态）。"""
        self._listeners.append(callback)

    def _notify(self) -> None:
        for callback in list(self._listeners):
            try:
                callback(self._lan_enabled)
            except Exception:
                self._logger.exception("监听范围切换回调执行失败")

    @property
    def lan_enabled(self) -> bool:
        return self._lan_enabled

    @property
    def settings(self) -> ListenerSettings:
        return self._settings

    def _scope_text(self) -> str:
        if self._lan_enabled:
            hosts = self._settings.lan_hosts or ("<本机局域网地址>",)
            urls = ", ".join(f"http://{host}:{self._settings.panel_port}" for host in hosts)
            return f"当前监听范围：局域网已开启（面板 {urls}）；管理入口仅本机回环"
        return (
            f"当前监听范围：仅本机回环（面板 http://{self._settings.panel_host}:{self._settings.panel_port}，"
            f"管理入口 http://{self._settings.admin_host}:{self._settings.admin_port}）"
        )

    def announce_startup(self) -> None:
        """每次启动时显示监听范围并提示一次；与浏览器连接无关。"""
        self._logger.info(self._scope_text())
        self._logger.warning(LAN_WARNING)

    def enable_lan(self) -> bool:
        if self._lan_enabled:
            return False
        self._lan_enabled = True
        self._logger.info(self._scope_text())
        self._logger.warning(LAN_WARNING)
        self._notify()
        return True

    def disable_lan(self) -> bool:
        if not self._lan_enabled:
            return False
        self._lan_enabled = False
        self._sessions.close_pairing_window()
        self._sessions.revoke_all(reason="lan_disabled")
        self._logger.info(self._scope_text())
        self._notify()
        return True
