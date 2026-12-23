import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { SiteClaim, SiteData } from "../generated/site";
import { claimParts, liveSlots, lockedOn, nextDate, pastMarks, shortDate, STAGES, stageOf, type Slot } from "../lib/card";
import { categoryOf, pastAnswer } from "../lib/plain";
import { StatusBadge } from "./StatusBadge";
import { Tag } from "./ui";

const Part = ({ children }: { children: ReactNode }) => <strong className="box-decoration-clone bg-surface-alt px-1.5 py-0.5 font-bold text-fg">{children}</strong>;

/** The claim as a sentence, its four parts set apart from the words that join them. */
export function ClaimSentence({ item }: { item: SiteClaim }) {
  const p = claimParts(item);
  return (
    <>
      When <Part>{p.when},</Part> {p.the}
      <Part>{p.market}</Part> should <Part>{p.should}</Part> within <Part>{p.within}</Part>
    </>
  );
}

const SLOT: Record<Slot, { cls: string; mark: string }> = {
  hit: { cls: "bg-accent text-on-accent", mark: "✓" },
  miss: { cls: "border border-fg text-fg", mark: "✕" },
  counted: { cls: "bg-muted", mark: "" },
  empty: { cls: "border border-dashed border-muted/60", mark: "" },
};

export function LiveSlots({ item, site }: { item: SiteClaim; site: SiteData }) {
  const { slots, said } = liveSlots(item, site);
  return (
    <>
      <div aria-hidden="true" className="flex max-w-[280px] gap-1" data-testid="slots">
        {slots.map((s, i) => (
          <span key={i} data-slot={s} className={`grid h-6 min-w-0 flex-1 place-items-center text-xs font-bold ${SLOT[s].cls}`}>
            {SLOT[s].mark}
          </span>
        ))}
      </div>
      <p className="mt-1.5 text-[13px] leading-snug text-muted">{said}</p>
    </>
  );
}

const LABEL = "w-16 shrink-0 text-[13px] font-semibold text-muted";

/**
 * The one way a claim is shown in a list, on every page: what it says, what history shows next to a normal
 * day, and how the live test is going. `away` opens the claim in a new tab, for cards framed on other sites.
 */
export function ClaimCard({ item, site, level: H = "h3", away, note }: { item: SiteClaim; site: SiteData; level?: "h1" | "h2" | "h3"; away?: string; note?: string }) {
  const past = pastAnswer(item, site.lookups);
  const marks = pastMarks(item);
  const stage = stageOf(item, site);
  const next = nextDate(item, site);
  const locked = lockedOn(item);
  const title = "leading-relaxed after:absolute after:inset-0 after:content-[''] hover:underline";
  return (
    <article className="lift relative flex h-full flex-col gap-4 bg-bg p-4 md:p-5" data-testid="claim-card">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <Tag>{categoryOf(item.claim.event_type)}</Tag>
        {stage === "finished" ? <StatusBadge status={item.status} /> : <span>{STAGES.find((s) => s.key === stage)?.label}</span>}
        {note && <span>{note}</span>}
      </div>
      <H className="text-[17px] text-muted">
        {away ? (
          <a href={away} target="_blank" rel="noopener noreferrer" className={title}>
            <ClaimSentence item={item} />
          </a>
        ) : (
          <Link to={`/claims/${item.claim.id}`} className={title}>
            <ClaimSentence item={item} />
          </Link>
        )}
      </H>
      {item.claim.event_type === "RANDOM_DATE" && (
        <p className="text-sm leading-snug text-muted">A control test. Nothing should show up here; if something does, our method is finding patterns that are not there.</p>
      )}
      <div className="flex gap-3">
        <p className={LABEL}>History</p>
        <div className="min-w-0 flex-1">
          {past ? (
            <>
              <p className="text-sm leading-snug">
                <strong className={past.clear ? "text-accent" : "text-fg"}>{past.label}.</strong> <span className="text-muted">{past.sentence}</span>
              </p>
              <div aria-hidden="true" className="mt-2 flex flex-wrap gap-[3px]" data-testid="past-marks">
                {marks.hits.map((hit, i) => (
                  <span key={i} className={`h-2.5 w-2.5 rounded-full ${hit ? "bg-fg" : "border border-muted"}`} />
                ))}
              </div>
              <p className="mt-1.5 text-[13px] leading-snug text-muted">
                {marks.legend}
                {marks.count && <span className="sr-only"> {marks.count}</span>}
              </p>
            </>
          ) : (
            <p className="text-sm text-muted">No past events we can measure yet.</p>
          )}
        </div>
      </div>
      <div className="flex gap-3">
        <p className={LABEL}>Live</p>
        <div className="min-w-0 flex-1">
          <LiveSlots item={item} site={site} />
        </div>
      </div>
      <p className="mt-auto flex flex-wrap justify-between gap-x-4 border-t border-line pt-3 text-[13px] text-muted">
        <span>{next ? <>Next event {shortDate(next)}</> : "No date set for the next event"}</span>
        {locked ? (
          <span>
            Locked {locked}{" "}
            {/* Above the card's own link, which covers the rest of it. */}
            {away ? (
              <a href={`${away}#verify`} target="_blank" rel="noopener noreferrer" className="relative z-10 underline underline-offset-2 hover:text-fg">
                Verify
              </a>
            ) : (
              <Link to={`/claims/${item.claim.id}#verify`} className="relative z-10 underline underline-offset-2 hover:text-fg">
                Verify
              </Link>
            )}
          </span>
        ) : (
          <span>Draft, not locked yet</span>
        )}
      </p>
      {item.backtest?.data_synthetic && <p className="text-xs text-muted">Demo data, not real markets.</p>}
    </article>
  );
}

/** Claims side by side on wide screens, one per row on a phone. */
export function ClaimCards({ items, site, level, note }: { items: SiteClaim[]; site: SiteData; level?: "h2" | "h3"; note?: (c: SiteClaim) => string | undefined }) {
  return (
    <ul className="grid gap-4 lg:grid-cols-2">
      {items.map((c) => (
        <li key={c.claim.id}>
          <ClaimCard item={c} site={site} level={level} note={note?.(c)} />
        </li>
      ))}
    </ul>
  );
}
