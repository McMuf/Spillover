import { useEffect, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { Ready, Row } from "../components/Ready";
import { Remind } from "../components/Remind";
import { ReportStrip } from "../components/ReportStrip";
import { SectionHead } from "../components/ui";
import type { Lookup, SiteData } from "../generated/site";
import { countLookup } from "../lib/count";
import { findClaim } from "../lib/data";
import { intervalText, pct, rankPct } from "../lib/format";
import { answer, findLookup, isBigger, isCounted, longDate, lookupPath, marketName, question, reportName, sharedWith, upAndDown, verdict } from "../lib/lookup";
import { shortHeadline } from "../lib/plain";
import { remember } from "../lib/recent";
import { useView } from "../lib/view";
import NotFound from "./NotFound";

const unique = (xs: string[]) => [...new Set(xs)];

/** Two rows of choices: which report, which market. The page you are on is marked. */
function Choices({ site, current }: { site: SiteData; current: Lookup }) {
  const row = (label: string, items: { key: string; text: string; to: Lookup | undefined; on: boolean }[]) => (
    <nav aria-label={label} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
      {items.map(
        (i) =>
          i.to && (
            <Link
              key={i.key}
              to={`/${lookupPath(i.to)}`}
              aria-current={i.on ? "page" : undefined}
              className={`btn shrink-0 whitespace-nowrap px-3.5 py-1.5 text-sm font-semibold ${i.on ? "bg-fg text-bg" : "border border-line text-muted hover:text-fg"}`}
            >
              {i.text}
            </Link>
          ),
      )}
    </nav>
  );
  return (
    <div className="mb-8 space-y-2">
      {row(
        "Report",
        unique(site.lookups.map((l) => l.report)).map((r) => ({ key: r, text: reportName(r).tab, to: findLookup(site, r, current.market), on: r === current.report })),
      )}
      {row(
        "Market",
        unique(site.lookups.map((l) => l.market)).map((m) => ({ key: m, text: marketName(m).tab, to: findLookup(site, current.report, m), on: m === current.market })),
      )}
      <p className="pt-1 text-sm">
        <Link to="/after" className="text-muted underline hover:text-fg">
          Compare all {site.lookups.length}
        </Link>
      </p>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="lift p-4">
      <h2 className="text-[13px] font-medium text-muted">{title}</h2>
      <div className="mt-1.5 space-y-1 text-[15px] leading-relaxed">{children}</div>
    </section>
  );
}

function Lab({ lookup: l, site }: { lookup: Lookup; site: SiteData }) {
  const left = l.events.filter((e) => !isCounted(e)).length;
  const commit = __COMMIT__ === "dev" ? "main" : __COMMIT__;
  const code = (file: string) => `https://github.com/${site.meta.repo}/blob/${commit}/engine/spillover/${file}`;
  const fx = l.market === "dollar" || l.market === "yen";
  return (
    <section aria-labelledby="lab-h" className="mt-12 border-t border-line pt-8" data-testid="lab">
      <SectionHead id="lab-h" title="The numbers" />
      <div className="grid gap-x-10 md:grid-cols-2">
        <dl>
          <Row label="Average size rank (50% is a normal day)">{l.mean === null ? "n/a" : rankPct(l.mean)}</Row>
          <Row label="95% range">{intervalText(l.ci_lo, l.ci_hi, "abs_excess_return")}</Row>
          <Row label="p-value">{l.p_value.toFixed(3)}</Row>
          <Row label={`p-value adjusted for ${site.lookups.length} pairings`}>{l.q_value === null ? "n/a" : l.q_value.toFixed(3)}</Row>
          <Row label="Reports counted">{l.n_counted}</Row>
        </dl>
        <dl>
          <Row label="Left out: other scheduled news in the same days">{left}</Row>
          <Row label="Left out: too little history before them">{l.n_no_history}</Row>
          <Row label="Ordinary two-day stretches">{l.n_ordinary}</Row>
          <Row label="Prices through">{site.meta.data_as_of}</Row>
        </dl>
      </div>
      <div className="mt-6 max-w-3xl space-y-3 text-[15px] leading-relaxed text-muted">
        <p>
          Each move is ranked by size against every stretch of the same length in the 120 trading days that end 10 days before the report,
          leaving out days with scheduled news. The label is clear only when the whole 95% range of the average rank is on one side of 50% and the adjusted p-value is below 0.05, the same rule claims are graded by.
        </p>
        <p>
          The adjustment (Benjamini-Hochberg) is there because checking many pairings makes some look clear by luck. Only the size of the move is
          tested. The up and down counts are a description.
        </p>
        {fx && <p>Dollar and yen rates are taken at noon in New York, so a decision at 2 p.m. shows only in the next day&apos;s rate.</p>}
        <p>
          Made by{" "}
          <a className="underline" href={code("lookup.py")}>
            lookup.py
          </a>{" "}
          and{" "}
          <a className="underline" href={code("eventstudy.py")}>
            eventstudy.py
          </a>
          .
        </p>
      </div>
      <div className="mt-6 max-h-[480px] overflow-auto border border-line" tabIndex={0} role="region" aria-label="Every past report (scrollable)">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Every past {reportName(l.report).one}, newest first</caption>
          <thead className="sticky top-0 bg-surface text-muted">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">Date</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Two-day move</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Size rank</th>
              <th scope="col" className="px-3 py-2 font-medium">More than normal?</th>
            </tr>
          </thead>
          <tbody>
            {[...l.events].reverse().map((e) => (
              <tr key={e.event_id} className="border-t border-line">
                <td className="whitespace-nowrap px-3 py-2">{e.date}</td>
                <td className="px-3 py-2 text-right">{pct(e.move)}</td>
                <td className="px-3 py-2 text-right">{e.size_rank === null ? "" : rankPct(e.size_rank - 0.5)}</td>
                <td className="px-3 py-2">{isCounted(e) ? (isBigger(e) ? "Yes" : "No") : `Not counted: same days as ${sharedWith(e)}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function LookupBody({ site, lookup: l }: { site: SiteData; lookup: Lookup }) {
  const { lab } = useView();
  useEffect(() => {
    remember(l);
    countLookup(l);
  }, [l]);
  const v = verdict(l, site.lookups.length);
  const dir = upAndDown(l);
  const claims = l.claim_ids.map((id) => findClaim(site, id)).filter((c) => c !== undefined);
  return (
    <article>
      <Choices site={site} current={l} />
      <h1 className="max-w-3xl text-[28px] font-bold leading-tight md:text-[38px]">{question(l)}</h1>
      <p className="mt-4 max-w-3xl text-lg leading-relaxed" data-testid="answer">
        {answer(l)}
      </p>
      <p className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span data-testid="verdict" className={`px-2.5 py-1 text-[15px] font-semibold ${v.clear ? "bg-accent-soft text-accent" : "bg-surface-alt text-muted"}`}>
          {v.label}
        </span>
        <span className="text-[15px] text-muted">{v.detail}</span>
      </p>

      <section aria-labelledby="strip-h" className="mt-10">
        <SectionHead id="strip-h" title={`Every past ${reportName(l.report).one}`} />
        <ReportStrip lookup={l} />
      </section>

      <div className="mt-10 grid gap-4 md:grid-cols-2">
        <Panel title="Up or down?">
          <p>{dir.after}</p>
          {dir.ordinary && <p className="text-muted">{dir.ordinary}</p>}
        </Panel>
        <Panel title={`Next ${reportName(l.report).one}`}>
          {l.next_date ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p>{longDate(l.next_date)}</p>
              <Remind report={l.report} />
            </div>
          ) : <p className="text-muted">The next date is not in our calendar yet.</p>}
        </Panel>
      </div>

      <p className="mt-6 text-sm text-muted">This shows what happened around the news, not that the news caused it. Moves cover the day of the report and the next trading day.</p>

      {claims.length > 0 && (
        <p className="mt-3 text-sm text-muted">
          Being tested on future reports:{" "}
          {claims.map((c, i) => (
            <span key={c.claim.id}>
              {i > 0 && ", "}
              <Link to={`/claims/${c.claim.id}`} className="text-fg underline">
                {shortHeadline(c)}
              </Link>
            </span>
          ))}
        </p>
      )}

      {lab && <Lab lookup={l} site={site} />}
    </article>
  );
}

/** /after/fed/sp500: what one market did after every past report of one kind. */
export default function LookupPage() {
  const { report, market } = useParams();
  return (
    <Ready>
      {(site) => {
        const lookup = findLookup(site, report, market);
        return lookup ? <LookupBody site={site} lookup={lookup} /> : <NotFound />;
      }}
    </Ready>
  );
}
