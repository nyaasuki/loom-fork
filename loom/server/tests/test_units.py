from decimal import Decimal

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from loom_server.balance import BalanceChange, balance_of, signed_amount
from loom_server.migrate import libpq_url
from loom_server.pricing import configured_model, price_rows


def test_balance_is_credit_minus_spend() -> None:
    assert balance_of(10, 2.5).available == 7.5
    assert balance_of(None, 2.5).available is None
    assert not balance_of(None, 2.5).limited


@pytest.mark.parametrize(("kind", "expected"), [("topup", "5"), ("deduct", "-5"), ("clear", "0"), ("unlimit", "0")])
def test_signed_amount(kind: str, expected: str) -> None:
    assert signed_amount(BalanceChange(user_id="u", kind=kind, amount="5")) == Decimal(expected)


@pytest.mark.parametrize("kind", ["topup", "deduct"])
def test_moving_nothing_is_refused(kind: str) -> None:
    with pytest.raises(HTTPException):
        signed_amount(BalanceChange(user_id="u", kind=kind, amount="0"))


@pytest.mark.parametrize("amount", ["-1", "NaN", "Infinity", "1000001", "0.000000001"])
def test_bad_amounts_are_refused(amount: str) -> None:
    with pytest.raises(ValidationError):
        BalanceChange(user_id="u", kind="topup", amount=amount)


def test_prisma_only_url_parameters_are_dropped() -> None:
    url = "postgresql://db.example:5432/litellm?connection_limit=5&sslmode=require&schema=public"
    assert libpq_url(url) == "postgresql://db.example:5432/litellm?sslmode=require"


def test_price_rows_skip_the_sample_and_ignore_non_numbers() -> None:
    rows = price_rows(
        {
            "sample_spec": {"input_cost_per_token": 1},
            "m": {"litellm_provider": "p", "input_cost_per_token": 2e-6, "output_cost_per_token": "free"},
        }
    )
    assert rows == (
        {"model": "m", "provider": "p", "input": 2e-6, "output": None, "cache_read": None, "cache_write": None},
    )


def test_a_model_without_any_price_is_reported_as_unpriced() -> None:
    assert not configured_model({"model_name": "m", "model_info": {"input_cost_per_token": 0}})["priced"]
    assert configured_model({"model_name": "m", "model_info": {"output_cost_per_token": 1e-6}})["priced"]
