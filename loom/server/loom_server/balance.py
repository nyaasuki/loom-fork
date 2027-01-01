"""Prepaid balance, kept as LiteLLM's own user budget so LiteLLM itself refuses requests once it runs out.

available = LiteLLM_UserTable.max_budget - spend. Crediting a user raises max_budget. A NULL max_budget means
the user is not limited. Every change goes through one SQL statement that also writes the ledger row, so the
two cannot disagree, and a repeated idempotency key rolls the whole statement back.
"""

from dataclasses import dataclass
from decimal import Decimal
from typing import Annotated, Final, Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field

from loom_server import upstream
from loom_server.upstream import Row

Kind = Literal["topup", "deduct", "clear", "limit", "unlimit"]
Amount = Annotated[Decimal, Field(ge=0, le=1_000_000, decimal_places=8)]

_ENTRY: Final = (
    "id::int8 AS id, user_id, kind, amount::float8 AS amount, balance_after::float8 AS balance_after, "
    "note, operator_id, created_at"
)

# $1 user, $2 signed amount, $3 kind, $4 note, $5 operator, $6 idempotency key
_CREDIT: Final = f"""
WITH updated AS (
    UPDATE "LiteLLM_UserTable"
    SET max_budget = COALESCE(max_budget, spend) + ($2::text)::float8,
        budget_duration = NULL,
        budget_reset_at = NULL,
        updated_at = now()
    WHERE user_id = $1
      AND (($2::text)::float8 >= 0 OR COALESCE(max_budget, spend) + ($2::text)::float8 >= spend)
    RETURNING user_id, max_budget - spend AS balance
)
INSERT INTO loom.balance_entry (user_id, kind, amount, balance_after, note, operator_id, idempotency_key)
SELECT user_id, $3, ($2::text)::numeric, balance::numeric, $4, $5, $6 FROM updated
RETURNING {_ENTRY}
"""

# $1 user, $2 note, $3 operator, $4 idempotency key
_UNLIMIT: Final = f"""
WITH updated AS (
    UPDATE "LiteLLM_UserTable"
    SET max_budget = NULL, budget_duration = NULL, budget_reset_at = NULL, updated_at = now()
    WHERE user_id = $1
    RETURNING user_id
)
INSERT INTO loom.balance_entry (user_id, kind, amount, balance_after, note, operator_id, idempotency_key)
SELECT user_id, 'unlimit', 0, NULL, $2, $3, $4 FROM updated
RETURNING {_ENTRY}
"""


# $1 user, $2 live spend, $3 note, $4 operator, $5 idempotency key
_CLEAR: Final = f"""
WITH before AS (
    SELECT user_id, max_budget FROM "LiteLLM_UserTable"
    WHERE user_id = $1 AND max_budget > ($2::text)::float8 FOR UPDATE
), updated AS (
    UPDATE "LiteLLM_UserTable" u
    SET max_budget = ($2::text)::float8, budget_duration = NULL, budget_reset_at = NULL, updated_at = now()
    FROM before WHERE u.user_id = before.user_id
    RETURNING u.user_id, u.max_budget - before.max_budget AS amount
)
INSERT INTO loom.balance_entry (user_id, kind, amount, balance_after, note, operator_id, idempotency_key)
SELECT user_id, 'clear', amount::numeric, 0, $3, $4, $5 FROM updated
RETURNING {_ENTRY}
"""


