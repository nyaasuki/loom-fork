"""Entry point: LITELLM_WORKER_STARTUP_HOOKS=loom_server.hook:install"""

import asyncio
import logging
import os
from typing import Final

from loom_server import jobs
from loom_server.console import mount_console
from loom_server.migrate import migrate
from loom_server.routes import router
from loom_server.upstream import proxy_app

_log: Final = logging.getLogger("loom")


async def install() -> None:
    database_url: Final = os.getenv("DATABASE_URL")
    if not database_url:
        raise RuntimeError("Loom needs a database. Set DATABASE_URL.")
    applied: Final = await asyncio.to_thread(migrate, database_url)
    if applied:
        _log.info("Applied Loom migrations: %s", ", ".join(applied))
    app: Final = proxy_app()
    app.include_router(router)
    mount_console(app)
    jobs.start()
