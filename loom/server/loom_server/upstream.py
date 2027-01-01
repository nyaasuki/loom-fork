"""The only module that imports LiteLLM internals. When an upstream upgrade breaks Loom, fix it here."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Final

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request
from litellm.proxy._types import LitellmUserRoles, UserAPIKeyAuth
from litellm.proxy.auth.user_api_key_auth import user_api_key_auth

Row = Mapping[str, object]


@dataclass(frozen=True, slots=True)
class CostMap:
    models: Mapping[str, Mapping[str, object]]
    source: str
    revision: str
    loaded_at: datetime


def proxy_app() -> FastAPI:
    from litellm.proxy.proxy_server import app

    return app


def database_ready() -> bool:
    from litellm.proxy import proxy_server

    return proxy_server.prisma_client is not None


async def query(sql: str, *args: object) -> Sequence[Row]:
    from litellm.proxy import proxy_server

    if proxy_server.prisma_client is None:
        raise HTTPException(503, "Loom needs a database. Set DATABASE_URL.")
    return await proxy_server.prisma_client.db.query_raw(sql, *args)


async def live_spend(user_id: str, recorded: float, granted: float | None) -> float:
    """Spend as the budget check sees it, which runs ahead of the batched writes to the user row."""
    from litellm.proxy.proxy_server import get_current_spend
    from litellm.redis.stores.spend_counters import user_counter

    return await get_current_spend(counter_key=user_counter(user_id), fallback_spend=recorded, max_budget=granted)


async def forget_cached_user(user_id: str) -> None:
    from litellm.proxy.common_utils.cache_invalidation_pubsub import evict_and_broadcast
    from litellm.proxy.proxy_server import user_api_key_cache

    await evict_and_broadcast(cache_keys=(user_id,), user_api_key_cache=user_api_key_cache)


def team_keys_use_balance() -> bool:
    from litellm.proxy.proxy_server import general_settings

    return general_settings.get("apply_user_budget_to_team_keys") is True


def cost_map() -> CostMap | None:
    import litellm
    from litellm.litellm_core_utils.get_model_cost_map import (
        get_model_cost_map_loaded_at,
        get_model_cost_map_source_info,
    )

    info: Final = get_model_cost_map_source_info()
    loaded_at: Final = get_model_cost_map_loaded_at()
    if loaded_at is None:
        return None
    return CostMap(
        models=litellm.model_cost,
        source=str(info["source"]),
        revision=str(info.get("source_revision") or ""),
        loaded_at=loaded_at,
    )


async def schedule_price_reload(hours: int) -> None:
    from litellm.proxy import proxy_server
    from litellm.proxy.common_utils.periodic_reload_schedule import (
        MODEL_COST_MAP_RELOAD_PARAM_NAME,
        write_reload_interval,
    )

    await write_reload_interval(proxy_server.prisma_client, MODEL_COST_MAP_RELOAD_PARAM_NAME, hours)


async def call_as(request: Request, method: str, path: str, **kwargs: object) -> httpx.Response:
    """Calls a LiteLLM endpoint in-process with the caller's own credential, so LiteLLM authorizes it."""
    credential: Final = {
        name: value for name in ("authorization", "x-litellm-api-key") if (value := request.headers.get(name))
    }
    transport: Final = httpx.ASGITransport(app=request.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://loom.internal", timeout=60) as client:
        response: Final = await client.request(method, path, headers=credential, **kwargs)
    if response.is_error:
        raise HTTPException(response.status_code, _error_detail(response))
    return response


def _error_detail(response: httpx.Response) -> object:
    try:
        body: Final = response.json()
    except ValueError:
        return response.text
    return body.get("detail") or body.get("error") or body if isinstance(body, dict) else body


async def require_admin(auth: UserAPIKeyAuth = Depends(user_api_key_auth)) -> str:
    if auth.user_role != LitellmUserRoles.PROXY_ADMIN:
        raise HTTPException(403, "Administrator access required")
    return auth.user_id or "admin"
