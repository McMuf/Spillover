import type { Lookup } from "../generated/site";
import { isClear, rankPct } from "../lib/format";

/** The shared scale of every range on a page, in percent of ordinary stretches. */
export function rangeScale(rows: Lookup[]): [number, number] {
  const ends = rows.flatMap((l) => (l.ci_lo === null || l.ci_hi === null ? [] : [l.ci_lo, l.ci_hi])).map((v) => (v + 0.5) * 100);
  return [Math.min(40, Math.floor(Math.min(50, ...ends) / 10) * 10), Math.max(60, Math.ceil(Math.max(50, ...ends) / 10) * 10)];
}

/** An average size rank as a dot on its 95% range, with a line at 50%, a normal day. */
export function RangeBar({ lookup: l, scale: [from, to] }: { lookup: Lookup; scale: [number, number] }) {
  if (l.mean === null || l.ci_lo === null || l.ci_hi === null) return null;
  const x = (v: number) => (((v + 0.5) * 100 - from) / (to - from)) * 100;
  const clear = l.verdict === "bigger" || l.verdict === "smaller";
  const text = `${rankPct(l.mean)}, range ${rankPct(l.ci_lo)} to ${rankPct(l.ci_hi)}${isClear(l) ? "" : ", which includes a normal day"}`;
  return (
    <div role="img" aria-label={text} title={text} className="relative h-6">
      <span className="absolute inset-y-0 w-px bg-muted" style={{ left: `${x(0)}%` }} />
      <span className={`absolute top-1/2 h-0.5 -translate-y-1/2 ${clear ? "bg-accent" : "bg-muted"}`} style={{ left: `${x(l.ci_lo)}%`, width: `${x(l.ci_hi) - x(l.ci_lo)}%` }} />
      <span className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-bg ${clear ? "bg-accent" : "bg-muted"}`} style={{ left: `${x(l.mean)}%` }} />
    </div>
  );
}
