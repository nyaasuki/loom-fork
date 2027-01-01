"""Serves the built console at /loom and takes LiteLLM's own dashboard off the proxy."""

import os
from pathlib import Path
from typing import Final

from fastapi import FastAPI
from starlette.datastructures import Headers
from starlette.exceptions import HTTPException
from starlette.responses import FileResponse, RedirectResponse, Response
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles
from starlette.types import Scope

CONSOLE_PATH: Final = "/loom"
_UPSTREAM_MOUNTS: Final = frozenset({"/ui", "/_next", "/litellm-asset-prefix/_next"})


def static_directory() -> Path:
    return Path(os.getenv("LOOM_STATIC_DIR") or Path(__file__).parent / "static")


class ConsoleFiles(StaticFiles):
    """Client-side routes fall back to index.html, hashed assets cache forever, and .gz siblings are preferred."""

    async def get_response(self, path: str, scope: Scope) -> Response:
        is_asset: Final = path.startswith("assets/")
        try:
            response = await super().get_response(self._variant(path, scope), scope)
        except HTTPException as error:
            if error.status_code != 404 or is_asset:
                raise
            response = await super().get_response("index.html", scope)
        if is_asset and isinstance(response, FileResponse) and str(response.path).endswith(".gz"):
            response.headers["content-encoding"] = "gzip"
            response.headers["content-type"] = _ASSET_TYPES.get(Path(path).suffix, "application/octet-stream")
        response.headers["vary"] = "Accept-Encoding"
        response.headers["cache-control"] = "public, max-age=31536000, immutable" if is_asset else "no-cache"
        return response

    def _variant(self, path: str, scope: Scope) -> str:
        accepts_gzip: Final = "gzip" in Headers(scope=scope).get("accept-encoding", "")
        compressed: Final = f"{path}.gz"
        return compressed if accepts_gzip and self.lookup_path(compressed)[1] is not None else path


_ASSET_TYPES: Final = {
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
}


async def _to_console(_: object) -> Response:
    return RedirectResponse(f"{CONSOLE_PATH}/", status_code=302)


def mount_console(app: FastAPI) -> None:
    if os.getenv("LOOM_KEEP_UPSTREAM_UI", "").lower() != "true":
        app.router.routes[:] = [
            route for route in app.router.routes if not (isinstance(route, Mount) and route.path in _UPSTREAM_MOUNTS)
        ]
        app.router.routes.extend(Route(path, _to_console) for path in ("/ui", "/ui/{path:path}"))
    app.mount(CONSOLE_PATH, ConsoleFiles(directory=static_directory(), html=True), name="loom")
