"""`python -m sc_remote` / `run.py` 启动入口。"""

from __future__ import annotations

import asyncio
import logging
import sys
from collections.abc import Sequence

from .config import PassphraseError, load_settings
from .game_link import parse_loopback_endpoint
from .runner import preflight_report, serve


def main(argv: Sequence[str] | None = None) -> int:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    logger = logging.getLogger("sc_remote")
    args = list(sys.argv[1:] if argv is None else argv)
    try:
        settings = load_settings()
        parse_loopback_endpoint(settings.game_endpoint)
    except (ValueError, PassphraseError) as exc:
        logger.error("配置错误：%s", exc)
        return 2

    if "--check" in args:
        ok, lines = preflight_report(settings)
        for line in lines:
            logger.info("预检：%s", line)
        if settings.game_passphrase is None:
            logger.warning("预检提示：未配置游戏口令；正式连接游戏前请在 .env 或环境变量设置")
        logger.info("预检结果：%s", "通过" if ok else "存在阻塞项")
        return 0 if ok else 2

    try:
        asyncio.run(serve(settings))
    except KeyboardInterrupt:
        return 0
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
