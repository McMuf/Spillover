import { Link } from "react-router-dom";
import type { Preview, SiteData } from "../generated/site";
import { intervalText, pct, rankPct } from "../lib/format";
import type { Draft } from "../lib/hunch";
import { answerTo, bars, MARKET_WORDS, NEWS_WORDS, sentence } from "../lib/hunchWords";
import { longDate, lookupPath } from "../lib/lookup";
import { versionsText } from "../lib/versions";
import { HonestLine } from "./HonestLine";
import { drawn, MiniBars } from "./MiniBars";
import { Row } from "./Ready";
import { VerdictPill } from "./ui";

/** What history shows for one question, always next to what ordinary days give. `lab` adds the numbers behind it. */
export function PastAnswer({ draft: d, preview: p, site, versions, lab = false }: { draft: Draft; preview: Preview | undefined; site: SiteData; versions: number; lab?: boolean }) {
  const a = answerTo(d, p);
  const size = p?.measure === "abs_excess_return";
  const page = d.days === 1 && !d.versus ? site.lookups.find((l) => l.event_type === NEWS_WORDS[d.news].type && l.symbol === MARKET_WORDS[d.market].symbol) : undefined;
  return (
    <section aria-labelledby="past-h" className={`lift ${lab ? "p-5" : "p-6 md:p-8"}`} data-testid="past-answer">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="past-h" className="text-[13px] font-medium text-muted">
          What happened before
        </h2>
        <VerdictPill clear={a.clear}>{a.label}</VerdictPill>
      </div>
      {lab && <p className="mt-3 text-sm">{sentence(d)}</p>}
      <div aria-live="polite">
        {a.count && (
          <p className={`mt-5 leading-none tracking-[-0.045em] ${lab ? "text-[48px]" : "text-[68px]"}`}>
            {a.count[0]} <span className={`tracking-[-0.02em] text-muted ${lab ? "text-[22px]" : "text-[30px]"}`}>of {a.count[1]}</span>
          </p>
        )}
        <p className="mt-4 text-[15px] leading-relaxed">{a.words}</p>
        {a.detail && <p className="mt-2 text-[15px] leading-relaxed text-muted">{a.detail}</p>}
        {a.fit && !lab && <p className="mt-2 text-[15px] leading-relaxed text-muted">{a.fit}</p>}
      </div>
      {p && a.count && (
        <div className="mt-6">
          <MiniBars bars={bars(d, p)} centered={!size} height={lab ? 70 : 110} />
          <p className="mt-3 text-xs text-muted">{drawn(p.n_counted)}. Dashed line: {size ? "a normal day" : d.versus ? "what the wider market explains" : "no change"}</p>
        </div>
      )}
      {p && lab && a.count && (
        <dl className="mt-5">
          <Row label={size ? "Average size rank (50% is a normal day)" : `Average move beyond ${d.versus ? "the wider market" : "a normal day"}`}>{p.mean === null ? "n/a" : size ? rankPct(p.mean) : pct(p.mean)}</Row>
          <Row label="95% range">{intervalText(p.ci_lo, p.ci_hi, p.measure)}</Row>
          <Row label="p-value">{p.p_value.toFixed(3)}</Row>
          <Row label={`p-value adjusted for ${p.checked} questions`}>{p.q_value === null ? "n/a" : p.q_value.toFixed(3)}</Row>
          <Row label="Left out: other scheduled news in the same days">{p.n_shared}</Row>
          <Row label="Left out: too little history before them">{p.n_no_history}</Row>
        </dl>
      )}
      <HonestLine className="mt-5" />
      <p className="mt-2 text-sm text-muted">
        History is only a check. A verdict comes from new events, counted after an idea is locked. {versionsText(versions)}
        {versions > 1 && " The more you try, the easier it is to find one that fits by luck."}
      </p>
      {(page || p?.next_date) && (
        <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {page && (
            <Link to={`/${lookupPath(page)}`} className="font-medium text-accent hover:underline">
              See every past time
            </Link>
          )}
          {p?.next_date && <span className="text-muted">Next one: {longDate(p.next_date)}</span>}
        </p>
      )}
    </section>
  );
}
