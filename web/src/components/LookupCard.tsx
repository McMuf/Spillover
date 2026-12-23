import { Link } from "react-router-dom";
import type { Lookup } from "../generated/site";
import { isBigger, isCounted, lookupPath, marketName, reportName, verdict } from "../lib/lookup";
import { Logo } from "./Logo";
import { drawn, MiniBars } from "./MiniBars";
import { VerdictPill } from "./ui";

export const lookupBars = (l: Lookup) => l.events.filter(isCounted).map((e) => ({ level: e.size_rank!, over: isBigger(e) }));

/** One market after one kind of report: the count, what ordinary days would give, and every recent time. */
export function LookupCard({ lookup: l, checked }: { lookup: Lookup; checked: number }) {
  const v = verdict(l, checked);
  return (
    <article className="lift tap relative flex h-full flex-col p-5">
      <div className="flex items-center gap-3">
        <Logo symbol={l.symbol} size={36} />
        <h3 className="min-w-0 flex-1 text-[15px] font-semibold leading-tight">
          <Link to={`/${lookupPath(l)}`} className="after:absolute after:inset-0 after:content-['']">
            {marketName(l.market).tab}
            <span className="block text-[13px] font-normal text-muted">after {reportName(l.report).many}</span>
          </Link>
        </h3>
      </div>
      <p className="mt-5 text-[28px] font-normal leading-none tracking-[-0.04em]">
        {l.n_bigger}{" "}
        <span className="text-lg tracking-tight text-muted">of {l.n_counted}</span>
      </p>
      <p className="mt-1.5 text-[13px] leading-snug text-muted">bigger than on a normal day. About {Math.round(l.n_counted / 2)} is typical.</p>
      <div className="mb-5 mt-5">
        <MiniBars bars={lookupBars(l)} />
        <p className="mt-2 text-xs text-muted">{drawn(l.n_counted)}</p>
      </div>
      <div className="mt-auto">
        <VerdictPill clear={v.clear}>{v.label}</VerdictPill>
      </div>
    </article>
  );
}
