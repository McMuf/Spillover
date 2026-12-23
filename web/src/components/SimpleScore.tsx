import type { SiteClaim } from "../generated/site";
import { STATUS_LABEL } from "../lib/format";
import { cutOffText, luckText, SCORE_LABEL, whyBoth } from "../lib/score";
import { StatusBadge } from "./StatusBadge";

/** How a finished claim ended: the simple score if it has one, then the strict verdict, kept apart. */
export function Ending({ item }: { item: SiteClaim }) {
  const s = item.score;
  if (!s?.result) return <StatusBadge status={item.status} />;
  return (
    <div data-testid="ending">
      <p className="text-xl font-semibold tracking-tight">
        {SCORE_LABEL[s.result]}: {s.hits} of {s.needed}
      </p>
      <p className="mt-1 text-[13px] leading-snug text-muted">{luckText(s)}</p>
      <p className="mt-2 text-[13px] leading-snug text-muted">
        Strict test: <span className="font-medium text-fg">{STATUS_LABEL[item.status]}</span>. {whyBoth(s, item.status)}
      </p>
    </div>
  );
}

/** What a running claim needs for each score, fixed since it was registered. */
export function CutOffs({ item }: { item: SiteClaim }) {
  const s = item.score;
  if (!s || s.result) return null;
  return (
    <p className="mt-3 text-[13px] leading-snug text-muted" data-testid="cut-offs">
      {cutOffText(s)} {luckText(s)}
    </p>
  );
}
