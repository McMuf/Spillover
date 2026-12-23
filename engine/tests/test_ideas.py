"""One claim per idea: the same events and the same measurement are one claim, either direction."""

from typing import Any

import pytest

from spillover.ideas import idea_key, same_idea
from spillover.models import Claim, load_claim, superseded_ids

from .conftest import CLAIMS
from .test_models import VALID


def claim(**over: Any) -> Claim:
    return Claim.model_validate({**VALID, **over})


def test_up_and_down_are_two_sides_of_one_idea() -> None:
    up = claim(id="clm_a_v1", expected_sign="positive")
    down = claim(id="clm_b_v1", expected_sign="negative")
    assert idea_key(up) == idea_key(down)
    assert same_idea(down, [up]) == up


def test_the_order_of_names_does_not_make_a_new_idea() -> None:
    a = claim(trigger_entities=["ABC", "XYZ"])
    assert idea_key(a) == idea_key(claim(trigger_entities=["XYZ", "ABC"]))


@pytest.mark.parametrize(
    "change",
    [
        {"event_type": "CEO_DEPARTURE"},
        {"trigger_entities": ["OTHER"]},
        {"instrument": {"venue": "us_equity", "symbol": "OTHER"}},
        {"window": {"start": "first_report", "end": "+4_trading_days"}},
        {"measure": "abs_excess_return"},
        {"baseline": "constant_mean", "decompose": []},
    ],
)
def test_a_different_question_is_a_different_idea(change: dict[str, Any]) -> None:
    assert idea_key(claim()) != idea_key(claim(**change))
    assert same_idea(claim(id="clm_new_v1", **change), [claim(id="clm_a_v1")]) is None


def test_scheduled_releases_have_one_source_however_it_is_named() -> None:
    a = claim(event_type="FOMC_DECISION", trigger_entities=["FED"])
    assert idea_key(a) == idea_key(claim(event_type="FOMC_DECISION", trigger_entities=["FOMC"]))


def test_a_new_version_of_a_claim_is_not_a_copy_of_it() -> None:
    assert same_idea(claim(id="clm_a_v2"), [claim(id="clm_a_v1")]) is None


def test_no_two_live_claims_in_the_repository_share_an_idea() -> None:
    claims = [load_claim(p) for p in CLAIMS.glob("clm_*.yaml")]
    replaced = superseded_ids(claims)
    for c in claims:
        assert c.id in replaced or same_idea(c, claims) is None, c.id
