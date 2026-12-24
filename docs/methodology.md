# Methodology

How Spillover decides whether a kind of news moves a market, as the engine does it today
(rules version **0.2**). The code is the reference: [`engine/spillover/eventstudy.py`](../engine/spillover/eventstudy.py)
(the statistic and test), [`engine/spillover/scoreboard.py`](../engine/spillover/scoreboard.py) (verdicts) and
[`engine/spillover/scoring.py`](../engine/spillover/scoring.py) (grading frozen predictions). If this page and the
code disagree, the code is wrong; please open an issue.

## The idea

On the day of a headline the whole market also moves, so a raw price change says little about the
headline. An **event study** first estimates what the instrument would normally have done, from a
calm stretch of history before the event. The gap between what happened and that normal level is
the **abnormal return**. Adding the abnormal returns across the claim's window gives the
**cumulative abnormal return (CAR)**. Do that for many events of the same kind and ask whether the
average is distinguishable from zero. This is the standard method (MacKinlay 1997; Brown and Warner
1985); Spillover's contribution is applying it in public, to claims frozen before the events.

## One event, step by step

1. **Find events.** Events whose type matches the claim's `event_type` and whose entity is one of its
   `trigger_entities`. Several matching entities on one event count once.
2. **Day 0** is the first trading day on or after the event date. With daily data, news before the
   open and after the close land on the same trading day, so day 0 is a whole day. News published
   at or after 16:00 New York time is dated to the next session.
3. **Estimation window:** the 120 trading days ending 10 trading days before day 0. The 10-day gap
   keeps run-up and leaked news out of the idea of a normal day.
4. **Clean estimation days (rules 0.2).** Days of *other* known news are left out of the estimation
   window: every scheduled event of any type (Fed decisions, CPI, jobs reports) and every event of
   the claim's own type, from its day 0 through the claim's window length. An event needs at least
   60 clean days, otherwise it is dropped and counted as "not enough history".
5. **Baseline.** `factor_only` fits `return = alpha + beta * market` by ordinary least squares on the
   clean days (several factors are allowed). `constant_mean` uses the instrument's own average
   return; it is used when the instrument *is* the market (the S&P 500 has no separate market to
   subtract), so a factor model would explain everything with itself.
6. **Abnormal return** for each window day: actual minus the baseline's prediction. **CAR**: their sum
   over the window (`+1 trading day` means day 0 and day +1).
7. **Contaminated events.** If another scheduled event falls inside the claim's window, the event is
   dropped and counted: its move cannot be told apart from the other news.
8. **Collapse overlaps.** If two events' windows overlap, only the first is kept. Ten headlines
   about one story are one test, not ten.

### Why sum abnormal returns across the window?

News is not absorbed in one tick: prices can move before the open, keep adjusting the next day, or
partly reverse. Summing the daily abnormal returns over the window measures the *total* abnormal
move the claim is about, whatever its timing inside the window. For small daily simple returns the
sum is very close to the compounded abnormal return; the difference matters for long windows,
which is why long-horizon check-ins are reported as descriptions, not verdicts. Summing also keeps
the statistic additive and its variance easy to reason about (about `n_days * sigma^2` under no
effect), which is what the test needs.

### What collapsing overlaps does to the sample

The statistic treats events as independent. Two events whose windows overlap share days, so their
CARs are partly the same numbers; counting both would overstate the evidence and shrink the interval
dishonestly. Collapsing keeps the first, so the **effective sample** is the number of independent
windows. It can be much smaller than the number of headlines (one story repeated by many outlets is
one event), and the site always shows both counts: matched, dropped for history, dropped for overlap
with scheduled news, collapsed, and effective.

## What is tested

- **`abnormal_return`** (direction claims): the CAR. Positive means the instrument beat its baseline.
- **`abs_excess_return`** (bigger-moves claims), **changed in rules 0.2**: the *rank* of the move's size.
  The engine computes `|CAR|` and compares it with the sizes of every same-length run of clean
  estimation days: the share of those ordinary windows that moved less. The tested value is that
  share minus one half, so 0 means typical and +0.3 means "bigger than 80% of ordinary windows". This
  is in the family of nonparametric rank tests for event studies (Corrado 1989).

