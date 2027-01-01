CREATE TABLE loom.balance_entry (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         text NOT NULL,
    kind            text NOT NULL CHECK (kind IN ('topup', 'deduct', 'clear', 'limit', 'unlimit')),
    amount          numeric(20, 8) NOT NULL,
    balance_after   numeric(20, 8),
    note            text NOT NULL DEFAULT '',
    operator_id     text NOT NULL,
    idempotency_key text NOT NULL UNIQUE,
    created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX balance_entry_user_idx ON loom.balance_entry (user_id, id DESC);

CREATE TABLE loom.setting (
    key        text PRIMARY KEY,
    value      jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE loom.model_price (
    model       text PRIMARY KEY,
    provider    text NOT NULL DEFAULT '',
    input       double precision,
    output      double precision,
    cache_read  double precision,
    cache_write double precision,
    updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE loom.price_change (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    model           text NOT NULL,
    provider        text NOT NULL DEFAULT '',
    old_input       double precision,
    new_input       double precision,
    old_output      double precision,
    new_output      double precision,
    old_cache_read  double precision,
    new_cache_read  double precision,
    old_cache_write double precision,
    new_cache_write double precision,
    source_revision text NOT NULL DEFAULT '',
    detected_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX price_change_model_idx ON loom.price_change (model, id DESC);

CREATE TABLE loom.price_sync (
    singleton       boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    source_revision text NOT NULL,
    map_loaded_at   timestamptz NOT NULL,
    model_count     integer NOT NULL,
    recorded_at     timestamptz NOT NULL DEFAULT now()
);
