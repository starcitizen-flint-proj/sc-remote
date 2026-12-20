"""本机/局域网地址检测辅助（不发起真实网络请求）。"""

from __future__ import annotations

import socket


def detect_lan_hosts() -> tuple[str, ...]:
    """检测本机非回环 IPv4 地址，供局域网访问 URL 与 Origin 白名单使用。"""
    addresses: set[str] = set()
    try:
        _, _, host_ips = socket.gethostbyname_ex(socket.gethostname())
        addresses.update(host_ips)
    except OSError:
        pass
    probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        # UDP connect 不发送数据包，只让系统选择默认出口地址。
        probe.connect(("192.0.2.1", 80))
        addresses.add(probe.getsockname()[0])
    except OSError:
        pass
    finally:
        probe.close()
    lan = sorted(
        address
        for address in addresses
        if address and not address.startswith("127.") and address != "0.0.0.0"
    )
    return tuple(lan)