## The test (rules 0.2)

Across the effective events, the engine takes the mean of the tested values and a **Student
t-interval** (95%, `n - 1` degrees of freedom) and the matching two-sided p-value. A claim's verdict:

| Status | When |
|---|---|
| **Proposed** | Registered, with fewer effective forward events than it requires (at least 8). |
| **Supported** | The fixed sample is complete, the interval excludes zero in the stated direction, and the result survives the false-discovery-rate adjustment. |
| **Not supported** | The fixed sample is complete and the interval excludes zero in the opposite direction. |
| **Inconclusive** | The fixed sample is complete, but the interval includes zero or the result did not survive the adjustment. It means "cannot tell", not "failed". |

The data files keep these names. The site shows them as "Being tested", "Strong evidence for", "Strong
evidence against" and "Not proven yet".

### Why the test changed in rules 0.2

Rules 0.1 used a **percentile bootstrap** interval. An outside review simulated it at the minimum
sample of 8 events and found too many false positives; the project reproduced this before any claim
was graded. Share of 3,000–4,000 simulated claims with **no real effect** that the method would call
significant at a nominal 5% (two-sided):

| Data, 8 events | Percentile bootstrap (0.1) | Student t on the CAR (0.2) | t on the size rank (0.2) |
|---|---|---|---|
| Normal returns | 10.9% | 4.4–5.0% | 5.9–6.1% |
| Fat-tailed returns (t, 3 df) | 12.1% | 3.7–4.5% | 5.5–5.9% |
| Old size measure (`|CAR|` minus typical), skewed | 18.4% | n/a | n/a |

The percentile bootstrap is known to under-cover with small samples: its interval is roughly a
normal interval with the population variance replaced by the (smaller, biased) plug-in variance, and
no small-sample correction. The t-interval's multiplier grows when there are few events. The old
size measure was also lopsided (sizes cannot be negative), which no symmetric interval handles well
at `n = 8`; ranks are close to uniform under no effect, which fixes that. Because a "Supported"
verdict also needs the stated direction, its false-positive rate is about half the two-sided figure
(about 2–3%), before the false-discovery-rate adjustment lowers it further. The simulation is
reproduced by tests in `engine/tests/test_eventstudy.py`, and `spillover placebo-check` runs the same
check on real data with random dates.

### Fixed stopping (rules 0.2)

A claim states how many forward events it needs (`min_forward_events`, at least 8). The verdict uses
**exactly the first that many effective events**, in the order their windows opened. Recomputing the
status after every new event and stopping when it first looks significant ("optional stopping")
inflates false positives far above 5%; a fixed sample removes that freedom. Later events are graded
and shown on the claim page, but never change the verdict.

### Many claims (false discovery rate)

Test enough claims and some will look real by luck. P-values are adjusted with Benjamini-Hochberg.
Since rules 0.2 each claim is adjusted together with the claims that completed their fixed sample on
or before the day it did, so a claim that finishes later can never move an earlier verdict.

## Shown beside the test, never part of it

Two numbers help people read a claim. Neither changes a statistic, a threshold, which events count, a
verdict, the scoreboard or the adjustment across claims, so neither is a change to the rules.

**The simple score** (`engine/spillover/simple_score.py`). For "bigger move" claims only: how many of the
fixed sample's events went as claimed. A size is ranked among ordinary stretches, so ordinary days go
that way about half the time, like a coin. The cut-offs are the widest ends that luck alone reaches no
more than 15% of the time each. With 8 events, 6 or more is "Called it", 2 or fewer is "Busted" and the
rest is "Too close"; luck gives 6 or more 14.5% of the time, about 1 in 7. The cut-offs follow from the
number of events alone, which is fixed at registration. A score is not proof: a claim can be "Called it"
and "Not proven yet" at once, because 8 events are often too few to rule out luck. Claims on direction
get no score, since the share of ordinary days that go up or down is not one half, and control tests get
none because they have nothing to call.

