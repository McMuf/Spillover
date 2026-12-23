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

const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`)).replace(",", "");

/** Scheduled news day by day: one tile per day that has any, with what comes out and what is waiting for it. */
export function UpcomingStrip({ site }: { site: SiteData }) {
  const live = new Set(site.claims.filter((c) => !c.superseded_by).map((c) => c.claim.id));
  const days = new Map<string, SiteData["upcoming"]>();
  for (const s of [...site.upcoming].sort((a, b) => a.date.localeCompare(b.date))) days.set(s.date, [...(days.get(s.date) ?? []), s]);
  if (days.size === 0) return null;
  return (
    <section aria-labelledby="upcoming-strip-h" className="mb-8">
      <h2 id="upcoming-strip-h" className="mb-2 text-[13px] font-medium text-muted">
        Coming up
      </h2>
      <ol className="no-scrollbar -mx-4 flex overflow-x-auto px-4 md:mx-0 md:px-0">
        {[...days.entries()].slice(0, 8).map(([date, events]) => {
          const soon = countdown(date);
          return (
            <li key={date} className="w-[176px] shrink-0 border-l border-line px-3 pb-1 first:border-l-0 first:pl-0">
              <p className="text-[13px]">
                <time dateTime={date} className="font-semibold">
                  {day(date)}
                </time>
              </p>
              {soon && <p className="text-xs text-muted">{soon}</p>}
              <ul className="mt-2 space-y-2">
                {events.map((s) => {
                  const n = s.claim_ids.filter((id) => live.has(id)).length;
                  return (
                    <li key={s.event_id}>
                      <Link to={`/events/${s.event_id}`} className="block text-sm hover:underline">
                        {SHORT[s.event_type] ?? storyTitle(s)}
                        <span className="block text-xs text-muted">{n === 0 ? "No claims yet" : `Tests ${n} claim${n === 1 ? "" : "s"}`}</span>
                      </Link>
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
