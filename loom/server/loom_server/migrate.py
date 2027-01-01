"""Applies Loom's own SQL migrations, in the `loom` Postgres schema that LiteLLM's Prisma migrations never touch."""

from pathlib import Path
from typing import Final
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import psycopg

_MIGRATIONS: Final = Path(__file__).parent / "migrations"
_LOCK_ID: Final = 7_566_901
# DATABASE_URL is written for Prisma, whose own query parameters libpq refuses.
_LIBPQ_PARAMS: Final = frozenset(
    {"sslmode", "sslrootcert", "sslcert", "sslkey", "application_name", "connect_timeout", "options", "host", "port"}
)


def libpq_url(database_url: str) -> str:
    parts: Final = urlsplit(database_url)
    query: Final = urlencode(tuple((k, v) for k, v in parse_qsl(parts.query) if k in _LIBPQ_PARAMS))
    return urlunsplit(parts._replace(query=query))


def migrate(database_url: str) -> tuple[str, ...]:
    with psycopg.connect(libpq_url(database_url)) as connection:
        connection.execute("SELECT pg_advisory_xact_lock(%s)", (_LOCK_ID,))
        connection.execute("CREATE SCHEMA IF NOT EXISTS loom")
        connection.execute(
            "CREATE TABLE IF NOT EXISTS loom.schema_migration "
            "(version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
        )
        applied: Final = frozenset(
            row[0] for row in connection.execute("SELECT version FROM loom.schema_migration").fetchall()
        )
        pending: Final = tuple(path for path in sorted(_MIGRATIONS.glob("*.sql")) if path.stem not in applied)
        for path in pending:
            connection.execute(path.read_text(encoding="utf-8").encode())
            connection.execute("INSERT INTO loom.schema_migration (version) VALUES (%s)", (path.stem,))
        return tuple(path.stem for path in pending)