**The chance of a clear answer** (`engine/spillover/clear_chance.py`). If the pattern in a claim's history
is real, how often would the number of events it asks for show it? The engine draws that many of the
claim's past events at random, with repeats, 10,000 times, runs the t-interval above on each draw, and
counts how often it is clear in the stated direction. It needs at least 20 past events. The estimate is
on the hopeful side: it takes the past average as the true one, and leaves out the adjustment across
claims. It is shown before a claim is registered so that its author can ask for more events or a more
frequent event. It never changes the minimum of a registered claim.

## Lookup pages

The pages under `/after/` describe history: what a market did over the day of every past Fed decision,
CPI report or jobs report and the next trading day. They are not claims and are never graded. Each
report and market pairing goes through the same backtest as a "bigger move" claim, so a page and a claim
that ask the same question share their numbers. Reports that share their days with another scheduled report are
shown but not counted. A page says "bigger" or "smaller" only when the whole 95% range is on one side of a
normal day and the p-value, adjusted across every pairing on the site, is below 0.05. The code is
`engine/spillover/lookup.py`.

## Testing a hunch

The page at `/submit` turns a hunch typed in plain words into one of a fixed list of questions: a kind of
news, a market, a direction or a size, one of three lengths of time, and what counts as normal. An AI model
(or, when it is off, fixed rules) only sorts the words into those parts. It sees no results and gives no number.
Which questions can be tested, what was assumed and what is asked back is decided by fixed rules in
`web/src/lib/hunch.ts`.

Every answer is worked out while the site is built, by the same backtest as claims
(`engine/spillover/previews.py`). An answer is called clear only when the whole 95% range is on one side and
the p-value, adjusted across every question the page can answer, is below 0.05. A question that a lookup page
also asks keeps that page's label. Over a month, and often over a week, other scheduled reports fall in the
same days, so little or nothing can be counted; the page says so instead of showing a number.

Besides the markets on the lookup pages, the page covers three industries through published indexes: chips
(PHLX Semiconductor), cybersecurity (Nasdaq CTA Cybersecurity) and AI and robotics (Nasdaq CTA Artificial
Intelligence and Robotics, from December 2017). Some of these are published on US market holidays too, barely
changed; only days the S&P 500 traded are kept, so those do not pass for quiet days. A slow change, such as an
industry moving towards a new technology, has no date and cannot be tested. The page says so and offers news
that does have one.

This is history, not a verdict. The page counts how many different questions a person looked at and saves the
number with whatever they put forward (`versions_previewed`), because trying many versions makes it easier to
find one that fits by luck. The number never changes how a claim is graded.

`server/eval/hunches.csv` holds 70 hunches with the answers we expect, and `server/eval/run.ts` scores each
reader on them.

## Frozen predictions and what the timestamp proves

When a new qualifying event appears, the engine writes a **prediction** for every registered claim it
triggers, before the claim's window closes, and commits it to an append-only ledger with its SHA-256
hash. Each prediction is also submitted to **OpenTimestamps**, which anchors a digest of the file in a
Bitcoin block.

What the proof shows: the exact bytes of that prediction existed no later than that block's time. A
prediction whose proof predates the window's close cannot have been written with knowledge of the
outcome, and changing a single byte breaks both the hash and the proof.

What it does not show: that the claim is a good idea, that the event data or prices are correct,
that the engine scored it correctly (the code and data are public for that), or that nobody wrote
other predictions and kept them private. The last is covered differently: every registered claim
gets a prediction for every qualifying event, automatically, by a public workflow; claims cannot
pick which events count.

## Saved reports and citations

The site is rebuilt every hour, so a citation cannot point at a page that keeps moving. After grading, the
nightly job compares each registered claim's numbers with its last saved report. If they differ, it saves a
new one as `reports/<claim>/<date>.json`, with the commit it was worked out from and a hash of its contents.
Changes to only the date, the commit or how far the prices go do not start a new one.

