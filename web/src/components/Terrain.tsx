import type { Lookup } from "../generated/site";
import { marketName, reportName } from "../lib/lookup";
import { COLS, heat, profile } from "../lib/terrain";

const W = 1160;
const LEFT = 20;
const SPAN = 760;
const STEP = 30;
const SKEW = 13;
const RISE = 92;
/** Where the back line's flat sheet would lie: room above it for the tallest hill. */
const TOP = 200;
/** The block the surface sits on goes down to this height, so its edges have something to stand on. */
const FLOOR = 0.25;
/**
 * Every pairing's past moves as one surface: along the front, small moves to large; front to back, one line
 * per pairing. Ordinary days would be a flat sheet, so any hill is where the real record differs. The list
 * under it holds the same pairings in numbers.
 */
export function Terrain({ rows }: { rows: Lookup[] }) {
  // Highest average at the back, so nothing tall hides what is behind it.
  const back = rows.map((l) => ({ l, h: profile(l) }));
  const n = back.length;
  const H = TOP + (n - 1) * STEP + (1 - FLOOR) * RISE + 12;
  const at = (row: number, col: number, v: number): [number, number] => [LEFT + (n - 1 - row) * SKEW + (col / COLS) * SPAN, TOP + row * STEP - (v - 1) * RISE];
  const point = (p: [number, number]) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  const front = back[n - 1]!;
  return (
    <figure className="lift overflow-hidden px-3 pb-5 pt-6 md:px-6">
      <figcaption className="px-1">
        <h2 className="display text-[28px] leading-tight">The shape of {rows.reduce((s, l) => s + l.n_counted, 0).toLocaleString("en-US")} past moves</h2>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
          One line per report and market. If report days were like any other days, this would be a flat sheet; a rise on the right means big moves came up more often than on ordinary days. Smoothed, so
          read the shape here and the ranges below.
        </p>
      </figcaption>
      {/* On a phone the names at the right are cut away and the surface takes the full width. */}
      <div className="overflow-hidden">
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-[123%] max-w-none md:w-full" role="img" aria-label="Surface chart: how often each size of move came up after each report, next to ordinary days. The same pairings are listed in numbers below." data-testid="terrain">
          {back.slice(0, -1).map(({ l, h }, r) => {
            const next = back[r + 1]!.h;
            return (
              <g key={`${l.report}-${l.market}`}>
                {h.slice(0, -1).map((v, c) => (
                  <polygon
                    key={c}
                    points={[at(r, c, v), at(r, c + 1, h[c + 1]!), at(r + 1, c + 1, next[c + 1]!), at(r + 1, c, next[c]!)].map(point).join(" ")}
                    fill={heat((v + h[c + 1]! + next[c]! + next[c + 1]!) / 4)}
                    stroke="var(--c-bg)"
                    strokeOpacity={0.55}
                    strokeWidth={1}
                    strokeLinejoin="round"
                  />
                ))}
              </g>
            );
          })}
          {/* The right-hand wall, then the front one, each cut along the surface. */}
          {back.slice(0, -1).map(({ l, h }, r) => (
            <polygon
              key={`wall-${l.report}-${l.market}`}
              points={[at(r, COLS, h[COLS]!), at(r + 1, COLS, back[r + 1]!.h[COLS]!), at(r + 1, COLS, FLOOR), at(r, COLS, FLOOR)].map(point).join(" ")}
              fill="var(--c-surface-alt)"
              stroke="var(--c-line)"
            />
          ))}
          <polygon points={[...front.h.map((v, c) => at(n - 1, c, v)), at(n - 1, COLS, FLOOR), at(n - 1, 0, FLOOR)].map(point).join(" ")} fill="var(--c-surface-alt)" stroke="var(--c-line)" />
          <path d={`M${point(at(n - 1, 0, 1))} L${point(at(n - 1, COLS, 1))}`} stroke="var(--c-fg)" strokeOpacity={0.55} strokeDasharray="2 5" />
          <text x={LEFT + 12} y={at(n - 1, 0, 1)[1] + 22} fill="var(--c-muted)" className="hidden text-[12.5px] md:block">
            Dashed: ordinary days
          </text>
          {back.map(({ l }, r) => {
            const [x, y] = at(r, COLS, FLOOR);
            return (
              <g key={`${l.report}-${l.market}`} className="text-[12.5px]">
                <path d={`M${x + 6} ${y} H942`} stroke="var(--c-line)" />
                <text x={950} y={y + 4} fill="var(--c-muted)">
                  {marketName(l.market).tab} after {reportName(l.report).many}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <div aria-hidden="true" className="mt-2 flex w-[84%] justify-between pl-2 text-xs text-muted md:w-[67.5%] md:pl-5">
        <span>Smallest moves</span>
        <span>Largest moves</span>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs text-muted">
        <span>Half as often as on ordinary days</span>
        <span aria-hidden="true" className="h-2 w-40 rounded-full" style={{ background: `linear-gradient(90deg, ${[0.5, 0.8, 1.1, 1.3, 1.55, 2].map((v) => heat(v)).join(", ")})` }} />
        <span>Twice as often or more</span>
      </div>
    </figure>
  );
}
