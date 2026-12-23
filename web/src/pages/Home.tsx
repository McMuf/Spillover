import { useState, type FormEvent } from "react";
import riverTall from "../assets/art/river-tall.webp";
import riverWide from "../assets/art/river-wide.webp";
import { Link, useNavigate } from "react-router-dom";
import { HonestLine } from "../components/HonestLine";
import { Icon } from "../components/Icon";
import { Logo } from "../components/Logo";
import { LookupCard, lookupBars } from "../components/LookupCard";
import { drawn, MiniBars } from "../components/MiniBars";
import { Ready } from "../components/Ready";
import { Remind } from "../components/Remind";
import { VerdictPill } from "../components/ui";
import type { Lookup, SiteData } from "../generated/site";
import { ART, reportArt, type Art } from "../lib/art";
import { answer, findLookup, longDate, lookupPath, marketName, question, reportName, verdict } from "../lib/lookup";
import { forgetRecent, recentLookups } from "../lib/recent";
import { nextReports } from "../lib/remind";

const unique = (xs: string[]) => [...new Set(xs)];

/** Pick a report and a market, and go to the answer. */
function Finder({ site }: { site: SiteData }) {
  const navigate = useNavigate();
  const [report, setReport] = useState(site.lookups[0]!.report);
  const [market, setMarket] = useState(site.lookups[0]!.market);
  const go = (e: FormEvent) => {
    e.preventDefault();
    void navigate(findLookup(site, report, market) ? `/after/${report}/${market}` : "/after");
  };
  const select = "pick mt-1 block w-full py-0 !bg-transparent pl-0 text-[17px] font-medium text-fg !rounded-md";
  const field = "min-w-0 flex-1 px-5 py-3 text-[13px] text-muted";
  return (
    <form onSubmit={go} aria-label="Look up a report and a market" className="lift flex max-w-xl flex-col divide-y divide-line sm:flex-row sm:items-center sm:divide-x sm:divide-y-0 sm:!rounded-full sm:pr-2.5">
      <label className={field}>
        After
        <select value={report} onChange={(e) => setReport(e.target.value)} className={select}>
          {unique(site.lookups.map((l) => l.report)).map((r) => (
            <option key={r} value={r}>
              {reportName(r).tab}
            </option>
          ))}
        </select>
      </label>
      <label className={field}>
        what happens to
        <select value={market} onChange={(e) => setMarket(e.target.value)} className={select}>
          {unique(site.lookups.map((l) => l.market)).map((m) => (
            <option key={m} value={m}>
              {marketName(m).tab}
            </option>
          ))}
        </select>
      </label>
      <div className="p-3 sm:py-0 sm:pl-2 sm:pr-0">
        <button type="submit" className="h-12 w-full bg-pop px-7 text-[15px] font-medium text-on-pop hover:brightness-110">
          Show me
        </button>
      </div>
    </form>
  );
}

/** A small print beside a date, or a calendar where a report has no picture. */
function Thumb({ report }: { report: string }) {
  const art = reportArt(report);
  const small = art && (ART[art] as Art).small;
  if (small) return <img src={small} alt="" width={240} height={180} loading="lazy" className="h-14 w-[74px] rounded-lg object-cover" />;
  return (
    <span className="grid h-10 w-10 place-items-center rounded-full bg-surface-alt text-accent">
      <Icon name="calendar" size={19} />
    </span>
  );
}

/** One finished answer, chosen by the calendar and never by how good its result looks. */
function Answer({ lookup: l, checked }: { lookup: Lookup; checked: number }) {
  const v = verdict(l, checked);
  return (
    <section aria-labelledby="lead-h" className="lift tap relative p-6 md:p-7">
      <div className="flex items-start gap-3">
        <Logo symbol={l.symbol} size={40} />
        <h2 id="lead-h" className="min-w-0 flex-1 text-[17px] font-semibold leading-snug">
          <Link to={`/${lookupPath(l)}`} className="after:absolute after:inset-0 after:content-['']">
            {question(l)}
          </Link>
        </h2>
      </div>
      <p className="mt-6 text-[52px] font-normal leading-none tracking-[-0.04em]">
        {l.n_bigger}{" "}
        <span className="text-2xl tracking-tight text-muted">of {l.n_counted}</span>
      </p>
      <p className="mt-3 text-[15px] leading-relaxed text-muted">{answer(l)}</p>
      <div className="mt-7">
        <MiniBars bars={lookupBars(l)} height={84} />
      </div>
      <p className="mt-2 text-xs text-muted">{drawn(l.n_counted)}. Dashed line: a normal day</p>
      <div className="mt-5">
        <VerdictPill clear={v.clear}>{v.label}</VerdictPill>
      </div>
    </section>
  );
}

