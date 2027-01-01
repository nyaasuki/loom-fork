# Loom

Loom is our console and balance system on top of an unmodified LiteLLM proxy. Read `README.md` first.

- Keep everything inside `loom/`. Do not edit upstream files. If there is no other way, list the file in `PATCHES.md`, which `scripts/check_upstream.py` enforces.
- Only `server/loom_server/upstream.py` may import LiteLLM internals, and only `web/src/lib/data.ts` may name its HTTP endpoints. Upgrades break there first.
- Prefer an existing LiteLLM endpoint over a new one. Add a `/loom/api` route only for what LiteLLM does not offer.
- Balance is LiteLLM's own user budget. Never keep a second copy of it. Every change goes through `balance.change_balance`, which writes the ledger row in the same SQL statement.
- Loom's tables live in the `loom` Postgres schema. Change them by adding a numbered file to `server/loom_server/migrations/`, never by editing one that has shipped.
- LiteLLM refuses unknown routes to non-admins. User routes depend on `current_user`, admin routes on `require_admin`.
- The interface is in Chinese. Amounts are in US dollars, prices per million tokens.
- After an upgrade or a change to either side, run the live tests and the browser test in `README.md`.
