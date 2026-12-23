import { useEffect, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { ClaimCards } from "../components/ClaimCard";
import { HonestLine } from "../components/HonestLine";
import { Ready, Row } from "../components/Ready";
import { Remind } from "../components/Remind";
import { ReportStrip } from "../components/ReportStrip";
import { Logo } from "../components/Logo";
import { Plate } from "../components/Plate";
import { SectionHead, VerdictPill } from "../components/ui";
import type { Lookup, SiteData } from "../generated/site";
import { reportArt } from "../lib/art";
import { countLookup } from "../lib/count";
import { findClaim } from "../lib/data";
import { intervalText, pct, rankPct } from "../lib/format";
import { answer, findLookup, isBigger, isCounted, longDate, lookupPath, marketName, question, reportName, sharedWith, upAndDown, verdict } from "../lib/lookup";
import { remember } from "../lib/recent";
import { useView } from "../lib/view";
import NotFound from "./NotFound";

const unique = (xs: string[]) => [...new Set(xs)];

/** Which report and which market. The page you are on is marked. */
function Choices({ site, current }: { site: SiteData; current: Lookup }) {
  const reports = unique(site.lookups.map((l) => l.report)).map((r) => ({ key: r, text: reportName(r).tab, to: findLookup(site, r, current.market), on: r === current.report }));
  const markets = unique(site.lookups.map((l) => l.market)).map((m) => ({ key: m, text: marketName(m).tab, to: findLookup(site, current.report, m), on: m === current.market }));
  const row = "no-scrollbar -mx-4 flex overflow-x-auto px-4 md:mx-0 md:px-0";
  return (
    <div className="mb-10 flex flex-wrap items-center gap-x-5 gap-y-3">
      <nav aria-label="Report" className={row}>
        <span className="flex rounded-full bg-surface p-1">
          {reports.map(
            (i) =>
              i.to && (
                <Link key={i.key} to={`/${lookupPath(i.to)}`} aria-current={i.on ? "page" : undefined} className={`shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium ${i.on ? "bg-surface-alt text-fg" : "text-muted hover:text-fg"}`}>
                  {i.text}
                </Link>
              ),
          )}
        </span>
      </nav>
      <nav aria-label="Market" className={`${row} gap-1`}>
        {markets.map(
          (i) =>
            i.to && (
              <Link key={i.key} to={`/${lookupPath(i.to)}`} aria-current={i.on ? "page" : undefined} className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full py-1.5 pl-1.5 pr-3.5 text-sm font-medium ${i.on ? "bg-surface-alt text-fg" : "text-muted hover:text-fg"}`}>
                <Logo symbol={i.to.symbol} size={24} />
                {i.text}
              </Link>
            ),
        )}
      </nav>
      <Link to="/after" className="text-sm font-medium text-accent hover:underline lg:ml-auto">
        Compare all {site.lookups.length}
      </Link>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="lift p-5">
      <h2 className="text-[13px] font-medium text-muted">{title}</h2>
      <div className="mt-2 text-[15px] leading-relaxed">{children}</div>
    </section>
  );
}

function Lab({ lookup: l, site }: { lookup: Lookup; site: SiteData }) {
  const left = l.events.filter((e) => !isCounted(e)).length;
  const commit = __COMMIT__ === "dev" ? "main" : __COMMIT__;
  const code = (file: string) => `https://github.com/${site.meta.repo}/blob/${commit}/engine/spillover/${file}`;
  const fx = l.market === "dollar" || l.market === "yen";
  return (
    <section aria-labelledby="lab-h" className="lift mt-14 p-5 md:p-7" data-testid="lab">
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
      <div className="mt-6 max-h-[480px] overflow-auto rounded-xl" tabIndex={0} role="region" aria-label="Every past report (scrollable)">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Every past {reportName(l.report).one}, newest first</caption>
          <thead className="sticky top-0 bg-surface-alt text-muted">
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
  const art = reportArt(l.report);
  const claims = l.claim_ids.map((id) => findClaim(site, id)).filter((c) => c !== undefined);
  return (
    <article>
      <Choices site={site} current={l} />
      <header className="grid items-center gap-x-14 gap-y-7 md:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
        <div>
      <h1 className="max-w-3xl display text-[34px] leading-[1.06] md:text-[52px]">{question(l)}</h1>
      <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-muted" data-testid="answer">
        {answer(l)}
      </p>
        </div>
        {art && <Plate name={art} caption className="aspect-[2/1] md:aspect-[4/3]" />}
      </header>

      <div className="mt-8 grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section aria-labelledby="strip-h" className="lift min-w-0 p-5 md:p-7">
          <h2 id="strip-h" className="mb-2 text-lg font-semibold">
            Every past {reportName(l.report).one}
          </h2>
          <ReportStrip lookup={l} />
        </section>
        <div className="grid content-start gap-4 sm:grid-cols-3 lg:grid-cols-1">
          <Panel title="Bigger than on a normal day">
            <p className="text-[40px] font-normal leading-none tracking-[-0.04em]">
              {l.n_bigger}{" "}
              <span className="text-xl tracking-tight text-muted">of {l.n_counted}</span>
            </p>
            <p className="mt-2 text-sm text-muted">About {Math.round(l.n_counted / 2)} is typical</p>
            <div className="mt-4">
              <VerdictPill clear={v.clear} testId="verdict">
                {v.label}
              </VerdictPill>
              <p className="mt-2 text-[13px] leading-snug text-muted">{v.detail}</p>
            </div>
          </Panel>
          <Panel title="Up or down?">
            <p>{dir.after}</p>
            {dir.ordinary && <p className="mt-1 text-sm text-muted">{dir.ordinary}</p>}
          </Panel>
          <Panel title={`Next ${reportName(l.report).one}`}>
            {l.next_date ? (
              <>
                <p className="mb-3">{longDate(l.next_date)}</p>
                <Remind report={l.report} />
              </>
            ) : (
              <p className="text-muted">The next date is not in our calendar yet.</p>
            )}
          </Panel>
        </div>
      </div>

      <HonestLine className="mt-5">Moves cover the day of the report and the next trading day.</HonestLine>

      {claims.length > 0 && (
        <section aria-labelledby="live-h" className="mt-14">
          <SectionHead id="live-h" title={`Being tested on future ${reportName(l.report).many}`} />
          <ClaimCards items={claims} site={site} />
        </section>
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
