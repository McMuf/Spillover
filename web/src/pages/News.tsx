import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { HonestLine } from "../components/HonestLine";
import { Logo } from "../components/Logo";
import { Banner } from "../components/Banner";
import { Ready } from "../components/Ready";
import { NewsImage } from "../components/NewsImage";
import { Remind } from "../components/Remind";
import { UpcomingStrip } from "../components/UpcomingStrip";
import { ActionLink, Segmented, Tag, TickerChip, VerdictPill } from "../components/ui";
import type { SiteData } from "../generated/site";
import { longDate, reportName } from "../lib/lookup";
import { claimsFor, isTestable, ORIGIN_TAG, storySentence, storyTitle, type Origin, type Story } from "../lib/news";
import { HeadlineActions } from "../components/HeadlineActions";
import { SourceIcon } from "../components/SourceIcon";
import { useLiveNews, type LiveNews } from "../lib/liveNews";
import { desk, matchedTo, pastReports, pastTimes, type PastTimes } from "../lib/newsDesk";

type Filter = "all" | Origin;
type Headline = SiteData["headlines"][number];
const ORDER: Origin[] = ["calendar", "filings", "headlines", "prices"];
const FILTER_LABEL: Record<Origin, string> = {
  calendar: "Fed & macro",
  filings: "Company filings",
  headlines: "Headlines",
  prices: "Price moves",
  control: "Control",
};

