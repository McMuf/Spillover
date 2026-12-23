import type { SiteData } from "../generated/site";

type Jobs = SiteData["meta"]["jobs"];

/**
 * Shown when grading or ingestion has not succeeded for 3 days. The engine sets each deadline; this
 * compares it with the visitor's clock, so it appears even if the site has stopped being rebuilt.
 */
export function DelayedNotice({ jobs, now = Date.now() }: { jobs: Jobs; now?: number }) {
  const late = jobs.filter((j) => now > Date.parse(j.delayed_after));
  if (late.length === 0) return null;
  const times = late.map((j) => (j.last_success ? Date.parse(j.last_success) : null)).filter((t): t is number => t !== null);
  const since = times.length > 0 ? new Date(Math.min(...times)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : null;
  return (
    <div role="status" data-testid="delayed-notice" className="mx-auto mt-3 w-[calc(100%-1rem)] max-w-[1440px] bg-notice-bg px-4 py-2 text-center text-xs text-notice-fg md:w-[calc(100%-2rem)]">
      <strong className="text-fg">Grading is delayed.</strong> {since ? `The last full update was on ${since}. ` : ""}Locked predictions
      are not affected, and results will appear once it catches up.
    </div>
  );
}
