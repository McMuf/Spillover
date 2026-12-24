import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Banner } from "../components/Banner";
import { HonestLine } from "../components/HonestLine";
import { Icon } from "../components/Icon";
import { Logo } from "../components/Logo";
import { LookupCard, lookupBars } from "../components/LookupCard";
import { drawn, MiniBars } from "../components/MiniBars";
import { Ready } from "../components/Ready";
import { Remind } from "../components/Remind";
import { VerdictPill } from "../components/ui";
import type { Lookup, SiteData } from "../generated/site";
import { ART, reportArt } from "../lib/art";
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
    <form onSubmit={go} aria-label="Look up a report and a market" className="lift flex max-w-xl flex-col !bg-[#0f1713]/92 divide-y divide-line sm:flex-row sm:items-center sm:divide-x sm:divide-y-0 sm:!rounded-full sm:pr-2.5">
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

/** One finished answer, chosen by the calendar and never by how good its result looks. */
function Answer({ lookup: l, checked }: { lookup: Lookup; checked: number }) {
  const v = verdict(l, checked);
  return (
    <section aria-labelledby="lead-h" className="lift tap relative grid gap-x-14 gap-y-8 p-6 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:p-9">
      <div>
        <div className="flex items-start gap-3">
          <Logo symbol={l.symbol} size={40} />
          <h2 id="lead-h" className="min-w-0 flex-1 text-[17px] font-semibold leading-snug">
            <Link to={`/${lookupPath(l)}`} className="after:absolute after:inset-0 after:content-['']">
              {question(l)}
            </Link>
          </h2>
        </div>
        <p className="display mt-7 text-[76px] leading-none">
          {l.n_bigger} <span className="text-[34px] text-muted">of {l.n_counted}</span>
        </p>
        <p className="mt-4 text-[15px] leading-relaxed text-muted">{answer(l)}</p>
      </div>
      <div className="flex flex-col justify-end">
        <MiniBars bars={lookupBars(l)} height={150} />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted">{drawn(l.n_counted)}. Dashed line: a normal day</p>
          <VerdictPill clear={v.clear}>{v.label}</VerdictPill>
        </div>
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
      <Banner art="home" size="big" title="What usually happens after the news?">
        <p className="mb-8 mt-5 max-w-md text-lg leading-relaxed text-muted">Pick a report and a market. See every past time, next to a normal day.</p>
        <Finder site={site} />
        <p className="mt-5 text-[15px]">
          <Link to="/submit" className="font-medium underline decoration-muted/60 underline-offset-4 hover:decoration-fg">
            Or type your own hunch
          </Link>
        </p>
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
      </Banner>
      <Answer lookup={lead} checked={site.lookups.length} />

      <section aria-labelledby="all-h" className="mt-16 md:mt-24">
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <h2 id="all-h" className="display text-[32px] leading-tight md:text-[44px]">
            Report by report
          </h2>
          <Link to="/after" className="text-sm font-medium text-accent hover:underline">
            Compare all {site.lookups.length}
          </Link>
        </div>
        <div role="group" aria-label="Report" className="bleed mb-8 grid md:grid-cols-3">
          {reports.map((r) => {
            const art = ART[reportArt(r)];
            const date = next.find((n) => n.report === r)?.date;
            const on = tab === r;
            return (
              <button key={r} type="button" aria-pressed={on} onClick={() => setTab(r)} className="square group relative h-28 overflow-hidden text-left md:h-[max(200px,15vw)]" style={{ background: art.sheet }}>
                <img src={art.src} alt="" loading="lazy" decoding="async" className={`absolute inset-0 h-full w-full object-cover transition-[filter] duration-300 ${on ? "" : "brightness-[0.55] group-hover:brightness-75"}`} />
                <span className="relative flex h-full w-[52%] flex-col justify-end p-4 md:p-6">
                  <span className="display text-[22px] leading-[1.05] md:text-[clamp(22px,2.1vw,32px)]">{reportName(r).tab}</span>
                  <span className="mt-1.5 text-[13px] leading-snug text-on-backdrop">{date ? `Next on ${longDate(date)}` : "Next date not set yet"}</span>
                </span>
                {on && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 bg-accent" />}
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
              <li key={report} className="lift relative flex flex-wrap items-center gap-4 overflow-hidden p-5 md:py-7 md:pl-[250px] md:pr-7">
                <img src={ART[reportArt(report)].tall} alt="" loading="lazy" className="absolute inset-y-0 left-0 hidden h-full w-[240px] object-cover object-[50%_16%] [mask-image:linear-gradient(90deg,black_35%,transparent)] md:block" />
                <div className="relative min-w-0 flex-1">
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
