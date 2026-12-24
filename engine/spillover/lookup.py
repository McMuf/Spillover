"""What usually happens to a market after a scheduled report: the numbers behind the lookup pages.

This is history, described, for every pairing of a report and a market. It is not a claim, is never
registered or graded, and adds no statistic of its own: each pairing goes through the same
``run_backtest`` as a "bigger move than usual" claim, so a lookup page and a claim about the same
pairing always show the same numbers. What it adds is the list of every past report, including the
ones left out because other scheduled news fell in the same days, with the reason.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

import numpy as np

from spillover.data import DataError, MarketData
from spillover.eventstudy import (
    BacktestReport,
    Baseline,
    FloatArray,
    Measure,
    contaminated_days,
    matching_events,
    run_backtest,
)
from spillover.models import MIN_FORWARD_EVENTS_FLOOR, Claim

# (page name, event type, who it is about) and (page name, symbol, venue). Fixed lists: a pairing is
# here because the calendar and the prices exist, never because its result looks interesting.
REPORTS: tuple[tuple[str, str, str], ...] = (
    ("fed", "FOMC_DECISION", "FED"),
    ("cpi", "CPI_RELEASE", "BLS"),
    ("jobs", "JOBS_REPORT", "BLS"),
)
MARKETS: tuple[tuple[str, str, str], ...] = (
    ("sp500", "SPX", "us_index"),
    ("nasdaq", "NASDAQ", "us_index"),
    ("dollar", "USD", "fx"),
    ("yen", "USDJPY", "fx"),
)
END_OFFSET = 1  # the day of the report and the next trading day, as in the registered claims


@dataclass(frozen=True)
class PastReport:
    event_id: str
    event_date: date
    move: float  # the market's return over the window
    size_rank: float | None  # share of ordinary stretches that moved less; None if not counted
    shared_with: list[str]  # other scheduled reports inside the window


@dataclass(frozen=True)
class LookupResult:
    report_page: str
    market_page: str
    event_type: str
    symbol: str
    backtest: BacktestReport
    n_bigger: int  # counted reports with a move bigger than the middle ordinary stretch
    n_up: int  # counted reports after which the market rose
    ordinary_up: float | None  # share of ordinary stretches of the same length that rose
    n_ordinary: int
    next_date: date | None
    events: list[PastReport]  # oldest first; without reports that lack enough history


def question(
    event_type: str,
    entity: str,
    symbol: str,
    venue: str,
    end_offset: int = END_OFFSET,
    measure: Measure = "abs_excess_return",
    baseline: Baseline = "constant_mean",
) -> Claim:
    """The pairing in the form the engine reads. Never saved, registered or graded."""
    return Claim.model_validate(
        {
            "id": f"clm_lookup_{event_type.lower()}_{symbol.lower()}_v1",
            "statement": f"What {symbol} does after {event_type}.",
            "event_type": event_type,
            "trigger_entities": [entity],
            "instrument": {"venue": venue, "symbol": symbol},
            "window": {"start": "first_report", "end": f"+{end_offset}_trading_days"},
            "expected_sign": "positive",
            "baseline": baseline,
            "measure": measure,
            "success": {
                "spillover_ci_excludes_zero": True,
                "min_forward_events": MIN_FORWARD_EVENTS_FLOOR,
            },
            "falsifier": "Not a claim: a description of past reports.",
            "registered_by": "lookup",
            "registered_at": "set_by_ci_on_merge",
        }
    )


def window_moves(y: FloatArray, days: int) -> FloatArray:
    """The market's return over every stretch of ``days`` trading days, by its first day."""
    if len(y) < days:
        return np.empty(0)
    growth = np.concatenate(([0.0], np.cumsum(np.log1p(y))))
    return np.expm1(growth[days:] - growth[:-days])


def ordinary_moves(own: MarketData, symbol: str, event_type: str, end_offset: int) -> list[float]:
    """The same for stretches with no scheduled news in them: what a normal day looks like."""
    days = end_offset + 1
    moves = window_moves(own.series(symbol), days)
    busy = contaminated_days(own, event_type, end_offset)
    return [float(m) for i, m in enumerate(moves) if not busy[i : i + days].any()]


def look_up(
    report: tuple[str, str, str], market: tuple[str, str, str], data: MarketData, today: date
) -> LookupResult:
    report_page, event_type, entity = report
    market_page, symbol, venue = market
    claim = question(event_type, entity, symbol, venue)
    backtest = run_backtest(claim, data)
    ranks = {e.event_id: e.value + 0.5 for e in backtest.events}

    own = data.restrict([symbol])  # the same calendar run_backtest used
    y = own.series(symbol)
    days = END_OFFSET + 1
    moves = window_moves(y, days)

    others: dict[int, set[str]] = {}
    ev = own.events.filter(own.events["scheduled"] & (own.events["event_type"] != event_type))
    for kind, when in zip(ev["event_type"].to_list(), ev["date"].to_list(), strict=True):
        i = own.day_index(when)
        if i is not None:
            others.setdefault(i, set()).add(kind)

    matched = matching_events(claim, own).sort("date")
    events: list[PastReport] = []
    for event_id, when in zip(
        matched["event_id"].to_list(), matched["date"].to_list(), strict=True
    ):
        t0 = own.day_index(when)
        if when > own.as_of or t0 is None or t0 + END_OFFSET >= len(y):
            continue
        shared = sorted(set().union(*(others.get(t0 + k, set()) for k in range(days))))
        if event_id not in ranks and not shared:
            continue  # not enough days before it to say what was normal
        events.append(PastReport(event_id, when, float(moves[t0]), ranks.get(event_id), shared))

    counted = [e for e in events if e.size_rank is not None]
    ordinary = ordinary_moves(own, symbol, event_type, END_OFFSET)
    ahead = [d for d in matching_events(claim, data)["date"].to_list() if d > today]
    return LookupResult(
        report_page=report_page,
        market_page=market_page,
        event_type=event_type,
        symbol=symbol,
        backtest=backtest,
        n_bigger=sum(1 for e in counted if e.size_rank is not None and e.size_rank > 0.5),
        n_up=sum(1 for e in counted if e.move > 0),
        ordinary_up=sum(1 for m in ordinary if m > 0) / len(ordinary) if ordinary else None,
        n_ordinary=len(ordinary),
        next_date=min(ahead, default=None),
        events=events,
    )


def look_up_all(data: MarketData, today: date) -> list[LookupResult]:
    """Every pairing whose market has prices and whose report has a calendar in this dataset."""
    out: list[LookupResult] = []
    kinds = set(data.events["event_type"].to_list())
    for report in REPORTS:
        for market in MARKETS:
            if report[1] not in kinds or market[1] not in data.returns:
                continue
            try:
                out.append(look_up(report, market, data, today))
            except DataError:
                continue  # too little data to describe this pairing
    return out