A report holds results worked out elsewhere: the count, the statistics, every event with whether it counted,
and the same test on past events. It decides nothing. Reports are never edited or deleted; `verify-reports`
checks the hashes, and an older one links to the newest. A claim with no saved report is cited by its live
page and the day it was read.

## Second-order, outlet and AI-analyst claims

Three optional claim fields widen what can be tested. None changes how anything is graded, and a
claim that leaves them out is tested exactly as before, so they are not a rules change.

- **`relation`** marks a second-order claim: news about one company, judged on another market
  (`NVDA` earnings, measured on `TSM`, with `relation: supplier`). The instrument must not be one of
  the trigger entities. The reviewed list in `labels/relations.csv` (one row per link, each with a
  public source) suggests related markets on the claim form and shows on the claim page whether the
  link is listed. An unlisted link is allowed; reviewers judge it in the pull request.
- **`reported_by`** names up to five outlets from the outlet list. Only events whose *earliest*
  headline came from one of them count, so the claim tests whether that outlet's scoops come before
  the market moves. The outlets are frozen with the claim, which is what stops anyone from picking,
  afterwards, the one source out of many that happened to look prophetic.
- **`analyst`** says an AI system wrote the claim (its name, model and version, and optionally a
  hash of its prompt or configuration). The person in `registered_by` still opens the pull request
  and answers for it. The claim is reviewed, frozen and graded like any other; the scoreboard also
  keeps a separate record per analyst.

## Before the news (priced in already?)

Every backtest also measures the claim's statistic over the 5 trading days *before* day 0, against
the same fitted normal as the event window (the estimation window ends 10 days before day 0, so
the two never overlap). If prices had already moved, the claim may be about something else: a
leak, a rumour, or a market that saw the news coming. The claim page says which of these it looks
like ("No clear movement before the news", "Part of the move came before the news", "Most of the
move came before the news"), with the interval. It is a description and never part of a grade.

## Placebo and controls

`clm_placebo_random_dates_*` tests random dates, where nothing should show up; if it is ever
significant, the engine has a bug, and the site raises an alert. `clm_fomc_abs_move_spx_*` is a
**positive control**: bigger S&P 500 moves on Fed days are well documented, so the engine should find
it. The other seed claims are the first real tests; claims about companies wait for single-stock
prices.

## What this cannot tell you

Whether a pattern will persist; why it happens (an event study measures behavior around dates, not
mechanism); anything finer than a day (1-minute crypto prices are now being saved, see the README,
but nothing is graded on them yet); or much from a thin sample (the site shows the wide intervals). Long-horizon check-ins (months to years) are descriptive: over long windows the market
model's errors pile up and many other things happen, so they are never graded. Nothing here is
investment advice.

## Rules changes

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-15 | First rules: percentile bootstrap, `|CAR|` minus typical size for bigger-move claims. |
| 0.2 | 2026-11-20 | Student t-interval; size rank for bigger-move claims; clean estimation days (at least 60); fixed stopping at the stated sample; false-discovery adjustment by completion order. Applied to claims registered afterwards: every claim registered under 0.1 was registered again as a new version, the old versions stay on record as superseded. No claim had been graded. |

## References

- MacKinlay, A. C. (1997). Event studies in economics and finance. *Journal of Economic Literature*, 35(1), 13–39.
- Brown, S. J., and Warner, J. B. (1985). Using daily stock returns: The case of event studies. *Journal of Financial Economics*, 14(1), 3–31.
- Corrado, C. J. (1989). A nonparametric test for abnormal security-price performance in event studies. *Journal of Financial Economics*, 23(2), 385–395.
- Benjamini, Y., and Hochberg, Y. (1995). Controlling the false discovery rate. *Journal of the Royal Statistical Society, Series B*, 57(1), 289–300.
- Hall, P. (1988). Theoretical comparison of bootstrap confidence intervals. *The Annals of Statistics*, 16(3), 927–953.
