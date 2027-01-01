"""Keeps a history of model prices. LiteLLM downloads the price table, and this records what each download changed."""

import json
from collections.abc import Mapping
from typing import Final

from loom_server import upstream
from loom_server.upstream import CostMap, Row

_FIELDS: Final = {
    "input": "input_cost_per_token",
    "output": "output_cost_per_token",
    "cache_read": "cache_read_input_token_cost",
    "cache_write": "cache_creation_input_token_cost",
}

_LAST_SYNC: Final = """
SELECT source_revision, map_loaded_at, model_count, recorded_at FROM loom.price_sync
"""

# $1 prices, $2 revision, $3 when this worker downloaded them.
# Only the newest download is recorded, so a worker still on an older table cannot write old prices back.
_RECORD: Final = """
WITH claim AS (
    INSERT INTO loom.price_sync (source_revision, map_loaded_at, model_count)
    VALUES ($2, ($3::text)::timestamptz, jsonb_array_length(($1::text)::jsonb))
    ON CONFLICT (singleton) DO UPDATE
    SET source_revision = EXCLUDED.source_revision, map_loaded_at = EXCLUDED.map_loaded_at,
        model_count = EXCLUDED.model_count, recorded_at = now()
    WHERE loom.price_sync.map_loaded_at < EXCLUDED.map_loaded_at
    RETURNING true AS won
), incoming AS (
    SELECT x.* FROM claim, jsonb_to_recordset(($1::text)::jsonb)
        AS x(model text, provider text, input float8, output float8, cache_read float8, cache_write float8)
), changed AS (
    INSERT INTO loom.price_change (
        model, provider, old_input, new_input, old_output, new_output,
        old_cache_read, new_cache_read, old_cache_write, new_cache_write, source_revision
    )
    SELECT i.model, i.provider, p.input, i.input, p.output, i.output,
           p.cache_read, i.cache_read, p.cache_write, i.cache_write, $2
    FROM incoming i JOIN loom.model_price p USING (model)
    WHERE (p.input, p.output, p.cache_read, p.cache_write)
          IS DISTINCT FROM (i.input, i.output, i.cache_read, i.cache_write)
    RETURNING model
), stored AS (
    INSERT INTO loom.model_price (model, provider, input, output, cache_read, cache_write)
    SELECT model, provider, input, output, cache_read, cache_write FROM incoming
    ON CONFLICT (model) DO UPDATE
    SET provider = EXCLUDED.provider, input = EXCLUDED.input, output = EXCLUDED.output,
        cache_read = EXCLUDED.cache_read, cache_write = EXCLUDED.cache_write, updated_at = now()
    WHERE (loom.model_price.input, loom.model_price.output, loom.model_price.cache_read, loom.model_price.cache_write)
          IS DISTINCT FROM (EXCLUDED.input, EXCLUDED.output, EXCLUDED.cache_read, EXCLUDED.cache_write)
    RETURNING model
)
SELECT (SELECT count(*) FROM changed)::int AS changed, (SELECT count(*) FROM stored)::int AS stored
"""


def price_rows(models: Mapping[str, Mapping[str, object]]) -> tuple[dict[str, object], ...]:
    return tuple(
        {
            "model": name,
            "provider": str(entry.get("litellm_provider") or ""),
            **{column: _number(entry.get(field)) for column, field in _FIELDS.items()},
        }
        for name, entry in models.items()
        if name != "sample_spec"
    )


def _number(value: object) -> float | None:
    return float(value) if isinstance(value, int | float) and not isinstance(value, bool) else None


async def record_prices() -> int:
    """Stores the price table this worker serves when it is newer than the recorded one. Returns the change count."""
    current: Final = upstream.cost_map()
    if current is None or not _worth_recording(current, await last_sync()):
        return 0
    rows: Final = await upstream.query(
        _RECORD, json.dumps(price_rows(current.models)), current.revision, current.loaded_at.isoformat()
    )
    return int(rows[0]["changed"])


def _worth_recording(current: CostMap, last: Row | None) -> bool:
    """The bundled table is only a starting point. After that, a worker that failed to download must not count."""
    return last is None or (current.source == "remote" and last["source_revision"] != current.revision)


async def last_sync() -> Row | None:
    rows: Final = await upstream.query(_LAST_SYNC)
    return rows[0] if rows else None


async def price_changes(models: tuple[str, ...] | None, page: int, page_size: int) -> Row:
    rows: Final = await upstream.query(
        "SELECT *, id::int8 AS id, count(*) OVER ()::int AS total FROM loom.price_change "
        "WHERE $1::text IS NULL OR model IN (SELECT jsonb_array_elements_text(($1::text)::jsonb)) "
        "ORDER BY price_change.id DESC LIMIT $2::int OFFSET $3::int",
        None if models is None else json.dumps(models),
        page_size,
        (page - 1) * page_size,
    )
    return {"total": rows[0]["total"] if rows else 0, "items": rows}


def configured_model(entry: Mapping[str, object]) -> dict[str, object]:
    params: Final = entry.get("litellm_params") or {}
    info: Final = entry.get("model_info") or {}
    prices: Final = {column: _number(info.get(field)) for column, field in _FIELDS.items()}
    return {
        "id": info.get("id"),
        "name": entry.get("model_name"),
        "target": params.get("model"),
        "provider": info.get("litellm_provider"),
        "price_key": info.get("key"),
        "editable": info.get("db_model") is True,
        "mode": info.get("mode"),
        "max_input_tokens": info.get("max_input_tokens"),
        "priced": any(prices.values()),
        **prices,
    }
