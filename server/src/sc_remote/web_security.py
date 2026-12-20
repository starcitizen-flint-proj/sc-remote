"""本机/局域网访问的 Host 与 Origin 校验辅助。"""

from __future__ import annotations

from ipaddress import ip_address
from urllib.parse import urlsplit

from .access import AccessController


def split_host(host_header: str | None) -> tuple[str, int | None] | None:
    if not host_header:
        return None
    value = host_header.strip()
    if value.startswith("["):
        end = value.find("]")
        if end < 0:
            return None
        host = value[1:end]
        rest = value[end + 1 :]
        if not rest:
            return host, None
        if not rest.startswith(":"):
            return None
        port_text = rest[1:]
    else:
        if ":" in value:
            host, port_text = value.rsplit(":", 1)
        else:
            host, port_text = value, ""
        if not port_text:
            return host, None
    if not port_text.isdigit():
        return None
    port = int(port_text)
    if not 1 <= port <= 65535:
        return None
    return host.lower(), port


def is_loopback_hostname(hostname: str) -> bool:
    if hostname.lower() == "localhost":
        return True
    try:
        return ip_address(hostname).is_loopback
    except ValueError:
        return False


def loopback_host_allowed(host_header: str | None, expected_port: int) -> bool:
    parsed = split_host(host_header)
    if parsed is None:
        return False
    hostname, port = parsed
    if port != expected_port:
        return False
    return is_loopback_hostname(hostname)


def loopback_origin_allowed(origin: str | None, expected_port: int) -> bool:
    return origin_in(origin, {"127.0.0.1", "localhost", "::1"}, expected_port)


def origin_in(origin: str | None, allowed_hosts: set[str], expected_port: int) -> bool:
    if not origin or origin == "null":
        return False
    parsed = urlsplit(origin)
    if parsed.scheme != "http" or parsed.username is not None or parsed.password is not None:
        return False
    if parsed.path not in ("", "/") or parsed.query or parsed.fragment:
        return False
    hostname = parsed.hostname
    if hostname is None:
        return False
    try:
        port = parsed.port
    except ValueError:
        return False
    if port != expected_port:
        return False
    return hostname.lower() in {host.lower() for host in allowed_hosts}


def panel_allowed_hosts(access: AccessController) -> set[str]:
    hosts = {"127.0.0.1", "localhost", "::1"}
    if access.lan_enabled:
        hosts.update(access.settings.lan_hosts)
    return hosts


def panel_origin_allowed(access: AccessController, origin: str | None) -> bool:
    return origin_in(origin, panel_allowed_hosts(access), access.settings.panel_port)
