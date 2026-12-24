import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { SiteClaim, SiteData } from "../generated/site";
import { countedRows, layersOf, liveSlots, nextDate, shortDate } from "../lib/card";
import { STATUS_LABEL } from "../lib/format";
import { isSize, layerName, questionOf, scoreLine, scoreNote, sizeText } from "../lib/moments";
import { useAccount } from "../lib/account";
import { canPick } from "../lib/picks";
import { whyBoth } from "../lib/score";
import { eventArt } from "../lib/art";
import { Banner } from "./Banner";
import { Basin } from "./Basin";
import { Icon } from "./Icon";
import { Logo } from "./Logo";
import { PickSide } from "./PickSide";
import { Remind } from "./Remind";
import { Share } from "./Share";
import { CutOffs } from "./SimpleScore";
import { StatusBadge } from "./StatusBadge";

type ForwardRow = SiteClaim["forward_log"][number];
const ROW = "flex w-full flex-wrap items-baseline gap-x-4 gap-y-0.5 px-4 py-3 text-left text-[15px]";
const REPORT: Record<string, string> = { FOMC_DECISION: "fed", CPI_RELEASE: "cpi", JOBS_REPORT: "jobs" };

function Result({ row, item }: { row: ForwardRow; item: SiteClaim }) {
  return (
    <>
      <span className="w-24 shrink-0 text-muted">{shortDate(row.event_date)}</span>
      <span className="order-last w-full text-[13px] text-muted sm:order-none sm:w-auto sm:flex-1 sm:text-[15px]">
        {isSize(item) && row.value !== null ? sizeText(item, row.value) : ""}
      </span>
      <span className="ml-auto font-medium">{row.hit ? "As claimed" : "Missed"}</span>
    </>
  );
}

/**
 * The top of a claim's page: the question, the score next to what ordinary days would give, the basin, and
 * one row per event. Tapping a row picks out its layer. `children` goes under the buttons.
 */
export function Tracker({ item, site, children }: { item: SiteClaim; site: SiteData; children?: ReactNode }) {
  const [lit, setLit] = useState<string | null>(null);
  const { slots } = liveSlots(item);
  const { perLayer } = layersOf(slots);
  const rows = countedRows(item);
  const aside = item.forward_log.filter((f) => f.status === "graded" && !f.counted);
  const at = rows.findIndex((r) => r.event_id === lit);
  const next = nextDate(item, site);
  const report = REPORT[item.claim.event_type];
  const done = rows.length >= slots.length;
  const canRemind = !done && next && report && site.lookups.some((l) => l.report === report && l.next_date);
  const note = scoreNote(item);
  const account = useAccount();
  const mine = account.picks.filter((p) => p.claim_id === item.claim.id);
  const side = mine.find((p) => !p.ended_at)?.side ?? null;
  const picking = account.phase !== "off" && canPick(item);

  return (
    <section aria-label="Live test">
      <Banner
        title={questionOf(item)}
        art={eventArt(item.claim.event_type)}
        size="long"
        above={
          <div className="flex items-center justify-between gap-4">
            <Link to="/browse" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-fg">
              <Icon name="back" size={16} />
              All claims
            </Link>
            <Logo symbol={item.claim.instrument.symbol} size={40} />
          </div>
        }
      >
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p data-testid="score-line" className="text-[26px] font-semibold leading-tight tracking-tight text-accent">
            {scoreLine(item)}
          </p>
          {!item.score?.result && <span className="[--c-surface-alt:rgb(0_0_0/0.5)]"><StatusBadge status={item.status} /></span>}
        </div>
        {note && <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">{note}</p>}
        {item.score?.result && (
          <p data-testid="ending" className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">
            Strict test: <span className="font-medium text-fg">{STATUS_LABEL[item.status]}</span>. {whyBoth(item.score, item.status)}
          </p>
        )}
      </Banner>
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div>
        {(picking || mine.length > 0) && <PickSide item={item} />}
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Share item={item} previews={site.previews} side={side} quiet={picking && !side} />
          {canRemind && <Remind report={report} />}
        </div>
        {children}
      </div>

      <div className="flex justify-center lg:row-span-2 lg:items-start lg:pt-2">
        <Basin slots={slots} lit={at === -1 ? null : Math.floor(at / perLayer)} className="h-64 w-auto lg:h-auto lg:w-full" />
      </div>

      <div>
        <h2 className="mb-3 display text-[24px] leading-tight">{perLayer === 1 ? `Each ${layerName(item)} adds a layer` : `Every ${perLayer} results add a layer`}</h2>
        <ul className="lift overflow-hidden py-1.5">
          {rows.map((r) => (
            <li key={r.event_id}>
              <button type="button" aria-pressed={lit === r.event_id} onClick={() => setLit(lit === r.event_id ? null : r.event_id)} className={`${ROW} !rounded-none ${lit === r.event_id ? "bg-surface-alt" : "hover:bg-surface-alt"}`}>
                <Result row={r} item={item} />
              </button>
            </li>
          ))}
          {aside.map((r) => (
            <li key={r.event_id} className={`${ROW} text-muted`}>
              <span className="w-24 shrink-0">{shortDate(r.event_date)}</span>
              <span className="flex-1">{done && r.event_date > rows.at(-1)!.event_date ? "Not counted: it came after the last result needed" : "Not counted: its days overlapped other scheduled news"}</span>
            </li>
          ))}
          {!done && (
            <li className={ROW}>
              <span className="w-24 shrink-0 font-medium text-accent">Next</span>
              <span className="flex-1">{next ? shortDate(next) : "Date not set yet"}</span>
            </li>
          )}
        </ul>
        <CutOffs item={item} />
      </div>
      </div>
    </section>
  );
}
