# Proposal: rules 0.3

**Status:** open for comment, not implemented. Under [GOVERNANCE.md](../../GOVERNANCE.md) a rules change
needs a public pull request open for at least 7 days, and applies only to claims registered afterwards.
Please comment on the pull request. Nothing in the engine changes until this is accepted.

There are two changes: how the control test picks its normal days, and two kinds of headline that are
wrongly recorded as events. Claims covering a group of companies will get their own proposal later.

## 1. Random placebo dates should not count as news

### The problem

The placebo is the project's control test: it runs the engine on random dates, where it should find
nothing. Every December 2026 placebo date was dropped for lack of clean history, and the same is likely
for nearly every date drawn so far.

An event needs at least 60 clean days out of the 120 in its estimation window. Rules 0.2 leaves out
the days of scheduled news *and* of every other event of the claim's own type. For an ordinary claim
that is right: a day with an earnings report is not a normal day. For the placebo, the claim's own
type is `RANDOM_DATE`, where by definition nothing happened. With 4 dates a month and a 2-day window,
the placebo removes its own normal days and lands right around the minimum of 60.

Clean days for each date already drawn, counted with the engine's own functions on the Federal
Reserve's calendar and FRED's release calendar:

| Placebo date | Today (needs 60) | Without the other random dates |
|---|---|---|
| 2026-12-01 | 56 | 88 |
| 2026-12-03 | 55 | 88 |
| 2026-12-04 | 55 | 88 |
| 2026-12-29 | 52 | 89 |
| 2027-01-05 | 55 | 89 |
| 2027-01-12 | 58 | 91 |
| 2027-01-15 | 58 | 91 |
| 2027-01-19 | 59 | 92 |
| 2027-02-09 | 59 | 95 |
| 2027-02-12 | 58 | 94 |
| 2027-02-17 | 59 | 95 |
| 2027-02-19 | 61 | 97 |
| 2027-03-11 | 61 | 97 |
| 2027-03-12 | 62 | 97 |
| 2027-03-22 | 67 | 101 |
| 2027-03-30 | 68 | 103 |

The February and March rows are too high in both columns: CPI and jobs dates for 2027 were not
published when this was counted, so they are missing. With those releases placed at their usual times
of the month, the "today" column is between 52 and 59 for **all 16 dates**.

This makes the control test slow and unpredictable, not impossible. On the real news calendar since
2017, about half of the random dates with a full window of past prices fall under 60. We drew 200 other
sets of random dates on that calendar and started the test each December from 2018 to 2024 (a one-off
count, not part of the script below):

| Time to collect 8 events | Today | Proposed |
|---|---|---|
| Half of the runs finish within | 5.5 months | 2.9 months |
| 90% finish within | 19 months | 3.8 months |
| 99% finish within | 37 months | 4.4 months |

### The change

Events of a control type (today only `RANDOM_DATE`) are not left out of estimation windows.
Scheduled news still is. Everything else about the placebo stays: overlapping windows still count
once, and a date next to scheduled news is still dropped.

### Does the test stay honest?

A random date chosen blind is an ordinary day, so using it as one adds no information about the
outcome. The minimum of 60 clean days does not change for any claim.

We checked with 5,000 made-up markets in which nothing ever happens on a random date, so every
significant result is a false alarm. Returns have fat tails, volatility drifts between calm and wild
spells, and news days are twice as volatile. A well-behaved test gives about 5%.

| Control test on 8 events | Today | Proposed |
|---|---|---|
| False alarms (95% margin) | 7.7% (± 0.7) | 5.3% (± 0.6) |

The simulation is [rules_0_3_control.py](rules_0_3_control.py), and takes under a minute:
`uv run python docs/proposals/rules_0_3_control.py`.

### A limit this turned up

The control claim tests the *move*. A control that tested the *size* of the move would not be fixed by
this change: it gives false alarms about 11% of the time under both rules. When 8 events fall within a
couple of months they share one calm or wild spell, so they are not independent evidence about size.
With events a month or more apart, as in every size claim registered so far, the same simulation gives
about 5%.

So the control stays on the move, and any later claim on the size of moves with closely spaced events
needs its own simulation first.

### Alternatives considered

- **Lower the 60-day minimum.** Rejected: it weakens the normal-day estimate for every real claim.
- **Draw fewer dates a month.** Works, but collecting 8 events takes longer, and the dates already drawn
  are committed and cannot be changed.

### What it needs

- A new version of the placebo claim (`clm_placebo_random_dates_v4`), registered after the change.
  Version 3 stays on record under rules 0.2, and its page should say why it is slow.
- The engine must apply the rule by the rules version a claim was registered under, so version 3 is
  still graded exactly as promised.

## 2. Two kinds of headline that are not events

The free headline labeler reads "Ford sued by families of students who died..." as a regulator's
action and "Red Cross blindsided by Trump's plan to buy its headquarters" as an acquisition. The News
tab no longer shows either as an event.

The labeler that writes to the ledger is unchanged, because tightening it changes which events count.
The proposal is to apply the same two corrections (`shown_event_type` in
[rules_extractor.py](../../engine/spillover/rules_extractor.py)) to the ledger:

- `REGULATORY_ACTION`: "sued by", "fined by" and similar count only when a regulator, court or
  government follows.
- `ACQUISITION_ANNOUNCED`: buying a building or equipment, and "stocks to buy", do not count.

**Effect so far:** none. The corrections change 0 of the 118 headlines in the ledger as of December 23,
2026.

**Claims already registered** keep the labels they were promised. This matters for
`clm_acquisition_announced_crwd_up_v1`, which counts acquisition headlines, so the engine must apply the
corrections only to claims registered under rules 0.3 or later.