function ago(iso: string, now: number): string {
  const mins = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

// --- Latest headlines ---------------------------------------------------------------------------

/** How many slim headlines to show before "Show all". */
const SLIM = 8;

/** The headline links to the article; hovering it, or its "Claim ideas" button, offers to make a claim. */
function HeadlineLink({ h, className = "" }: { h: Headline; className?: string }) {
  return (
    <HeadlineActions h={h} className={className}>
      {h.title}
    </HeadlineActions>
  );
}

function Meta({ h, now }: { h: Headline; now: number }) {
  return (
    <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
      <SourceIcon domain={h.domain} size={16} />
      <span className="min-w-0 truncate">
        {h.domain.replace(/^www\./, "")}, <time dateTime={h.seen_at}>{ago(h.seen_at, now)}</time>
      </span>
    </p>
  );
}

function Picture({ h, onFail, className }: { h: Headline; onFail?: (src: string) => void; className: string }) {
  if (!h.image) return null;
  return (
    <a href={h.url} target="_blank" rel="noopener noreferrer nofollow" tabIndex={-1} aria-hidden="true" className="block shrink-0">
      <NewsImage key={h.image} src={h.image} domain={h.domain} onFail={onFail} className={className} />
    </a>
  );
}

/** The companies in the story and the kind of event it was matched to. */
function Matched({ h, site }: { h: Headline; site: SiteData }) {
  const kind = matchedTo(h);
  if (!kind && h.entities.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {isTestable(h, site) && <Tag>Testable</Tag>}
      {h.entities.map((e) => (
        <TickerChip key={e} symbol={e} />
      ))}
      {kind && <span className="text-[13px] text-muted">Matched to: {kind}</span>}
    </div>
  );
}

/** What each market did after past news of this kind, always next to what ordinary days give. */
function Past({ past, level: H = "h3" }: { past: PastTimes; level?: "h3" | "h4" }) {
  return (
    <div className="mt-6 border-t border-line pt-5 !rounded-none" data-testid="past-times">
      <H className="text-[15px] font-semibold">What happened the last {past.n} times</H>
      <p className="mt-1 text-[13px] leading-snug text-muted">{past.note}</p>
      <ul className="-mx-2 mt-3">
        {past.rows.map((r) => (
          <li key={r.to}>
            <Link to={r.to} className="flex items-center gap-3 rounded-xl px-2 py-2 text-[15px] hover:bg-surface-alt">
              <Logo symbol={r.symbol} size={30} />
              <span className="min-w-0 flex-1 font-medium">
                {r.name}
                {r.score && <span className="block text-[13px] font-normal text-muted">{r.score}</span>}
              </span>
              <VerdictPill clear={r.clear}>{r.label}</VerdictPill>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** With no headline we can say anything about, lead with the next scheduled report and its record. */
function NextReport({ site }: { site: SiteData }) {
  const next = [...site.lookups].filter((l) => l.next_date).sort((a, b) => a.next_date!.localeCompare(b.next_date!))[0];
  const past = next && pastReports(site, next.report);
  return (
    <section aria-labelledby="next-report-h" className="lift p-5 md:p-7">
      <p className="text-sm text-muted" role="status">
        None of today&apos;s headlines match news we have a record for.
      </p>
      {next && past && (
        <>
          <h2 id="next-report-h" className="mt-2 display text-[28px] leading-[1.1] md:text-[36px]">
            Next up: the {reportName(next.report).one} on {longDate(next.next_date!)}
          </h2>
          <Past past={past} />
          <div className="mt-5">
            <Remind report={next.report} />
          </div>
        </>
      )}
    </section>
  );
}

function Lead({ stories, live, site, now }: { stories: Headline[]; live: LiveNews; site: SiteData; now: number }) {
  return (
    <section aria-label="Headlines we have a record for" className="space-y-4">
      {stories.map((h, i) => {
        const past = pastTimes(site, h);
        // The same record is shown once, under the first story about that kind of news.
        const first = past && stories.findIndex((o) => matchedTo(o) === matchedTo(h)) === i;
        return (
          <article key={h.headline_id} data-testid="lead-story" className={`lift p-5 md:p-6 ${live.fresh.has(h.headline_id) ? "arrive" : ""}`}>
            {i === 0 && <Picture h={h} className="mb-5 aspect-[2/1] max-h-[340px] w-full rounded-xl" />}
            <div className="flex gap-4">
              <div className="min-w-0 flex-1">
                <h2 className={i === 0 ? "display text-[28px] leading-[1.1] md:text-[36px]" : "text-lg font-semibold leading-snug"}>
                  <HeadlineLink h={h} />
                </h2>
                <Meta h={h} now={now} />
                <Matched h={h} site={site} />
              </div>
              {i > 0 && <Picture h={h} className="h-20 w-28 rounded-xl md:h-24 md:w-36" />}
            </div>
            {past && first && <Past past={past} />}
            {!past && isTestable(h, site) && (
              <p className="mt-3 text-sm">
                <span className="text-muted">Nobody has tested this kind of news yet.</span>{" "}
                <Link to={`/submit?eventType=${encodeURIComponent(h.event_type)}&view=lab`} className="font-medium text-accent hover:underline">
                  Write a claim about events like this
                </Link>
              </p>
            )}
          </article>
        );
      })}
    </section>
  );
}

function Headlines({ live, site }: { live: LiveNews; site: SiteData }) {
  const now = live.updatedAt ?? Date.now();
  const [all, setAll] = useState(false);
  // Pictures that failed to load; their place goes to a story whose picture works.
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const markBroken = useCallback((src: string) => setBroken((b) => (b.has(src) ? b : new Set(b).add(src))), []);
  const { lead, other } = useMemo(() => desk(site, live.headlines), [site, live.headlines]);
  const newest = live.headlines.reduce((m, h) => (h.seen_at > m ? h.seen_at : m), "");
  const large = [...other.filter((h) => matchedTo(h)), ...other.filter((h) => !matchedTo(h) && h.image && !broken.has(h.image) && h.title.length <= 110)].slice(0, 4);
  const slim = other.filter((h) => !large.includes(h));
  return (
    <div>
      <p className="mb-6 text-sm text-muted">
        <span className="mr-2 inline-flex items-center gap-1.5 font-medium text-fg">
          <span className="relative inline-block h-2 w-2">
            {live.source === "live" && <span className="live-halo absolute inset-0 rounded-full bg-positive" />}
            <span className={`absolute inset-0 rounded-full ${live.source === "live" ? "bg-positive" : "bg-muted"}`} />
          </span>
          {live.source === "live" ? "Live" : newest ? `Updated ${ago(newest, Date.now())}` : "From the last build"}
        </span>
        Headlines we have a record for come first.
      </p>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-12">
        <div className="min-w-0">
          {lead.length > 0 ? <Lead stories={lead.slice(0, 6)} live={live} site={site} now={now} /> : <NextReport site={site} />}
          {large.length > 0 && (
            <section aria-labelledby="other-h" className="mt-12">
              <h2 id="other-h" className="display text-[28px] leading-tight">
                Other headlines
              </h2>
              <ul className="mt-5 grid gap-x-5 gap-y-8 sm:grid-cols-2">
                {large.map((h) => (
                  <li key={h.headline_id} className={live.fresh.has(h.headline_id) ? "arrive" : ""}>
                    {h.image && !broken.has(h.image) && <Picture h={h} onFail={markBroken} className="mb-3 aspect-[16/9] w-full rounded-2xl" />}
                    <h3 className="text-base font-medium leading-snug">
                      <HeadlineLink h={h} />
                    </h3>
                    <Meta h={h} now={now} />
                    <Matched h={h} site={site} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        {slim.length > 0 && (
          <aside aria-label="More headlines" className="min-w-0">
            <h2 className="mb-2 display text-[28px] leading-tight">More headlines</h2>
            <ul>
              {slim.slice(0, all ? undefined : SLIM).map((h) => (
                <li key={h.headline_id} className={`border-b border-line py-3.5 !rounded-none ${live.fresh.has(h.headline_id) ? "arrive" : ""}`}>
                  <a href={h.url} target="_blank" rel="noopener noreferrer nofollow" className="text-[15px] leading-snug hover:underline">
                    {h.title}
                  </a>
                  <Meta h={h} now={now} />
                </li>
              ))}
            </ul>
            {!all && slim.length > SLIM && (
              <button type="button" onClick={() => setAll(true)} className="mt-5 bg-surface-alt px-4 py-2 text-sm font-medium hover:bg-line">
                Show {slim.length - SLIM} more
              </button>
            )}
          </aside>
        )}
      </div>
      <HonestLine className="mt-8" />
      <p className="mt-3 max-w-3xl text-xs leading-relaxed text-muted">
        Headlines come from the public feeds of established outlets, topped up from the{" "}
        <a href="https://www.gdeltproject.org/" className="underline" rel="noopener noreferrer">
          GDELT Project
        </a>
        . We link to articles and never copy them; pictures load from each publisher. Fixed rules match a headline to a kind of event, and they can be wrong (
        <Link to="/label" className="underline">
          help check them
        </Link>
        ). A headline here does not count as an event and never changes a result.
      </p>
    </div>
  );
}

// --- On the record ------------------------------------------------------------------------------

function StoryItem({ story, site }: { story: Story; site: SiteData }) {
  const entity = story.entities[0];
  const claims = claimsFor(site, story).filter((c) => !c.superseded_by);
  return (
    <li className="border-b border-line py-5">
      <div className="flex gap-4">
        <div className="min-w-0 flex-1">
          <p className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted">
            <Tag>{ORIGIN_TAG[story.origin]}</Tag>
            <time dateTime={story.date}>{story.date}</time>
          </p>
          <h2 className="text-base font-medium leading-snug">
            <Link to={`/events/${story.event_id}`} className="hover:underline">
              {storyTitle(story)}
            </Link>
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">{storySentence(story)}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {claims.length > 0 ? (
              <>
                <span className="text-xs text-muted">
                  Tests {claims.length} claim{claims.length === 1 ? "" : "s"}:
                </span>
                {claims.map((c) => (
                  <TickerChip key={c.claim.id} symbol={c.claim.instrument.symbol} to={`/claims/${c.claim.id}`} />
                ))}
              </>
            ) : (
              <span className="text-xs text-muted">No claim tests events like this yet</span>
            )}
          </div>
        </div>
        {/* Where a news site puts a thumbnail: who the story is about. */}
        <div aria-hidden="true" className="hidden shrink-0 sm:block">
          {entity && <Logo symbol={entity} size={56} />}
        </div>
      </div>
    </li>
  );
}

function OnRecord({ site }: { site: SiteData }) {
  const [filter, setFilter] = useState<Filter>("all");
  const present = useMemo(() => ORDER.filter((o) => site.news.some((s) => s.origin === o)), [site]);
  const shown = useMemo(() => site.news.filter((s) => filter === "all" || s.origin === filter), [site, filter]);
  const options = [{ value: "all" as Filter, label: "All" }, ...present.map((o) => ({ value: o as Filter, label: FILTER_LABEL[o] }))];
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        <p className="mb-5 max-w-3xl text-sm leading-relaxed text-muted">
          Events in the record: from official calendars, company SEC filings and labeled headlines. These are what claims
          are tested on. Each opens to what happened, what past events like it did to markets, who is involved, and the
          measured data.
        </p>
        {options.length > 2 && (
          <div className="no-scrollbar mb-2 overflow-x-auto">
            <Segmented label="Show news from" value={filter} onChange={setFilter} options={options} />
          </div>
        )}
        {shown.length > 0 ? (
          <ul>
            {shown.map((s) => (
              <StoryItem key={s.event_id} story={s} site={site} />
            ))}
          </ul>
        ) : (
          <p className="text-muted">No events in the last few months yet.</p>
        )}
      </div>
      <aside aria-label="About the record" className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        <section aria-labelledby="record-about-h" className="lift p-5">
          <h2 id="record-about-h" className="text-[17px] font-semibold">
            Where these come from
          </h2>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-muted">
            <li>
              <span className="font-medium text-fg">Scheduled:</span> Fed decisions, inflation and jobs reports, known in
              advance.
            </li>
            <li>
              <span className="font-medium text-fg">SEC filing:</span> company 8-Ks whose item number says what happened.
            </li>
            <li>
              <span className="font-medium text-fg">Headline:</span> labeled automatically; a sample is checked by people.
            </li>
          </ul>
          <div className="mt-4">
            <ActionLink to="/label" variant="secondary" icon={null}>
              Help check the labels
            </ActionLink>
          </div>
        </section>
      </aside>
    </div>
  );
}

type View = "headlines" | "record";

function News({ site }: { site: SiteData }) {
  const live = useLiveNews(site);
  const [view, setView] = useState<View>("headlines");
  return (
    <div>
      <Banner title="News" art="news">
        <p className="mb-7 mt-5 max-w-lg text-balance text-[17px] leading-relaxed text-muted">Today&apos;s headlines, next to what markets did after news like it.</p>
        <Segmented
          label="Which news"
          value={view}
          onChange={setView}
          options={[
            { value: "headlines", label: `Latest headlines` },
            { value: "record", label: `On the record` },
          ]}
        />
      </Banner>
      {view === "headlines" ? (
        live.headlines.length > 0 ? (
          <Headlines live={live} site={site} />
        ) : (
          <p className="text-muted" role="status">
            {live.checked ? "No headlines right now. They are fetched live while this page is open." : "Loading the latest headlines…"}
          </p>
        )
      ) : (
        <OnRecord site={site} />
      )}
      <div className="mt-14">
        <UpcomingStrip site={site} />
      </div>
    </div>
  );
}

export default function NewsPage() {
  return <Ready>{(site) => <News site={site} />}</Ready>;
}
