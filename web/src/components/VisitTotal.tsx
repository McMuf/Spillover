import { useEffect, useState } from "react";
import { COUNTER, visitTotal } from "../lib/count";

/** "Site visits: 1,234". Nothing at all when the total cannot be had. */
export function VisitTotal({ code = COUNTER }: { code?: string }) {
  const [total, setTotal] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void visitTotal(code).then((t) => live && setTotal(t));
    return () => {
      live = false;
    };
  }, [code]);
  if (!total) return null;
  return (
    <p className="text-base text-on-backdrop">
      <strong>
        Site visits: <span className="tabular-nums">{total}</span>
      </strong>
      <span className="text-xs text-on-backdrop/75"> since December 23, 2026</span>
    </p>
  );
}
