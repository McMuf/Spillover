import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { SiteClaim, SiteData } from "../generated/site";
import { claimParts, liveSlots, lockedOn, nextDate, pastBars, shortDate, stageOf } from "../lib/card";
import { pastAnswer } from "../lib/plain";
import { Basin } from "./Basin";
import { Logo } from "./Logo";
import { drawn, MiniBars } from "./MiniBars";
import { Ending } from "./SimpleScore";
import { VerdictPill } from "./ui";

const Part = ({ children }: { children: ReactNode }) => <strong className="font-semibold text-fg">{children}</strong>;

/** The claim as a sentence: its four parts in white, the words that join them in grey. */
export function ClaimSentence({ item }: { item: SiteClaim }) {
  const p = claimParts(item);
  return (
    <>
      When <Part>{p.when}</Part>, {p.the}
      <Part>{p.market}</Part> should <Part>{p.should}</Part> within <Part>{p.within}</Part>
    </>
  );
}

/** The live test so far: a small basin with a layer per result, and the count in words. */
function Live({ item }: { item: SiteClaim }) {
  const { slots, said } = liveSlots(item);
  return (
    <div className="flex items-center gap-3">
      <Basin slots={slots} small className="h-10 w-auto shrink-0" />
      <span className="text-[13px] leading-snug text-muted">{said}</span>
    </div>
  );
}

/**
 * The one way a claim is shown in a list, on every page: what it says, what history shows next to a normal
 * day, and how the live test is going. `away` opens the claim in a new tab, for cards framed on other sites.
 */
export function ClaimCard({ item, site, level: H = "h3", away, note }: { item: SiteClaim; site: SiteData; level?: "h1" | "h2" | "h3"; away?: string; note?: string }) {
  const past = pastAnswer(item, site.previews);
  const { bars, centered, count } = pastBars(item);
  const next = nextDate(item, site);
  const locked = lockedOn(item);
  const title = "after:absolute after:inset-0 after:content-['']";
  const verify = "relative z-10 underline underline-offset-2 hover:text-fg";
  return (
    <article className="lift tap relative flex h-full flex-col p-5 md:p-6" data-testid="claim-card">
      <div className="flex items-start gap-3.5">
        <Logo symbol={item.claim.instrument.symbol} size={40} />
        <div className="min-w-0 flex-1">
          <H className="text-[16px] font-normal leading-snug tracking-[-0.011em] text-muted">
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
            <p className="mt-2 text-[13px] leading-snug text-muted">A control test. Nothing should show up here; if something does, our method is finding patterns that are not there.</p>
          )}
          {note && <p className="mt-1 text-[13px] text-muted">{note}</p>}
        </div>
      </div>
      {past ? (
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-[32px] font-normal leading-none tracking-[-0.04em]">{past.number}</p>
            <VerdictPill clear={past.clear}>{past.label}</VerdictPill>
          </div>
          <p className="mt-2 text-[13px] leading-snug text-muted">{past.about}</p>
          <div className="mt-4" data-testid="past-marks">
            <MiniBars bars={bars} centered={centered} />
          </div>
          <p className="mt-2 text-xs text-muted">
            {drawn(bars.length)}. Dashed line: a normal day
            {count && <span className="sr-only">. {count}</span>}
          </p>
        </div>
      ) : (
        <p className="mt-6 text-sm text-muted">No past events we can measure yet.</p>
      )}
      <div className="mt-auto pt-5">
        <div className="space-y-3 border-t border-line pt-4 !rounded-none">
          {stageOf(item, site) === "finished" && <Ending item={item} />}
          <Live item={item} />
          <p className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted">
            <span>{stageOf(item, site) === "finished" ? "All results in" : next ? `Next event ${shortDate(next)}` : "Next date not set"}</span>
            {locked ? (
              <span>
                Locked {locked}{" "}
                {/* Above the card's own link, which covers the rest of it. */}
                {away ? (
                  <a href={`${away}#verify`} target="_blank" rel="noopener noreferrer" className={verify}>
                    Verify
                  </a>
                ) : (
                  <Link to={`/claims/${item.claim.id}#verify`} className={verify}>
                    Verify
                  </Link>
                )}
              </span>
            ) : (
              <span>Draft, not locked yet</span>
            )}
          </p>
          {item.backtest?.data_synthetic && <p className="text-xs text-muted">Demo data, not real markets.</p>}
        </div>
      </div>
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
