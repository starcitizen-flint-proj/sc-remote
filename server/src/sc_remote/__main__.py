"""`python -m sc_remote` / `run.py` 启动入口。"""

from __future__ import annotations

import asyncio
import logging

from .config import PassphraseError, load_settings
from .game_link import parse_loopback_endpoint
from .runner import serve


def main() -> int:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    logger = logging.getLogger("sc_remote")
    try:
        settings = load_settings()
        parse_loopback_endpoint(settings.game_endpoint)
    except (ValueError, PassphraseError) as exc:
        logger.error("配置错误：%s", exc)
        return 2
    try:
        asyncio.run(serve(settings))
    except KeyboardInterrupt:
        return 0
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