function HomeBody({ site }: { site: SiteData }) {
  const [recent, setRecent] = useState(() => recentLookups(site));
  const reports = unique(site.lookups.map((l) => l.report));
  const next = nextReports(site);
  const [tab, setTab] = useState(next[0]?.report ?? "");
  if (site.lookups.length === 0) return <p className="text-muted">There is not enough data to show an answer yet.</p>;
  const lead = site.lookups.find((l) => l.report === next[0]!.report)!;
  const soon = next.filter((n) => n.date);
  return (
    <>
      <section className="bleed grain relative -mt-8 overflow-hidden md:-mt-12">
        <picture>
          <source media="(max-width: 1023px)" srcSet={riverTall} />
          <img src={riverWide} alt="" fetchPriority="high" className="drift absolute inset-x-0 top-0 h-[560px] w-full object-cover object-top lg:h-full lg:object-right" />
        </picture>
        <div className="relative z-10 mx-auto grid max-w-[1200px] items-center gap-12 px-4 pb-12 pt-[230px] md:px-6 lg:min-h-[760px] lg:grid-cols-[minmax(0,1fr)_404px] lg:gap-24 lg:py-16">
        <div>
          <h1 className="display text-[50px] leading-[0.96] md:text-[84px]">What usually happens after the news?</h1>
          <p className="mb-9 mt-6 max-w-md text-lg leading-relaxed text-on-backdrop">Pick a report and a market. See every past time, next to a normal day.</p>
          <Finder site={site} />
          {recent.length > 0 && (
            <p className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span className="text-muted">You looked at</span>
              {recent.map((l) => (
                <Link key={lookupPath(l)} to={`/${lookupPath(l)}`} className="hover:underline">
                  {marketName(l.market).tab} after {reportName(l.report).many}
                </Link>
              ))}
              <button
                type="button"
                onClick={() => {
                  forgetRecent();
                  setRecent([]);
                }}
                className="text-muted hover:text-fg"
              >
                Clear
              </button>
            </p>
          )}
        </div>
        <Answer lookup={lead} checked={site.lookups.length} />
        </div>
      </section>

      <section aria-labelledby="all-h" className="mt-16 md:mt-24">
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <h2 id="all-h" className="display text-[32px] leading-tight md:text-[44px]">
            Report by report
          </h2>
          <Link to="/after" className="text-sm font-medium text-accent hover:underline">
            Compare all {site.lookups.length}
          </Link>
        </div>
        <div role="group" aria-label="Report" className="mb-6 grid grid-cols-3 gap-2.5 md:gap-5">
          {reports.map((r) => {
            const art = reportArt(r);
            const date = next.find((n) => n.report === r)?.date;
            return (
              <button key={r} type="button" aria-pressed={tab === r} onClick={() => setTab(r)} className="square group text-left">
                {art && (
                  <span className="block overflow-hidden rounded-xl md:rounded-2xl">
                    <img src={ART[art].src} alt="" width={960} height={720} loading="lazy" decoding="async" className="aspect-square w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] md:aspect-[4/3]" />
                  </span>
                )}
                <span className={`mt-3 block border-t-2 pt-2.5 text-[13px] font-medium leading-snug md:text-[17px] ${tab === r ? "border-fg" : "border-line text-muted"}`}>
                  {reportName(r).tab}
                  <span className="hidden text-sm font-normal text-muted md:block">{date ? `Next on ${longDate(date)}` : "Next date not set yet"}</span>
                </span>
              </button>
            );
          })}
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {site.lookups
            .filter((l) => l.report === tab)
            .map((l) => (
              <li key={lookupPath(l)}>
                <LookupCard lookup={l} checked={site.lookups.length} />
              </li>
            ))}
        </ul>
        <HonestLine className="mt-4" />
      </section>

      {soon.length > 0 && (
        <section aria-labelledby="next-h" className="mt-14">
          <h2 id="next-h" className="mb-5 display text-[28px] leading-tight">
            Coming up
          </h2>
          <ul className="space-y-3">
            {soon.map(({ report, date }) => (
              <li key={report} className="lift flex flex-wrap items-center gap-4 p-4 md:px-5">
                <Thumb report={report} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium first-letter:uppercase">{reportName(report).one}</p>
                  <p className="text-sm text-muted">{longDate(date!)}</p>
                </div>
                <Remind report={report} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export default function Home() {
  return <Ready>{(site) => <HomeBody site={site} />}</Ready>;
}
