import json
from typing import Final

from pydantic import BaseModel, ConfigDict, Field

from loom_server import upstream


class LoomSettings(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    low_balance_threshold: float = Field(default=1.0, ge=0, le=1_000_000)
    price_sync_started: bool = False


async def read_settings() -> LoomSettings:
    rows: Final = await upstream.query("SELECT key, value::text AS value FROM loom.setting")
    stored: Final = {str(row["key"]): json.loads(str(row["value"])) for row in rows}
    return LoomSettings.model_validate({k: v for k, v in stored.items() if k in LoomSettings.model_fields})


async def write_setting(key: str, value: object) -> None:
    await upstream.query(
        "INSERT INTO loom.setting (key, value) VALUES ($1, ($2::text)::jsonb) "
        "ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now() RETURNING key",
        key,
        json.dumps(value),
    )
