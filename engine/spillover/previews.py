"""Every question the hunch page can answer, worked out ahead of time.

Someone types a hunch, and it becomes one of these: a kind of news, a market, how long to wait,
whether the size or the direction of the move matters, and what counts as normal. There are few
enough combinations with enough data to work all of them out while the site is built, so no server
holds prices and an answer needs no waiting.

Like the lookup pages this is history, never registered or graded, and it adds no statistic: each
answer comes from ``run_backtest``. A hunch that asks exactly what a lookup page asks gets that
page's verdict (see ``site_export.build_previews``), so two pages can never disagree.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from spillover.clear_chance import ClearChance, clear_chance
from spillover.data import DataError, MarketData
from spillover.eventstudy import BacktestReport, Baseline, Measure, matching_events, run_backtest
from spillover.lookup import MARKETS, REPORTS, ordinary_moves, question, window_moves
from spillover.models import MIN_FORWARD_EVENTS_FLOOR

# Fixed lists, like the lookup pages': a combination is here because its data exists, never because
# its result looks interesting.
KINDS: tuple[tuple[str, str], ...] = (
    *((event_type, entity) for _, event_type, entity in REPORTS),
    ("MEGA_TECH_IPO", "NEW_LISTING"),
)
END_OFFSETS = (1, 4, 20)  # the next trading day, a week, a month: the claim form's choices
MEASURES: tuple[Measure, ...] = ("abs_excess_return", "abnormal_return")
# Asked about here only. The lookup pages keep their own fixed list, so adding an industry changes
# neither what they check nor how much they allow for luck.
INDUSTRIES: tuple[tuple[str, str, str], ...] = (
    ("chips", "SOX", "us_index"),
    ("cyber", "NQCYBR", "us_index"),
    ("ai", "NQROBO", "us_index"),
)
# Compared with the wider market instead of its own normal day. The S&P 500 is the wider market,
# and the dollar and yen do not follow it, so this only makes sense for groups of stocks.
AGAINST_MARKET = frozenset({"NASDAQ", *(symbol for _, symbol, _ in INDUSTRIES)})


@dataclass(frozen=True)
class PreviewResult:
    event_type: str
    symbol: str
    end_offset: int
    measure: Measure
    baseline: Baseline
    backtest: BacktestReport
    n_over: int  # moved more than usual, rose, or beat the wider market
    n_under: int  # the other way; a move of exactly nothing is in neither count
    typical: float | None  # the share of ordinary stretches that would do the same
    levels: list[float]  # each counted event for the small chart, 0 to 1, with 0.5 a normal day
    next_date: date | None
    chance: ClearChance | None  # for a claim on the side the past average points to


def _levels(values: list[float], measure: Measure) -> list[float]:
    if measure == "abs_excess_return":
        return [round(v + 0.5, 3) for v in values]  # already a rank
    most = max((abs(v) for v in values), default=0.0) or 1.0
    return [round(0.5 + v / most / 2, 3) for v in values]


def preview(
    kind: tuple[str, str],
    market: tuple[str, str, str],
    end_offset: int,
    measure: Measure,
    baseline: Baseline,
    data: MarketData,
    today: date,
) -> PreviewResult:
    event_type, entity = kind
    _, symbol, venue = market
    claim = question(event_type, entity, symbol, venue, end_offset, measure, baseline)
    b = run_backtest(claim, data)
    values = [e.value for e in b.events]

    typical: float | None = 0.5
    if measure == "abnormal_return" and baseline == "constant_mean":
        # "Rose" in plain words: the market's own return, next to how often it rises anyway.
        own = data.restrict([symbol])
        moves = window_moves(own.series(symbol), end_offset + 1)
        shown = [float(moves[e.day0]) for e in b.events]
        ordinary = ordinary_moves(own, symbol, event_type, end_offset)
        typical = sum(m > 0 for m in ordinary) / len(ordinary) if ordinary else None
    else:
        shown = values

    ahead = [d for d in matching_events(claim, data)["date"].to_list() if d > today]
    return PreviewResult(
        event_type=event_type,
        symbol=symbol,
        end_offset=end_offset,
        measure=measure,
        baseline=baseline,
        backtest=b,
        n_over=sum(v > 0 for v in shown),
        n_under=sum(v < 0 for v in shown),
        typical=typical,
        levels=_levels(shown, measure),
        next_date=min(ahead, default=None),
        chance=clear_chance(
            values,
            [e.event_date for e in b.events],
            1 if b.mean > 0 else -1,
            MIN_FORWARD_EVENTS_FLOOR,
        ),
    )


def preview_all(data: MarketData, today: date) -> list[PreviewResult]:
    """Every combination this dataset has prices and dates for."""
    out: list[PreviewResult] = []
    kinds = set(data.events["event_type"].to_list())
    for kind in KINDS:
        for market in (*MARKETS, *INDUSTRIES):
            if kind[0] not in kinds or market[1] not in data.returns:
                continue
            baselines: tuple[Baseline, ...] = ("constant_mean",)
            if market[1] in AGAINST_MARKET:
                baselines = ("constant_mean", "factor_only")
            for baseline in baselines:
                for end_offset in END_OFFSETS:
                    for measure in MEASURES:
                        try:
                            out.append(
                                preview(kind, market, end_offset, measure, baseline, data, today)
                            )
                        except DataError:
                            continue  # no series to compare with in this dataset
    return out