class BalanceChange(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    user_id: str = Field(min_length=1)
    kind: Kind
    amount: Amount = Decimal(0)
    note: str = Field(default="", max_length=500)


@dataclass(frozen=True, slots=True)
class Balance:
    limited: bool
    granted: float | None
    spend: float
    available: float | None


def balance_of(granted: float | None, spend: float) -> Balance:
    return Balance(
        limited=granted is not None,
        granted=granted,
        spend=spend,
        available=None if granted is None else granted - spend,
    )


def signed_amount(change: BalanceChange) -> Decimal:
    match change.kind:
        case "topup" | "deduct" if change.amount == 0:
            raise HTTPException(422, "Amount must be greater than zero")
        case "topup":
            return change.amount
        case "deduct":
            return -change.amount
        case "clear" | "limit" | "unlimit":
            return Decimal(0)


async def read_balance(user_id: str) -> Balance:
    rows: Final = await upstream.query('SELECT max_budget, spend FROM "LiteLLM_UserTable" WHERE user_id = $1', user_id)
    if not rows:
        raise HTTPException(404, f"User {user_id} does not exist")
    granted: Final = _float_or_none(rows[0]["max_budget"])
    return balance_of(granted, await upstream.live_spend(user_id, float(rows[0]["spend"]), granted))


async def change_balance(change: BalanceChange, operator_id: str, idempotency_key: str) -> Row:
    amount: Final = signed_amount(change)
    earlier: Final = await _entry_for(idempotency_key)
    if earlier is not None:
        return _same_change(earlier, change, amount)
    current: Final = await read_balance(change.user_id)
    if change.kind == "limit" and current.limited:
        raise HTTPException(409, "This user is already limited by balance")
    if change.kind == "deduct" and (current.available is None or current.available < change.amount):
        raise HTTPException(409, "The user's balance is lower than the amount to deduct")
    if change.kind == "clear" and (current.available is None or current.available <= 0):
        raise HTTPException(409, "This user has no balance to clear")
    rows: Final = await _write(change, amount, current.spend, operator_id, idempotency_key)
    await upstream.forget_cached_user(change.user_id)
    if rows:
        return rows[0]
    raced: Final = await _entry_for(idempotency_key)
    if raced is None:
        raise HTTPException(409, "The balance changed while this request ran. Check it and try again.")
    return _same_change(raced, change, amount)


async def _write(
    change: BalanceChange, amount: Decimal, spend: float, operator_id: str, idempotency_key: str
) -> tuple[Row, ...]:
    try:
        if change.kind == "clear":
            return tuple(
                await upstream.query(_CLEAR, change.user_id, repr(spend), change.note, operator_id, idempotency_key)
            )
        if change.kind == "unlimit":
            return tuple(await upstream.query(_UNLIMIT, change.user_id, change.note, operator_id, idempotency_key))
        return tuple(
            await upstream.query(
                _CREDIT, change.user_id, f"{amount:f}", change.kind, change.note, operator_id, idempotency_key
            )
        )
    except Exception:
        # A failed statement rolls back whole. If the key exists now, a parallel request with it won the race.
        if await _entry_for(idempotency_key) is None:
            raise
        return ()


async def _entry_for(idempotency_key: str) -> Row | None:
    rows: Final = await upstream.query(
        f"SELECT {_ENTRY} FROM loom.balance_entry WHERE idempotency_key = $1", idempotency_key
    )
    return rows[0] if rows else None


def _same_change(entry: Row, change: BalanceChange, amount: Decimal) -> Row:
    same_amount: Final = change.kind == "clear" or float(entry["amount"]) == float(amount)
    if (entry["user_id"], entry["kind"]) != (change.user_id, change.kind) or not same_amount:
        raise HTTPException(409, "This idempotency key was already used for a different change")
    return entry


async def ledger(user_id: str | None, page: int, page_size: int) -> Row:
    rows: Final = await upstream.query(
        f"SELECT entry.*, u.user_email FROM (SELECT {_ENTRY}, count(*) OVER ()::int AS total FROM loom.balance_entry "
        "WHERE $1::text IS NULL OR user_id = $1 ORDER BY balance_entry.id DESC LIMIT $2::int OFFSET $3::int) entry "
        'LEFT JOIN "LiteLLM_UserTable" u ON u.user_id = entry.user_id ORDER BY entry.id DESC',
        user_id,
        page_size,
        (page - 1) * page_size,
    )
    return {"total": rows[0]["total"] if rows else 0, "items": rows}


def _float_or_none(value: object) -> float | None:
    return None if value is None else float(value)
