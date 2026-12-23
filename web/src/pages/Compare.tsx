import { Link } from "react-router-dom";
import { RangeBar, rangeScale } from "../components/RangeBar";
import { Ready } from "../components/Ready";
import type { SiteData } from "../generated/site";
import { rankPct } from "../lib/format";
import { compared, compareAnswer, lookupPath, marketName, reportName, verdict } from "../lib/lookup";
import { useView } from "../lib/view";

function CompareBody({ site }: { site: SiteData }) {
  const { lab } = useView();
  const rows = compared(site.lookups);
  const scale = rangeScale(rows);
  const n = rows.length;
  const axis = (
    <div aria-hidden="true" className="relative h-5 text-xs text-muted">
      <span className="absolute left-0">{scale[0]}%</span>
      <span className="absolute -translate-x-1/2 whitespace-nowrap text-fg" style={{ left: `${((50 - scale[0]) / (scale[1] - scale[0])) * 100}%` }}>
        normal day
      </span>
      <span className="absolute right-0">{scale[1]}%</span>
    </div>
  );
  return (
    <article>
      <h1 className="max-w-3xl text-[28px] font-bold leading-tight md:text-[38px]">Which reports are followed by bigger moves than on a normal day?</h1>
      <p className="mt-4 max-w-3xl text-lg leading-relaxed" data-testid="answer">
        {compareAnswer(rows)}
      </p>
      <p className="mt-4 max-w-3xl border-l-2 border-accent pl-3 text-[15px] leading-relaxed text-muted" data-testid="luck">
        Read the ranges, not the order. Ranking {n} noisy numbers puts some on top by luck, and the order can change with the next few reports.
      </p>

      <div className="mt-8 gap-6 md:grid md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_minmax(0,0.9fr)]">
        <span className="hidden md:block" />
        {axis}
      </div>
      <ol>
        {rows.map((l) => {
          const v = verdict(l, n);
          return (
            <li key={lookupPath(l)} className="border-t border-line">
              <Link
                to={`/${lookupPath(l)}`}
                className="grid items-center gap-x-6 gap-y-1 py-3 hover:bg-surface md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_minmax(0,0.9fr)]"
              >
                <span>
                  <span className="block font-semibold">{marketName(l.market).tab}</span>
                  <span className="block text-sm text-muted">
                    after {reportName(l.report).many}: {l.n_bigger} of {l.n_counted}
                  </span>
                </span>
                <RangeBar lookup={l} scale={scale} />
                <span className={`text-sm font-semibold ${v.clear ? "text-accent" : "text-muted"}`}>
                  {v.label}
                  {lab && l.mean !== null && l.ci_lo !== null && l.ci_hi !== null && (
                    <span className="block font-normal text-muted">
                      {rankPct(l.mean)} [{rankPct(l.ci_lo)}, {rankPct(l.ci_hi)}], p {l.p_value.toFixed(3)}, adjusted {l.q_value === null ? "n/a" : l.q_value.toFixed(3)}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>

      <div className="mt-6 max-w-3xl space-y-3 text-sm leading-relaxed text-muted">
        <p>
          Each dot is the average size of the move over the day of the report and the next, ranked against ordinary two-day stretches just before
          it. 50% is a normal day. The line through the dot is the range the true average plausibly lies in. Counts are reports with a move bigger
          than on a normal day.
        </p>
        {lab && (
          <p data-testid="lab">
            A label is clear only when the whole 95% range is on one side of 50% and the p-value, adjusted for all {n} pairings (Benjamini-Hochberg),
            is below 0.05. Every pairing with a calendar and prices is listed, whatever it shows.
          </p>
        )}
        <p>This shows what happened around the news, not that the news caused it.</p>
      </div>
    </article>
  );
}

/** /after: every report and market pairing on one scale. */
export default function ComparePage() {
  return <Ready>{(site) => <CompareBody site={site} />}</Ready>;
}
