"""Live tests run against a real proxy: set LOOM_URL, LOOM_MASTER_KEY, LOOM_TEST_MODEL and DATABASE_URL."""

import os
import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from typing import Final

import httpx
import pytest


@dataclass(frozen=True, slots=True)
class Proxy:
    admin: httpx.Client
    model: str

    def as_key(self, key: str) -> httpx.Client:
        return httpx.Client(base_url=self.admin.base_url, headers={"Authorization": f"Bearer {key}"}, timeout=60)

    def change(self, user_id: str, kind: str, amount: str = "0", key: str | None = None) -> httpx.Response:
        return self.admin.post(
            "/loom/api/admin/balance",
            headers={"Idempotency-Key": key or str(uuid.uuid4())},
            json={"user_id": user_id, "kind": kind, "amount": amount},
        )

    def balance(self, user_id: str) -> dict[str, object]:
        return self.admin.get("/loom/api/admin/balance", params={"user_id": user_id}).raise_for_status().json()

    def key_for(self, user_id: str) -> str:
        return self.admin.post("/key/generate", json={"user_id": user_id}).raise_for_status().json()["key"]

    def chat(self, key: str, max_tokens: int = 20) -> int:
        with self.as_key(key) as client:
            return client.post(
                "/v1/chat/completions",
                json={
                    "model": self.model,
                    "max_tokens": max_tokens,
                    "messages": [{"role": "user", "content": "ping"}],
                },
            ).status_code


@pytest.fixture(scope="session")
def proxy() -> Iterator[Proxy]:
    url: Final = os.getenv("LOOM_URL")
    if not url:
        pytest.skip("LOOM_URL is not set")
    headers: Final = {"Authorization": f"Bearer {os.environ['LOOM_MASTER_KEY']}"}
    with httpx.Client(base_url=url, headers=headers, timeout=60) as admin:
        yield Proxy(admin=admin, model=os.environ["LOOM_TEST_MODEL"])


@pytest.fixture
def new_user(proxy: Proxy) -> Iterator[Callable[[float | None], str]]:
    created: Final[list[str]] = []

    def create(max_budget: float | None = 0) -> str:
        response: Final = proxy.admin.post(
            "/user/new",
            json={
                "user_email": f"loom-test-{uuid.uuid4()}@example.com",
                "user_role": "internal_user",
                "max_budget": max_budget,
                "auto_create_key": False,
            },
        )
        created.append(response.raise_for_status().json()["user_id"])
        return created[-1]

    yield create
    if created:
        proxy.admin.post("/user/delete", json={"user_ids": created}).raise_for_status()
