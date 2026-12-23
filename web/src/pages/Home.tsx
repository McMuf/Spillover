import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Ready } from "../components/Ready";
import { Remind } from "../components/Remind";
import { ReportStrip } from "../components/ReportStrip";
import { SectionHead } from "../components/ui";
import type { Lookup, SiteData } from "../generated/site";
import { answer, findLookup, longDate, lookupPath, marketName, question, reportName, verdict } from "../lib/lookup";
import { forgetRecent, recentLookups } from "../lib/recent";
import { nextReports } from "../lib/remind";

const unique = (xs: string[]) => [...new Set(xs)];
const EXAMPLES = ["fed/dollar", "jobs/sp500", "cpi/nasdaq"];

/** Pick a report and a market, and go to the answer. */
function Finder({ site }: { site: SiteData }) {
  const navigate = useNavigate();
  const [report, setReport] = useState(site.lookups[0]!.report);
  const [market, setMarket] = useState(site.lookups[0]!.market);
  const go = (e: FormEvent) => {
    e.preventDefault();
    void navigate(findLookup(site, report, market) ? `/after/${report}/${market}` : "/after");
  };
  const select = "mt-1 block w-full border border-line bg-surface px-3 py-2.5 text-[15px] text-fg";
  return (
    <form onSubmit={go} aria-label="Look up a report and a market" className="grid max-w-3xl items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
      <label className="text-sm text-muted">
        After
        <select value={report} onChange={(e) => setReport(e.target.value)} className={select}>
          {unique(site.lookups.map((l) => l.report)).map((r) => (
            <option key={r} value={r}>
              {reportName(r).tab}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm text-muted">
        what happens to
        <select value={market} onChange={(e) => setMarket(e.target.value)} className={select}>
          {unique(site.lookups.map((l) => l.market)).map((m) => (
            <option key={m} value={m}>
              {marketName(m).tab}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="bg-pop px-6 py-2.5 text-[15px] font-semibold text-on-pop hover:brightness-95">
        Show me
      </button>
    </form>
  );
}

function Links({ items }: { items: Lookup[] }) {
  return (
    <>
      {items.map((l) => (
        <Link key={lookupPath(l)} to={`/${lookupPath(l)}`} className="btn border border-line px-3 py-1 font-medium text-fg hover:bg-surface">
          {marketName(l.market).tab} after {reportName(l.report).many}
        </Link>
      ))}
    </>
  );
}

function HomeBody({ site }: { site: SiteData }) {
  const [recent, setRecent] = useState(() => recentLookups(site));
  if (site.lookups.length === 0) return <p className="text-muted">There is not enough data to show an answer yet.</p>;
  const examples = EXAMPLES.flatMap((id) => findLookup(site, id.split("/")[0], id.split("/")[1]) ?? []);
  const next = nextReports(site);
  // The answer shown in full is chosen by the calendar, never by how good its result looks.
  const lead = site.lookups.find((l) => l.report === next[0]!.report)!;
  const v = verdict(lead, site.lookups.length);
  return (
    <>
      <h1 className="max-w-3xl text-[34px] font-bold leading-[1.1] md:text-[52px]">What usually happens after the news?</h1>
      <p className="mb-6 mt-4 max-w-2xl text-lg leading-relaxed text-muted">
        Pick a report and a market. See every past time, and whether the market moved more than on a normal day.
      </p>
      <Finder site={site} />
      <p className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">Try</span>
        <Links items={examples} />
      </p>
      {recent.length > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">You looked at</span>
          <Links items={recent} />
          <button
            type="button"
            onClick={() => {
              forgetRecent();
              setRecent([]);
            }}
            className="px-2 py-1 text-muted underline hover:text-fg"
          >
            Clear
          </button>
        </p>
      )}

      <section aria-labelledby="next-h" className="mt-12">
        <SectionHead id="next-h" title="Coming up" />
        <ul className="grid gap-3 sm:grid-cols-3">
          {next.map(({ report, date }) => (
            <li key={report} className="lift flex flex-col items-start gap-3 p-4">
              <div>
                <p className="font-semibold first-letter:uppercase">{reportName(report).one}</p>
                <p className="text-sm text-muted">{date ? longDate(date) : "The next date is not in our calendar yet."}</p>
              </div>
              {date && <Remind report={report} />}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="lead-h" className="mt-12">
        <SectionHead id="lead-h" title={question(lead)} />
        <p className="max-w-3xl text-[17px] leading-relaxed">
          {answer(lead)} <span className={`font-semibold ${v.clear ? "text-accent" : "text-muted"}`}>{v.label}.</span>
        </p>
        <div className="mt-6">
          <ReportStrip lookup={lead} />
        </div>
        <p className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
          <Link to={`/${lookupPath(lead)}`} className="underline">
            See the full answer
          </Link>
          <Link to="/after" className="underline">
            Compare all {site.lookups.length}
          </Link>
        </p>
        <p className="mt-4 text-sm text-muted">This shows what happened around the news, not that the news caused it.</p>
      </section>
    </>
  );
}

export default function Home() {
  return <Ready>{(site) => <HomeBody site={site} />}</Ready>;
}
