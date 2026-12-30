"""服务端本机配置、口令封装与 .env/.环境变量加载。"""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

from .access import ListenerSettings
from .network import detect_lan_hosts
from .paths import app_root, default_env_path, is_frozen


class PassphraseError(ValueError):
    """口令格式不合法（错误信息不包含口令）。"""


@dataclass(frozen=True)
class Passphrase:
    """隐藏展示的游戏口令，只允许通过 reveal() 交给 gRPC metadata。"""

    _value: str = field(repr=False)

    def reveal(self) -> str:
        return self._value

    def __str__(self) -> str:
        return "Passphrase(***)"

    def __repr__(self) -> str:
        return "Passphrase(***)"


def parse_passphrase(raw: str | None) -> Passphrase | None:
    """规则同上游参考客户端：trim、可打印 ASCII、长度 ≤128；空串视为未设置。"""
    if raw is None:
        return None
    text = raw.strip()
    if not text:
        return None
    if len(text) > 128:
        raise PassphraseError("口令长度超过 128 个字符")
    if any(not (0x20 <= ord(char) <= 0x7E) for char in text):
        raise PassphraseError("口令包含不可打印 ASCII 字符或非 ASCII 字符")
    return Passphrase(_value=text)


@dataclass(frozen=True)
class ServerSettings:
    game_endpoint: str = "127.0.0.1:2942"
    game_passphrase: Passphrase | None = None
    panel_host: str = "127.0.0.1"
    panel_port: int = 8765
    admin_host: str = "127.0.0.1"
    admin_port: int = 8766
    lan_hosts: tuple[str, ...] = ()
    record_path: Path | None = None
    theme_dir: Path | None = None
    ui_packs_dir: Path | None = None
    ui_pack_settings_dir: Path | None = None
    session_ttl_seconds: int = 8 * 3600
    pairing_window_seconds: int = 120
    max_client_queue: int = 128

    def listener_settings(self) -> ListenerSettings:
        return ListenerSettings(
            panel_host=self.panel_host,
            panel_port=self.panel_port,
            admin_host=self.admin_host,
            admin_port=self.admin_port,
            lan_hosts=self.lan_hosts,
        )


def parse_env_file(path: Path) -> dict[str, str]:
    """解析简单 KEY=VALUE 的本地 .env（忽略空行与 # 注释，支持单/双引号）。"""
    if not path.is_file():
        return {}
    values: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        key, value = stripped.split("=", 1)
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
            value = value[1:-1]
        if key:
            values[key] = value
    return values


def _resolve_optional_path(raw: str, base_dir: Path) -> Path | None:
    text = raw.strip()
    if not text:
        return None
    path = Path(text)
    if not path.is_absolute():
        path = base_dir / path
    return path


def _env_int(values: Mapping[str, str], key: str, default: int) -> int:
    raw = values.get(key)
    if raw is None or raw == "":
        return default
    try:
        number = int(raw)
    except ValueError as exc:
        raise ValueError(f"配置项 {key} 必须是整数") from exc
    if number <= 0:
        raise ValueError(f"配置项 {key} 必须大于 0")
    return number


def load_settings(
    environ: Mapping[str, str] | None = None,
    *,
    env_path: Path | None = None,
) -> ServerSettings:
    """环境变量优先于本地 .env；冻结包默认读取 exe 同目录 .env。"""
    env_file = env_path if env_path is not None else default_env_path()
    base = parse_env_file(env_file)
    merged = {**base, **dict(os.environ if environ is None else environ)}

    raw_passphrase = merged.get("SC_REMOTE_GAME_PASSPHRASE")
    if raw_passphrase is None:
        raw_passphrase = merged.get("SC_TELEMETRY_PASSPHRASE")
    passphrase = parse_passphrase(raw_passphrase)

    raw_lan_hosts = merged.get("SC_REMOTE_LAN_HOSTS", "").strip()
    if raw_lan_hosts:
        lan_hosts = tuple(host.strip() for host in raw_lan_hosts.split(",") if host.strip())
    else:
        lan_hosts = detect_lan_hosts()

    data_base = app_root() if is_frozen() else Path.cwd()
    record_path = _resolve_optional_path(merged.get("SC_REMOTE_RECORD_PATH", ""), data_base)
    theme_dir = _resolve_optional_path(merged.get("SC_REMOTE_THEME_DIR", ""), data_base)
    ui_packs_dir = _resolve_optional_path(merged.get("SC_REMOTE_UI_PACKS_DIR", ""), data_base)
    ui_pack_settings_dir = _resolve_optional_path(
        merged.get("SC_REMOTE_UI_PACK_SETTINGS_DIR", ""), data_base
    )

    endpoint = merged.get("SC_REMOTE_GAME_ENDPOINT", "127.0.0.1:2942").strip()
    if not endpoint:
        endpoint = "127.0.0.1:2942"

    return ServerSettings(
        game_endpoint=endpoint,
        game_passphrase=passphrase,
        panel_host=merged.get("SC_REMOTE_PANEL_HOST", "127.0.0.1").strip() or "127.0.0.1",
        panel_port=_env_int(merged, "SC_REMOTE_PANEL_PORT", 8765),
        admin_host=merged.get("SC_REMOTE_ADMIN_HOST", "127.0.0.1").strip() or "127.0.0.1",
        admin_port=_env_int(merged, "SC_REMOTE_ADMIN_PORT", 8766),
        lan_hosts=lan_hosts,
        record_path=record_path,
        theme_dir=theme_dir,
        ui_packs_dir=ui_packs_dir,
        ui_pack_settings_dir=ui_pack_settings_dir,
        session_ttl_seconds=_env_int(merged, "SC_REMOTE_SESSION_TTL_SECONDS", 8 * 3600),
        pairing_window_seconds=_env_int(merged, "SC_REMOTE_PAIRING_WINDOW_SECONDS", 120),
        max_client_queue=_env_int(merged, "SC_REMOTE_MAX_CLIENT_QUEUE", 128),
    )
