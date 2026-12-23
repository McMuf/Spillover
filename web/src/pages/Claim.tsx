import { CheckIns } from "../components/CheckIns";
import { citeBibtex, citeText } from "../lib/cite";
import { Discussion } from "../components/Discussion";
import { PersonLink } from "../components/PersonLink";
import { Ticker } from "../components/Ticker";
import { commentsOn, discussionTerm } from "../lib/community";
import * as Tabs from "@radix-ui/react-tabs";
import { lazy, Suspense, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AreaChart } from "../components/AreaChart";
import { LiveSlots } from "../components/ClaimCard";
import { ForwardLogTable } from "../components/ForwardLogTable";
import { HonestLine } from "../components/HonestLine";
import { Histogram } from "../components/Histogram";
import { Icon } from "../components/Icon";
import { Logo } from "../components/Logo";
import { drawn, MiniBars } from "../components/MiniBars";
import { SpilloverPath } from "../components/SpilloverPath";
import { Ready, Row } from "../components/Ready";
import { CutOffs, Ending } from "../components/SimpleScore";
import { StatusBadge } from "../components/StatusBadge";
import { ChallengeList, ReplicationList } from "../components/Submissions";
import { OutlineTag, PillButton, TAB_CLASS, VerdictPill } from "../components/ui";
import type { SiteClaim, SiteData } from "../generated/site";
import { instrumentName } from "../lib/brands";
import { nextDate, pastBars, shortDate } from "../lib/card";
import { findClaim } from "../lib/data";
import { embedSnippet } from "../lib/embed";
import { claimStat, dirText, intervalText, pct, resultStat, scoreboardRow, venueLabel, windowLabel, type Direction } from "../lib/format";
import { challengeTemplate, newFileUrl, replicationTemplate } from "../lib/lanes";
import { Verify } from "../components/Verify";
import { entryNumbers } from "../lib/ledger";
import { factorNames } from "../lib/paths";
import { beforeTheNews, eventHeadline, outletsText, pastAnswer, pastStat, relationText, shortHeadline, whatPastDataSays, whatWeTest } from "../lib/plain";
import { chanceText } from "../lib/score";
import { pageUrl } from "../lib/site";

// The charting library is large, so it loads only when the Evidence tab is opened.
const TONE: Record<Direction, "up" | "down" | "neutral"> = { up: "up", down: "down", flat: "neutral" };


const EventWindowChart = lazy(() =>
  import("../components/EventWindowChart").then((m) => ({ default: m.EventWindowChart })),
);

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const H3 = "mb-3 text-lg font-semibold";
const PANEL = "lift p-5 md:p-6";
const FOLD = "fold py-4";

/* ---------- Situation overview ---------- */

