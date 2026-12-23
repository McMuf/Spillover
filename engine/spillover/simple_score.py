"""The simple score: did a "bigger move" claim go as claimed more often than ordinary days would?

Display only. It counts hits and says "called it", "busted" or "too close". It never feeds the
verdict, the scoreboard or the adjustment across claims: those come from the strict test in
``scoreboard.py``, which also weighs how big the moves were and how sure we can be.

It exists for claims on the *size* of moves, because there we know what luck gives: a size is ranked
among ordinary stretches, so about half of ordinary days pass the middle. For claims on direction we
do not know that share exactly, so they get no score.

The cut-offs depend only on how many events the claim asked for, which is fixed when it is
registered, so they cannot be moved afterwards.
"""

from __future__ import annotations

from dataclasses import dataclass
from math import comb
from typing import Literal

# Luck alone may reach each end at most this often.
MAX_LUCK = 0.15

Result = Literal["called_it", "busted", "too_close"]


@dataclass(frozen=True)
class CutOffs:
    called_it: int  # this many hits or more
    busted: int  # this many hits or fewer
    luck: float  # how often ordinary days alone reach either end


def luck_of_at_least(hits: int, events: int) -> float:
    """How often ``events`` fair coin tosses give ``hits`` heads or more."""
    return sum(comb(events, k) for k in range(hits, events + 1)) / 2**events


def cut_offs(events: int) -> CutOffs:
    """The widest ends that luck alone reaches no more than 15% of the time each."""
    if events < 3:
        raise ValueError("a score needs at least 3 events")
    high = next(k for k in range(events + 1) if luck_of_at_least(k, events) <= MAX_LUCK)
    return CutOffs(high, events - high, luck_of_at_least(high, events))


def result(hits: int, events: int) -> Result:
    """The score once every event the claim asked for has been counted."""
    if not 0 <= hits <= events:
        raise ValueError(f"{hits} hits out of {events} events is not possible")
    c = cut_offs(events)
    return "called_it" if hits >= c.called_it else "busted" if hits <= c.busted else "too_close"
