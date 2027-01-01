import os
import time
import uuid
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

import psycopg
import pytest
from conftest import Proxy

from loom_server.migrate import libpq_url

NewUser = Callable[..., str]


def test_no_balance_means_no_requests(proxy: Proxy, new_user: NewUser) -> None:
    user_id = new_user(0)
    key = proxy.key_for(user_id)
    assert proxy.chat(key) >= 400
    assert proxy.change(user_id, "topup", "1").status_code == 200
    assert proxy.chat(key) == 200
    assert 0 < proxy.balance(user_id)["available"] < 1
    assert proxy.change(user_id, "clear").status_code == 200
    assert proxy.balance(user_id)["available"] == pytest.approx(0, abs=1e-9)
    assert proxy.chat(key) >= 400


def test_parallel_requests_overdraw_by_at_most_one(proxy: Proxy, new_user: NewUser) -> None:
    probe = new_user(0)
    proxy.change(probe, "topup", "1")
    assert proxy.chat(proxy.key_for(probe)) == 200
    cost = proxy.balance(probe)["spend"]
    user_id = new_user(0)
    proxy.change(user_id, "topup", f"{cost * 4.5:.8f}")
    key = proxy.key_for(user_id)
    with ThreadPoolExecutor(30) as pool:
        statuses = tuple(pool.map(lambda _: proxy.chat(key), range(30)))
    assert 1 <= statuses.count(200) <= 5
    time.sleep(1)
    assert proxy.balance(user_id)["available"] >= -cost


def test_a_repeated_request_credits_once(proxy: Proxy, new_user: NewUser) -> None:
    user_id = new_user(0)
    key = str(uuid.uuid4())
    with ThreadPoolExecutor(10) as pool:
        responses = tuple(pool.map(lambda _: proxy.change(user_id, "topup", "3", key), range(10)))
    assert {r.status_code for r in responses} == {200}
    assert len({r.json()["id"] for r in responses}) == 1
    assert proxy.balance(user_id)["available"] == 3
    assert proxy.change(user_id, "topup", "4", key).status_code == 409


def test_deducting_more_than_the_balance_is_refused(proxy: Proxy, new_user: NewUser) -> None:
    user_id = new_user(0)
    proxy.change(user_id, "topup", "2")
    assert proxy.change(user_id, "deduct", "2.01").status_code == 409
    with ThreadPoolExecutor(5) as pool:
        statuses = sorted(pool.map(lambda _: proxy.change(user_id, "deduct", "1.5").status_code, range(5)))
    assert statuses == [200, 409, 409, 409, 409]
    assert proxy.balance(user_id)["available"] == 0.5


def test_switching_between_limited_and_unlimited(proxy: Proxy, new_user: NewUser) -> None:
    user_id = new_user(None)
    key = proxy.key_for(user_id)
    assert proxy.balance(user_id)["limited"] is False
    assert proxy.chat(key) == 200
    assert proxy.change(user_id, "limit").status_code == 200
    assert proxy.chat(key) >= 400
    assert proxy.change(user_id, "limit").status_code == 409
    assert proxy.change(user_id, "unlimit").status_code == 200
    assert proxy.chat(key) == 200
    ledger = proxy.admin.get("/loom/api/admin/ledger", params={"user_id": user_id}).json()
    assert [entry["kind"] for entry in ledger["items"]] == ["unlimit", "limit"]


def test_a_user_reads_only_their_own_balance(proxy: Proxy, new_user: NewUser) -> None:
    mine, other = new_user(0), new_user(0)
    proxy.change(mine, "topup", "1")
    proxy.change(other, "topup", "2")
    with proxy.as_key(proxy.key_for(mine)) as client:
        assert client.get("/loom/api/me").json()["balance"]["granted"] == 1
        assert {entry["user_id"] for entry in client.get("/loom/api/me/ledger").json()["items"]} == {mine}
        for path in ("overview", "users", "ledger", "models", "prices/status", "prices/changes"):
            assert client.get(f"/loom/api/admin/{path}").status_code in (401, 403), path
        credit = client.post(
            "/loom/api/admin/balance",
            headers={"Idempotency-Key": str(uuid.uuid4())},
            json={"user_id": mine, "kind": "topup", "amount": "9"},
        )
        assert credit.status_code in (401, 403)
    with proxy.as_key("not-a-key") as client:
        assert client.get("/loom/api/me").status_code == 401


def test_a_price_change_is_recorded(proxy: Proxy) -> None:
    proxy.admin.post("/loom/api/admin/prices/sync").raise_for_status()
    priced = next(m for m in proxy.admin.get("/loom/api/admin/models").json()["items"] if m["name"] == proxy.model)
    with psycopg.connect(libpq_url(os.environ["DATABASE_URL"]), autocommit=True) as database:
        stored = database.execute(
            "UPDATE loom.model_price SET input = input * 2 WHERE model = %s RETURNING input", (priced["price_key"],)
        ).fetchone()
        database.execute("UPDATE loom.price_sync SET source_revision = 'older', map_loaded_at = '2020-01-01'")
    assert stored is not None
    proxy.admin.post("/loom/api/admin/prices/sync").raise_for_status()
    changes = proxy.admin.get("/loom/api/admin/prices/changes").json()["items"]
    change = next(change for change in changes if change["model"] == priced["price_key"])
    assert change["old_input"] == stored[0]
    assert change["new_input"] == pytest.approx(stored[0] / 2)


def test_the_sync_schedule_can_be_changed_and_turned_off(proxy: Proxy) -> None:
    def schedule() -> dict[str, object]:
        return proxy.admin.get("/loom/api/admin/prices/status").json()["schedule"]

    def save(hours: int | None) -> int:
        return proxy.admin.put("/loom/api/admin/prices/schedule", json={"hours": hours}).status_code

    before = schedule()["interval_hours"]
    assert save(6) == 200
    assert schedule()["interval_hours"] == 6
    assert save(None) == 200
    assert schedule()["scheduled"] is False
    assert save(before) == 200


def test_the_console_replaces_the_upstream_dashboard(proxy: Proxy) -> None:
    page = proxy.admin.get("/loom/admin/users")
    assert page.status_code == 200
    assert page.headers["cache-control"] == "no-cache"
    assert proxy.admin.get("/ui/").headers["location"] == "/loom/"
    script = page.text.split('src="/loom/assets/')[1].split('"')[0]
    asset = proxy.admin.get(f"/loom/assets/{script}")
    assert asset.headers["content-encoding"] == "gzip"
    assert asset.headers["content-type"].startswith("text/javascript")
    assert "immutable" in asset.headers["cache-control"]
    assert proxy.admin.get("/loom/assets/missing.js").status_code == 404


def test_a_user_cannot_get_around_their_balance(proxy: Proxy, new_user: NewUser) -> None:
    user_id, other = new_user(0), new_user(0)
    key = proxy.key_for(user_id)
    with proxy.as_key(key) as client:
        for change in ({"max_budget": 999}, {"user_role": "proxy_admin"}, {"spend": -999}):
            assert client.post("/user/update", json={"user_id": user_id, **change}).status_code in (401, 403), change
        assert client.post("/key/generate", json={"user_id": other}).status_code == 403
        assert client.post("/key/update", json={"key": key, "user_id": other}).status_code == 403
        ownerless = client.post("/key/generate", json={"user_id": None})
    if ownerless.is_success:
        assert ownerless.json()["user_id"] == user_id
        assert proxy.chat(ownerless.json()["key"]) >= 400
    assert proxy.balance(user_id)["available"] == 0