function Situation({ item, site }: { item: SiteClaim; site: SiteData }) {
  const c = item.claim;
  const b = item.backtest;
  const verdict = whatPastDataSays(item, site.lookups);
  const before = beforeTheNews(item);
  const link = relationText(item);
  const outlets = outletsText(item);
  const row = scoreboardRow(site.scoreboard.claims, c.id);
  const recent = [...(b?.events ?? [])].sort((x, y) => y.event_date.localeCompare(x.event_date)).slice(0, 4);
  const findEvent = (id: string) => site.events.find((e) => e.event_id === id);

  const fact = "border-t border-line pt-5 first:border-t-0 first:pt-0 !rounded-none";
  const more = "cursor-pointer text-[15px] font-medium";
  return (
    <div className="space-y-4">
      <section className={`${PANEL} space-y-5 text-[15px] leading-relaxed`} aria-label="Situation overview">
        <div className={fact}>
          <h2 className="font-semibold">What the past shows</h2>
          <p className="mt-1 text-muted">
            {verdict.headline}. {verdict.detail}
          </p>
        </div>
        {before && (
          <div className={fact}>
            <h2 className="font-semibold">Before the news</h2>
            <p className="mt-1 text-muted">
              {before.headline}. {before.detail}
            </p>
          </div>
        )}
        {b?.clear_chance && c.event_type !== "RANDOM_DATE" && (
          <div className={fact}>
            <h2 className="font-semibold">Chance of a clear answer</h2>
            <p className="mt-1 text-muted">{chanceText(b.clear_chance)}</p>
            <p className="mt-2 text-[13px] text-muted">
              An estimate from {b.clear_chance.n_history} past events, taking their average as the true one, so it is on the
              hopeful side. It never changes the test.
            </p>
          </div>
        )}
        <div className={fact}>
          <h2 className="font-semibold">What would prove it wrong</h2>
          <p className="mt-1 text-muted">{clean(c.falsifier)}</p>
        </div>
        <div className={fact}>
          <h2 className="font-semibold">The claim, as registered</h2>
          <p className="mt-1">{clean(c.statement)}</p>
          <p className="mt-2 text-[13px] text-muted">
            {c.analyst && (
              <>
                Written by the AI analyst <span className="font-medium text-fg">{c.analyst.name}</span>
                {` (${c.analyst.model}, ${c.analyst.version}). `}
              </>
            )}
            A past pattern is not a prediction. Only events after registration count, and the claim needs at least {c.success.min_forward_events} of
            them before the strict test can say anything.
          </p>
        </div>
      </section>

      {recent.length > 0 && (
        <section className={PANEL} aria-labelledby="recent-h">
          <h2 id="recent-h" className="mb-2 font-semibold">
            Recent events
          </h2>
          <ul>
            {recent.map((e) => {
              const ev = findEvent(e.event_id);
              return (
                <li key={e.event_id} className="flex flex-wrap justify-between gap-x-6 border-t border-line py-3 text-[15px] first:border-t-0 last:pb-0 !rounded-none">
                  <Link to={`/events/${e.event_id}`} className="hover:underline">
                    {ev ? eventHeadline(ev) : e.event_id}
                  </Link>
                  <span className="text-sm text-muted">{shortDate(e.event_date)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="lift divide-y divide-line px-5 md:px-6">
      <details className={FOLD}>
        <summary className={more}>How the claim is wired</summary>
        <div className="mt-5">
          <SpilloverPath item={item} site={site} />
        </div>
      </details>

      <details className={FOLD}>
        <summary className={more}>Technical summary</summary>
        <dl className="mt-3">
          <Row label="Id">
            <span className="font-mono text-xs [overflow-wrap:anywhere]">{c.id}</span>
          </Row>
          <Row label="Expected direction">{c.expected_sign}</Row>
          <Row label="Window">{b ? windowLabel(b.window_days) : c.window.end}</Row>
          <Row label="Baseline">
            {c.baseline.replace("_", " ")}
            {c.baseline === "factor_only" ? ` (${factorNames(c).join(" + ")})` : ""}
          </Row>
          <Row label="Measure">{c.measure.replace(/_/g, " ")}</Row>
          {link && (
            <Row label="Second-order link">
              {link}
              {". "}
              {item.relation_source ? (
                <a href={item.relation_source.source} className="underline" rel="noopener noreferrer" target="_blank">
                  On the reviewed list
                </a>
              ) : (
                <span className="text-muted">Not on the reviewed list yet</span>
              )}
            </Row>
          )}
          {outlets && <Row label="Counts stories first reported by">{outlets}</Row>}
          {b?.priced_in && b.priced_in.n_events >= 2 && (
            <Row label={`Before the news (${b.priced_in.pre_days} days)`}>
              <span className={resultStat(c.measure, b.priced_in).cls}>{resultStat(c.measure, b.priced_in).text}</span>{" "}
              <span className="text-muted">{intervalText(b.priced_in.ci_lo, b.priced_in.ci_hi, c.measure)}</span>
            </Row>
          )}
          {b ? (
            <>
              <Row label="Backtest estimate">
                <span className={pastStat(item, site.lookups).cls}>{pastStat(item, site.lookups).text}</span> <span className="text-muted">{intervalText(b.ci_lo, b.ci_hi, c.measure)}</span>
              </Row>
              <Row label="Backtest sample">
                n={b.n_effective} effective of {b.n_matched} matched
              </Row>
              <Row label="As of">
                {b.as_of}
                {b.data_synthetic ? " (synthetic data)" : ""}
              </Row>
            </>
          ) : (
            <Row label="Backtest">{item.backtest_error ?? "not available"}</Row>
          )}
          <Row label="Forward evidence">{row ? `${row.effective_events} of ${row.min_events} events` : "none: claim is not registered"}</Row>
        </dl>
      </details>

      <EmbedBox claimId={c.id} />

      <details className={FOLD}>
        <summary className={more}>Claim file (YAML)</summary>
        <pre tabIndex={0} aria-label="Claim file (scrollable)" className="mt-3 overflow-x-auto whitespace-pre-wrap break-words font-mono text-xs text-muted">
          {item.yaml}
        </pre>
      </details>
      </div>
    </div>
  );
}

function EmbedBox({ claimId }: { claimId: string }) {
  const [copied, setCopied] = useState(false);
  const snippet = embedSnippet(pageUrl(""), claimId);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this snippet:", snippet);
    }
  };
  return (
    <details className={FOLD}>
      <summary className="cursor-pointer text-[15px] font-medium">Embed this claim</summary>
      <p className="mt-3 text-sm text-muted">
        Paste this into a blog post or web page to show a live, read-only card for this claim. It always shows the current
        status and keeps the &ldquo;not investment advice&rdquo; line.
      </p>
      <label className="mt-3 block text-sm text-muted">
        Embed code
        <textarea
          readOnly
          rows={3}
          value={snippet}
          onFocus={(e) => e.currentTarget.select()}
          className="mt-1 w-full bg-surface-alt p-3 font-mono text-xs text-fg"
        />
      </label>
      <button type="button" onClick={copy} className="mt-2 bg-surface-alt px-4 py-2 text-sm font-semibold hover:bg-line">
        {copied ? "Copied" : "Copy embed code"}
      </button>
    </details>
  );
}

/* ---------- Markets ---------- */

function Markets({ item, site, setTab }: { item: SiteClaim; site: SiteData; setTab: (t: string) => void }) {
  const c = item.claim;
  const b = item.backtest;
  const chart = item.chart;
  const cards = [
    {
      symbol: c.instrument.symbol,
      tag: venueLabel(c.instrument.venue),
      idea: c.instrument.basket
        ? `An equal-weighted basket of ${c.instrument.basket.join(", ")}: its daily return is the average of theirs. The line shows its average path around past events; the dashed line is the event day.`
        : `${instrumentName(c.instrument.symbol)} is the market this claim is about. The line shows its average path around past events; the dashed line is the event day.`,
      main: true,
    },
    ...factorNames(c).map((f) => ({
      symbol: f,
      tag: "control",
      idea: `${instrumentName(f)} is subtracted out, so the result shows only what ${factorNames(c).length > 1 ? "these controls do" : "the overall market does"} not explain.`,
      main: false,
    })),
  ];
  return (
    <div className="space-y-4">
      {cards.map((m) => (
        <section key={m.symbol} aria-label={`${m.symbol} market`} className={PANEL}>
          <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
            <div className="flex items-center gap-3">
              <Logo symbol={m.symbol} size={40} />
              <div>
                <p className="flex items-center gap-2">
                  <span className="text-[17px] font-semibold">{m.symbol}</span>
                  <OutlineTag>{m.tag}</OutlineTag>
                </p>
                <p className="text-sm text-muted">{instrumentName(m.symbol)}</p>
              </div>
            </div>
            {m.main && b && (
              <div className="text-right">
                <p className={`text-[17px] font-semibold tabular-nums ${pastStat(item, site.lookups).cls}`}>{pastStat(item, site.lookups).value}</p>
                {pastStat(item, site.lookups).note && <p className="text-xs text-muted">{pastStat(item, site.lookups).note}</p>}
                <p className="text-[13px] font-medium text-muted">Backtest, {b.n_effective} events</p>
              </div>
            )}
          </div>
          <p className="flex items-start gap-2 py-4 text-[15px] leading-relaxed">
            <span className="mt-0.5 shrink-0 text-muted">
              <Icon name="bulb" size={16} />
            </span>
            {m.idea}
          </p>
          {m.main && chart && <AreaChart values={chart.mean} markIndex={chart.days.indexOf(0)} height={170} tone={TONE[pastStat(item, site.lookups).dir]} />}
          {m.main && (
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setTab("evidence")} className="bg-pop py-2.5 font-medium text-on-pop hover:brightness-110">
                View evidence
              </button>
              <button type="button" onClick={() => setTab("sides")} className="bg-surface-alt py-2.5 font-medium hover:bg-line">
                Challenge
              </button>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

/* ---------- Opposite sides ---------- */

function Sides({ item, site }: { item: SiteClaim; site: SiteData }) {
  const repo = site.meta.repo;
  const id = item.claim.id;
  const q = new URLSearchParams({ template: "challenge.yml", title: `Challenge: ${id}`, claim: id });
  const registered = item.status !== "Draft";
  const verdict = whatPastDataSays(item, site.lookups);
  const link = "inline-flex bg-surface-alt px-4 py-2 text-sm font-semibold hover:bg-line";
  return (
    <div className="space-y-6">
      <section className={PANEL} aria-label="Opposite sides">
        <h2 className="text-lg font-semibold">Does the pattern hold up?</h2>
        <div className="mt-5 grid gap-6 text-[15px] leading-relaxed md:grid-cols-2">
          <div>
            <h3 className="mb-1 text-[13px] font-medium text-accent">Supporters</h3>
            <p>{clean(item.claim.statement)}</p>
            <p className="mt-1 text-muted">{verdict.headline}.</p>
          </div>
          <div>
            <h3 className="mb-1 text-[13px] font-medium text-muted">Skeptics</h3>
            <p>{clean(item.claim.falsifier)}</p>
            <p className="mt-1 text-muted">
              {item.challenges.length} challenge{item.challenges.length === 1 ? "" : "s"} and {item.replications.length} replication
              {item.replications.length === 1 ? "" : "s"} filed so far.
            </p>
          </div>
        </div>
      </section>

      <p className="text-[15px] leading-relaxed text-muted">
        Disagreement is structured here. A <strong className="text-fg">challenge</strong> argues the claim is wrong, with
        evidence. A <strong className="text-fg">replication</strong> reruns it with named changes; the engine runs it and writes
        the result, so nobody can hand-write a favorable one. Both are reviewed, append-only pull requests.
      </p>

      {!registered && (
        <p role="note" className="bg-surface p-4 text-sm text-muted">
          This claim is a draft. Challenges and replications apply after it is registered; before that, comment on its pull
          request.
        </p>
      )}

      <section aria-labelledby="resp-h">
        <h2 id="resp-h" className={H3}>Counter-claims and refinements ({item.responses.length})</h2>
        {item.claim.responds_to && (
          <p className="mb-3 bg-surface p-4 text-sm">
            This claim is a {item.claim.responds_to.stance === "counter" ? "counter-claim to" : "refinement of"}{" "}
            <Link className="font-semibold text-accent underline" to={`/claims/${item.claim.responds_to.claim}`}>
              {item.claim.responds_to.claim}
            </Link>
            .
          </p>
        )}
        {item.responses.length > 0 ? (
          <ul className="space-y-2">
            {item.responses.map((r) => (
              <li key={r.claim_id} className="lift p-4">
                <span className={`mr-2 rounded-md px-2 py-0.5 text-[11px] font-semibold ${r.stance === "counter" ? "bg-pop text-on-pop" : "bg-surface-alt"}`}>
                  {r.stance === "counter" ? "Counter-claim" : "Refinement"}
                </span>
                <Link className="text-[15px] font-semibold hover:underline" to={`/claims/${r.claim_id}`}>
                  {r.statement}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="bg-surface p-4 text-sm text-muted">
            None yet. A counter-claim expects the opposite and is graded on its own, by the same rules, on the same events.
          </p>
        )}
      </section>

      <section aria-labelledby="chl-h">
        <h2 id="chl-h" className={H3}>Challenges ({item.challenges.length})</h2>
        {item.challenges.length > 0 ? <ChallengeList items={item.challenges} /> : <p className="bg-surface p-4 text-sm text-muted">None yet.</p>}
      </section>

      <section aria-labelledby="rep-h">
        <h2 id="rep-h" className={H3}>Replications ({item.replications.length})</h2>
        {item.replications.length > 0 ? <ReplicationList items={item.replications} measure={item.claim.measure} /> : <p className="bg-surface p-4 text-sm text-muted">None yet.</p>}
      </section>

      <section aria-labelledby="start-h" className="space-y-3">
        <h2 id="start-h" className={H3}>Contribute</h2>
        <div className="flex flex-wrap gap-2">
          <Link className="btn inline-flex bg-pop px-4 py-2 text-sm font-semibold text-on-pop hover:brightness-95" to={`/submit?counter=${encodeURIComponent(id)}`}>
            Write a counter-claim
          </Link>
          <Link className={link} to={`/submit?refine=${encodeURIComponent(id)}`}>
            Refine this claim
          </Link>
          <a className={link} href={newFileUrl(repo, "challenges", "chl_REPLACE_ME_v1.yaml", challengeTemplate(id))}>
            Write a challenge (pull request)
          </a>
          <a className={link} href={newFileUrl(repo, "replications", "rep_REPLACE_ME_v1.yaml", replicationTemplate(id))}>
            Propose a replication (pull request)
          </a>
          <a className={link} href={`https://github.com/${repo}/issues/new?${q.toString()}`}>
            Raise it as an issue first
          </a>
        </div>
        <p className="text-xs leading-relaxed text-muted">
          The links open GitHub&apos;s editor with the file pre-filled. Rename it to match the id you choose, fill in the
          placeholders, and choose &ldquo;Create a new branch and start a pull request&rdquo;. Leave{" "}
          <code className="font-mono">submitted_at</code> as it is; CI stamps it.
        </p>
      </section>
    </div>
  );
}

/* ---------- Evidence ---------- */

function Evidence({ item, site }: { item: SiteClaim; site: SiteData }) {
  const [mode, setMode] = useState<"chart" | "table">("chart");
  const b = item.backtest;
  const chart = item.chart;
  const placebo = site.claims.find((p) => p.claim.event_type === "RANDOM_DATE" && !p.superseded_by && p.backtest && p.claim.id !== item.claim.id);
  const isPlacebo = item.claim.event_type === "RANDOM_DATE";
  if (!b) return <p className="text-muted">No backtest could be run: {item.backtest_error}</p>;
  const tableWrap = "overflow-auto bg-surface";
  const th = "px-4 py-3 text-[13px] font-medium text-muted";

  return (
    <div className="space-y-8">
      <p className="text-sm text-muted">
        These are <strong className="text-fg">backtest</strong> results on past events, not forward evidence. Only events after
        registration count as forward evidence.{b.data_synthetic && " The data here is simulated."}
      </p>

      <CheckIns item={item} />

      {chart && (
        <section aria-labelledby="chart-h">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="chart-h" className="text-lg font-semibold">Event window</h2>
            <div role="group" aria-label="Chart or table" className="flex gap-2">
              {(["chart", "table"] as const).map((m) => (
                <PillButton key={m} active={mode === m} onClick={() => setMode(m)}>
                  {m}
                </PillButton>
              ))}
            </div>
          </div>
          {mode === "chart" ? (
            <Suspense fallback={<p className="text-muted">Loading chart…</p>}>
              <EventWindowChart chart={chart} tone={TONE[pastStat(item, site.lookups).dir]} />
            </Suspense>
          ) : (
            <div tabIndex={0} role="region" aria-label="Mean path by day (scrollable)" className={`${tableWrap} max-h-80`}>
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Mean abnormal path by trading day relative to the event</caption>
                <thead className="sticky top-0 bg-surface">
                  <tr><th scope="col" className={th}>Day</th><th scope="col" className={th}>Mean level</th><th scope="col" className={th}>Low</th><th scope="col" className={th}>High</th></tr>
                </thead>
                <tbody>
                  {chart.days.map((d, i) => (
                    <tr key={d} className="border-t border-line">
                      <td className="px-4 py-2">{d}</td>
                      <td className="px-4 py-2">{chart.mean[i]?.toFixed(2)}</td>
                      <td className="px-4 py-2">{chart.lo[i]?.toFixed(2)}</td>
                      <td className="px-4 py-2">{chart.hi[i]?.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section aria-labelledby="dist-h">
        <h2 id="dist-h" className={H3}>Distribution across events</h2>
        <Histogram values={b.events.map((e) => e.value)} title="Per-event statistic" />
      </section>

      <section aria-labelledby="placebo-h">
        <h2 id="placebo-h" className={H3}>Placebo comparison</h2>
        {isPlacebo ? (
          <p className="text-sm text-muted">This is a placebo: random dates should show nothing.</p>
        ) : placebo?.backtest ? (
          <div tabIndex={0} role="region" aria-label="Placebo comparison (scrollable)" className={tableWrap}>
            <table className="w-full min-w-[28rem] text-left text-sm">
              <caption className="sr-only">This claim compared with the placebo</caption>
              <thead>
                <tr><th scope="col" className={th}>Claim</th><th scope="col" className={th}>Estimate</th><th scope="col" className={th}>95% interval</th><th scope="col" className={th}>n</th></tr>
              </thead>
              <tbody>
                {[item, placebo].map((s) => (
                  <tr key={s.claim.id} className="border-t border-line">
                    <td className="px-4 py-2.5 font-mono text-xs">{s.claim.id}</td>
                    <td className={`px-4 py-2.5 font-semibold ${resultStat(s.claim.measure, s.backtest).cls}`}>{resultStat(s.claim.measure, s.backtest).text}</td>
                    <td className="px-4 py-2.5">{intervalText(s.backtest?.ci_lo ?? null, s.backtest?.ci_hi ?? null, s.claim.measure)}</td>
                    <td className="px-4 py-2.5">{s.backtest?.n_effective}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted">No placebo claim is available to compare against.</p>
        )}
      </section>

      <section aria-labelledby="events-h">
        <h2 id="events-h" className={H3}>Every historical event used ({b.events.length})</h2>
        <p className="mb-3 text-sm text-muted">
          {b.n_matched} matched; {b.n_no_history} dropped for too little history, {b.n_scheduled_overlap} for a scheduled-event
          overlap, {b.n_overlap_collapsed} collapsed as overlapping.
        </p>
        <div tabIndex={0} role="region" aria-label="Historical events (scrollable)" className={`${tableWrap} max-h-80`}>
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Historical events</caption>
            <thead className="sticky top-0 bg-surface">
              <tr><th scope="col" className={th}>Date</th><th scope="col" className={th}>Event</th><th scope="col" className={th}>Window CAR</th><th scope="col" className={th}>Statistic</th></tr>
            </thead>
            <tbody>
              {b.events.map((e) => (
                <tr key={e.event_id} className="border-t border-line">
                  <td className="px-4 py-2">{e.event_date}</td>
                  <td className="px-4 py-2"><Link className="font-mono text-xs text-accent hover:underline" to={`/events/${e.event_id}`}>{e.event_id}</Link></td>
                  <td className={`px-4 py-2 ${dirText(e.car)}`}>{pct(e.car)}</td>
                  <td className={`px-4 py-2 ${claimStat(item.claim.measure, e.value).cls}`}>{claimStat(item.claim.measure, e.value).text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/* ---------- Page ---------- */

function ClaimBody({ item, site }: { item: SiteClaim; site: SiteData }) {
  const c = item.claim;
  const b = item.backtest;
  const [tab, setTab] = useState("overview");
  const [copied, setCopied] = useState<"text" | "bibtex" | null>(null);
  const cite = {
    id: c.id,
    title: shortHeadline(item),
    author: c.registered_by,
    registeredAt: /^\d{4}-/.test(c.registered_at) ? c.registered_at : null,
    url: pageUrl(`claims/${c.id}`),
    repo: site.meta.repo,
    commit: __COMMIT__,
    rulesVersion: site.meta.rules_version,
    engineVersion: site.meta.engine_version,
  };
  const past = pastAnswer(item, site.lookups);
  const marks = pastBars(item);
  const next = nextDate(item, site);
  const entryNo = entryNumbers(site).get(c.id);

  const copy = async (kind: "text" | "bibtex") => {
    const text = kind === "text" ? citeText(cite) : citeBibtex(cite);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      window.prompt("Copy this citation:", text);
    }
  };

  return (
    <div>
      <header className="mb-10 max-w-4xl">
        <Link to="/browse" className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-fg">
          <Icon name="back" size={16} />
          All claims
        </Link>
        <div className="flex items-start gap-4">
          <Logo symbol={c.instrument.symbol} size={52} />
          <div className="min-w-0">
            <h1 className="text-[28px] font-semibold leading-[1.12] tracking-tight md:text-[42px]">{shortHeadline(item)}</h1>
          </div>
        </div>
        <p className="mt-4 max-w-3xl text-[17px] leading-relaxed text-muted">{whatWeTest(item)}</p>
        <div className="mt-4 text-[13px] text-muted">
          <span>
            By <PersonLink handle={c.registered_by} className="font-medium text-fg hover:underline" />
            {entryNo ? `, entry no. ${entryNo}. ` : ". "}
          </span>
          <Verify item={item} repo={site.meta.repo} />
        </div>
      </header>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Tabs.Root value={tab} onValueChange={setTab} className="min-w-0">
          <Tabs.List aria-label="Claim sections" className="no-scrollbar mb-6 flex gap-7 overflow-x-auto border-b border-line">
            <Tabs.Trigger value="overview" className={TAB_CLASS}>Overview</Tabs.Trigger>
            <Tabs.Trigger value="markets" className={TAB_CLASS}>Markets</Tabs.Trigger>
            <Tabs.Trigger value="sides" className={TAB_CLASS}>Opposite sides ({item.challenges.length + item.replications.length})</Tabs.Trigger>
            <Tabs.Trigger value="evidence" className={TAB_CLASS}>Evidence</Tabs.Trigger>
            <Tabs.Trigger value="forward" className={TAB_CLASS}>Forward log ({item.forward_log.length})</Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value="overview"><Situation item={item} site={site} /></Tabs.Content>
          <Tabs.Content value="markets"><Markets item={item} site={site} setTab={setTab} /></Tabs.Content>
          <Tabs.Content value="sides"><Sides item={item} site={site} /></Tabs.Content>
          <Tabs.Content value="evidence"><Evidence item={item} site={site} /></Tabs.Content>
          <Tabs.Content value="forward"><ForwardLogTable rows={item.forward_log} measure={item.claim.measure} /></Tabs.Content>
          <HonestLine className="mt-8" />
          <div className="mt-8">
            <Discussion term={discussionTerm("claim", item.claim.id)} label="claim" comments={commentsOn(site.community, discussionTerm("claim", item.claim.id))} />
          </div>
        </Tabs.Root>

        {/* Where a market page has its order ticket: the evidence so far and the citation. Nothing to buy. */}
        <aside aria-label="Claim summary" className="order-first lg:order-none lg:sticky lg:top-24 lg:self-start">
          <div className={PANEL}>
            <h2 className="text-[13px] font-medium text-muted">{b ? `Average over ${b.n_effective} past events` : "Past events"}</h2>
            {past && b ? (
              <>
                <p data-testid="claim-number" className="mt-3 text-[52px] font-semibold leading-none tracking-tight">
                  <Ticker text={past.number} />
                </p>
                <p className="mt-3 text-sm leading-snug text-muted">{past.about}</p>
                <div className="mt-6">
                  <MiniBars bars={marks.bars} centered={marks.centered} height={64} />
                </div>
                <p className="mt-2 text-xs text-muted">
                  {drawn(marks.bars.length)}. Dashed line: a normal day
                  {marks.count && <span className="sr-only">. {marks.count}</span>}
                </p>
                <div className="mt-5">
                  <VerdictPill clear={past.clear}>{past.label}</VerdictPill>
                </div>
                <p className="mt-3 text-xs text-muted">
                  95% range {intervalText(b.ci_lo, b.ci_hi, c.measure)}, as of {shortDate(b.as_of)}
                  {b.data_synthetic && ", synthetic data"}
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm text-muted">No backtest available.</p>
            )}
            <div className="mt-6 border-t border-line pt-5 !rounded-none">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[13px] font-medium text-muted">Live test</h2>
                {!item.score?.result && <StatusBadge status={item.status} />}
              </div>
              {item.score?.result && (
                <div className="mb-4">
                  <Ending item={item} />
                </div>
              )}
              <LiveSlots item={item} site={site} />
              <CutOffs item={item} />
              {next && <p className="mt-2 text-[13px] text-muted">Next event {shortDate(next)}</p>}
            </div>
            <div className="mt-6 grid gap-2">
              <button type="button" onClick={() => setTab("sides")} className="flex items-center justify-center gap-2 bg-surface-alt py-2.5 text-sm font-medium hover:bg-line">
                <Icon name="flag" size={16} />
                Challenge this claim
              </button>
              <div className="grid grid-cols-[1fr_auto] gap-2">
                <button type="button" onClick={() => void copy("text")} className="flex items-center justify-center gap-2 bg-surface-alt py-2.5 text-sm font-medium hover:bg-line">
                  <Icon name="copy" size={16} />
                  {copied === "text" ? "Copied" : "Copy citation"}
                </button>
                <button type="button" onClick={() => void copy("bibtex")} aria-label="Copy as BibTeX, for LaTeX papers" className="bg-surface-alt px-4 py-2.5 text-sm font-medium hover:bg-line">
                  {copied === "bibtex" ? "Copied" : "BibTeX"}
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function ClaimPage() {
  const { id } = useParams();
  return (
    <Ready>
      {(site) => {
        const item = findClaim(site, id);
        return item ? (
          <ClaimBody item={item} site={site} />
        ) : (
          <p>
            No claim named <code className="font-mono">{id}</code>. <Link className="text-accent underline" to="/browse">Back to all claims</Link>.
          </p>
        );
      }}
    </Ready>
  );
}
