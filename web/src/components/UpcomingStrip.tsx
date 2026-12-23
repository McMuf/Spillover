import { Link } from "react-router-dom";
import type { SiteData } from "../generated/site";
import { storyTitle } from "../lib/news";

// Short names so a tile never truncates the event it is about.
const SHORT: Record<string, string> = {
  FOMC_DECISION: "Fed rate decision",
  CPI_RELEASE: "Inflation report (CPI)",
  JOBS_REPORT: "Jobs report",
};

function countdown(date: string): string | null {
  const days = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.now()) / 86_400_000);
  if (days < 0) return null;
  if (days === 0) return "today";
  return days === 1 ? "tomorrow" : `in ${days} days`;
}

const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`)).replace(",", "");

/** Scheduled news day by day: one tile per day that has any, with what comes out and what is waiting for it. */
export function UpcomingStrip({ site }: { site: SiteData }) {
  const live = new Set(site.claims.filter((c) => !c.superseded_by).map((c) => c.claim.id));
  const days = new Map<string, SiteData["upcoming"]>();
  for (const s of [...site.upcoming].sort((a, b) => a.date.localeCompare(b.date))) days.set(s.date, [...(days.get(s.date) ?? []), s]);
  if (days.size === 0) return null;
  return (
    <section aria-labelledby="upcoming-strip-h" className="mb-12">
      <h2 id="upcoming-strip-h" className="mb-4 display text-[28px] leading-tight">
        Coming up
      </h2>
      <ol className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 md:mx-0 md:grid md:grid-cols-4 md:px-0">
        {[...days.entries()].slice(0, 4).map(([date, events]) => {
          const soon = countdown(date);
          return (
            <li key={date} className="lift w-[210px] shrink-0 p-4 md:w-auto">
              <p className="text-[13px] text-muted">
                <time dateTime={date}>{day(date)}</time>
                {soon && <>, {soon}</>}
              </p>
              <ul className="mt-2 space-y-2">
                {events.map((s) => {
                  const n = s.claim_ids.filter((id) => live.has(id)).length;
                  return (
                    <li key={s.event_id}>
                      <Link to={`/events/${s.event_id}`} className="block text-[15px] font-medium hover:underline">
                        {SHORT[s.event_type] ?? storyTitle(s)}
                      </Link>
                      <span className="block text-[13px] text-muted">{n === 0 ? "No claims yet" : `Tests ${n} claim${n === 1 ? "" : "s"}`}</span>
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
