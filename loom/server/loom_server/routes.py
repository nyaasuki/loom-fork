from dataclasses import asdict
from typing import Annotated, Final, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field

from loom_server import balance, pricing, settings, upstream
from loom_server.upstream import Row, call_as, require_admin

router: Final = APIRouter(prefix="/loom/api", tags=["loom"])

Page = Annotated[int, Query(ge=1)]
PageSize = Annotated[int, Query(ge=1, le=200)]
Admin = Annotated[str, Depends(require_admin)]

_USERS: Final = """
WITH matching AS (
    SELECT u.user_id, u.user_email, u.user_alias, u.user_role, u.created_at, u.spend, u.max_budget,
           u.max_budget - u.spend AS available
    FROM "LiteLLM_UserTable" u
    WHERE ($1::text = '' OR u.user_id ILIKE '%' || $1 || '%' OR u.user_email ILIKE '%' || $1 || '%'
           OR u.user_alias ILIKE '%' || $1 || '%')
      AND ($2::text = 'all' OR ($2 = 'unlimited' AND u.max_budget IS NULL)
           OR ($2 = 'low' AND u.max_budget - u.spend < ($3::text)::float8))
)
SELECT m.*, count(*) OVER ()::int AS total,
       (SELECT count(*)::int FROM "LiteLLM_VerificationToken" k
        WHERE k.user_id = m.user_id AND k.team_id IS DISTINCT FROM 'litellm-dashboard') AS key_count
FROM matching m
ORDER BY CASE WHEN $2 = 'low' THEN m.available END ASC NULLS LAST, m.created_at DESC, m.user_id
LIMIT $4::int OFFSET $5::int
"""

_TOTALS: Final = """
SELECT count(*)::int AS users,
       count(*) FILTER (WHERE max_budget IS NULL)::int AS unlimited_users,
       count(*) FILTER (WHERE max_budget - spend < ($1::text)::float8)::int AS low_balance_users,
       COALESCE(sum(GREATEST(max_budget - spend, 0)), 0)::float8 AS available,
       COALESCE(sum(spend), 0)::float8 AS spend
FROM "LiteLLM_UserTable"
"""

_OWNERLESS_KEYS: Final = """
SELECT count(*)::int AS keys FROM "LiteLLM_VerificationToken" WHERE user_id IS NULL AND blocked IS NOT TRUE
"""


class SettingsChange(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    low_balance_threshold: float = Field(ge=0, le=1_000_000)


class PriceSchedule(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    hours: int | None = Field(ge=1, le=720)


async def current_user(request: Request) -> Row:
    """LiteLLM closes unknown routes to non-admins, so identity comes from its own self-service endpoint."""
    return (await call_as(request, "GET", "/v2/user/info")).json()


Caller = Annotated[Row, Depends(current_user)]


@router.get("/me")
async def me(caller: Caller) -> Row:
    user_id: Final = str(caller["user_id"])
    return {
        "user_id": user_id,
        "email": caller["user_email"],
        "alias": caller["user_alias"],
        "role": caller["user_role"],
        "models": caller["models"],
        "low_balance_threshold": (await settings.read_settings()).low_balance_threshold,
        "balance": asdict(await balance.read_balance(user_id)),
    }


@router.get("/me/ledger")
async def my_ledger(caller: Caller, page: Page = 1, page_size: PageSize = 20) -> Row:
    return _without_operator(await balance.ledger(str(caller["user_id"]), page, page_size))


def _without_operator(page: Row) -> Row:
    hidden: Final = {"operator_id", "idempotency_key", "total"}
    return {**page, "items": [{k: v for k, v in item.items() if k not in hidden} for item in page["items"]]}


@router.get("/admin/overview")
async def overview(request: Request, _: Admin) -> Row:
    threshold: Final = (await settings.read_settings()).low_balance_threshold
    totals: Final = (await upstream.query(_TOTALS, str(threshold)))[0]
    ownerless: Final = (await upstream.query(_OWNERLESS_KEYS))[0]
    models: Final = await _configured_models(request)
    return {
        **totals,
        "low_balance_threshold": threshold,
        "gaps": {
            "team_keys_skip_balance": not upstream.team_keys_use_balance(),
            "ownerless_keys": ownerless["keys"],
            "unpriced_models": sorted({str(model["name"]) for model in models if not model["priced"]}),
        },
    }


@router.get("/admin/users")
async def users(
    _: Admin,
    search: str = "",
    show: Literal["all", "low", "unlimited"] = "all",
    page: Page = 1,
    page_size: PageSize = 20,
) -> Row:
    threshold: Final = (await settings.read_settings()).low_balance_threshold
    rows: Final = await upstream.query(_USERS, search, show, str(threshold), page_size, (page - 1) * page_size)
    return {"total": rows[0]["total"] if rows else 0, "items": rows}


@router.get("/admin/balance")
async def user_balance(_: Admin, user_id: str) -> Row:
    return asdict(await balance.read_balance(user_id))


@router.post("/admin/balance")
async def change_balance(
    operator: Admin,
    change: balance.BalanceChange,
    idempotency_key: Annotated[str, Header(min_length=8, max_length=200)],
) -> Row:
    return await balance.change_balance(change, operator, idempotency_key)


@router.get("/admin/ledger")
async def ledger(_: Admin, user_id: str | None = None, page: Page = 1, page_size: PageSize = 20) -> Row:
    return await balance.ledger(user_id or None, page, page_size)


@router.put("/admin/settings")
async def update_settings(_: Admin, change: SettingsChange) -> Row:
    await settings.write_setting("low_balance_threshold", change.low_balance_threshold)
    return change.model_dump()


@router.get("/admin/models")
async def models(request: Request, _: Admin) -> Row:
    return {"items": await _configured_models(request)}


async def _configured_models(request: Request) -> tuple[dict[str, object], ...]:
    response: Final = await call_as(request, "GET", "/v1/model/info")
    return tuple(pricing.configured_model(entry) for entry in response.json()["data"])


@router.get("/admin/prices/status")
async def price_status(request: Request, _: Admin) -> Row:
    source: Final = (await call_as(request, "GET", "/model/cost_map/source")).json()
    schedule: Final = (await call_as(request, "GET", "/schedule/model_cost_map_reload/status")).json()
    return {"source": source, "schedule": schedule, "recorded": await pricing.last_sync()}


@router.post("/admin/prices/sync")
async def sync_prices(request: Request, _: Admin) -> Row:
    result: Final = (await call_as(request, "POST", "/reload/model_cost_map")).json()
    return {"changed": await pricing.record_prices(), "models": result["models_count"]}


@router.put("/admin/prices/schedule")
async def schedule_prices(request: Request, _: Admin, schedule: PriceSchedule) -> Row:
    if schedule.hours is None:
        return (await call_as(request, "DELETE", "/schedule/model_cost_map_reload")).json()
    return (await call_as(request, "POST", "/schedule/model_cost_map_reload", params={"hours": schedule.hours})).json()


@router.get("/admin/prices/changes")
async def price_changes(
    request: Request, _: Admin, scope: Literal["mine", "all"] = "mine", page: Page = 1, page_size: PageSize = 20
) -> Row:
    if scope == "all":
        return await pricing.price_changes(None, page, page_size)
    keys: Final = {str(model["price_key"]) for model in await _configured_models(request) if model["price_key"]}
    return await pricing.price_changes(tuple(sorted(keys)), page, page_size)


@router.api_route("/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH"], include_in_schema=False)
async def unknown(path: str) -> None:
    raise HTTPException(404, f"No Loom endpoint at {path}")
