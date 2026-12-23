"""One claim per idea.

Two claims are the same idea when they would be settled by the same events and the same
measurement: same kind of event, same companies, same market, same window, same thing measured
against the same normal. The direction is left out on purpose. "Up" and "down" are two sides of one
question, and so are "bigger than usual" and "no bigger than usual", so one test answers both.

The key is worked out from a claim's own fields by fixed rules. No AI is involved.
"""

from __future__ import annotations

from collections.abc import Iterable

from spillover.models import Claim, superseded_ids
from spillover.taxonomy import TAXONOMY

_ORIGIN = {t.name: t.origin for t in TAXONOMY}


def idea_key(claim: Claim) -> str:
    """event | who | market | window | measure | compared with | outlets.

    The first three parts say what it is about; claims that share only those are related.
    """
    # A scheduled release or a random date has one source, however the claim happens to name it.
    fixed = _ORIGIN.get(claim.event_type) in ("calendar", "control")
    return "|".join(
        [
            claim.event_type,
            "" if fixed else "+".join(sorted(claim.trigger_entities)),
            f"{claim.instrument.venue}:{'+'.join(sorted(claim.instrument.members))}",
            f"+{claim.window.end_offset}",
            "size" if claim.measure == "abs_excess_return" else "direction",
            "+".join(sorted(claim.factor_names)) or "own",
            "+".join(sorted(claim.reported_by or [])),
        ]
    )


def _stem(claim_id: str) -> str:
    return claim_id.rsplit("_v", 1)[0]


def same_idea(claim: Claim, others: Iterable[Claim]) -> Claim | None:
    """Another claim already testing this idea. A new version of the same claim does not count."""
    items = list(others)
    replaced = superseded_ids(items)
    key = idea_key(claim)
    return next(
        (
            c
            for c in sorted(items, key=lambda c: c.id)
            if c.id not in replaced and _stem(c.id) != _stem(claim.id) and idea_key(c) == key
        ),
        None,
    )
