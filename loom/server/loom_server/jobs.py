"""Background work that runs in every proxy worker."""

import asyncio
import logging
import os
from typing import Final

from loom_server import pricing, settings, upstream

_log: Final = logging.getLogger("loom")
_POLL_SECONDS: Final = 60
_running: Final[set[asyncio.Task[None]]] = set()


def start() -> None:
    task: Final = asyncio.get_running_loop().create_task(_price_loop(), name="loom-price-history")
    _running.add(task)
    task.add_done_callback(_running.discard)


async def _price_loop() -> None:
    while True:
        if not upstream.database_ready():
            await asyncio.sleep(1)
            continue
        try:
            await _turn_on_price_sync_once()
            changed = await pricing.record_prices()
            if changed:
                _log.info("Recorded %s model price changes", changed)
        except Exception:
            _log.exception("Loom price history update failed, retrying in %s seconds", _POLL_SECONDS)
        await asyncio.sleep(_POLL_SECONDS)


async def _turn_on_price_sync_once() -> None:
    """Daily sync is on by default. Once an administrator turns it off it stays off."""
    if (await settings.read_settings()).price_sync_started:
        return
    hours: Final = int(os.getenv("LOOM_PRICE_SYNC_HOURS", "24"))
    if hours > 0:
        await upstream.schedule_price_reload(hours)
    await settings.write_setting("price_sync_started", True)
