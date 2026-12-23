import { useEffect, useState } from "react";
import { COUNTER, visitTotal } from "../lib/count";

/** "1,234 visits since December 23, 2026". Nothing at all when the total cannot be had. */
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
    <p className="text-sm text-on-backdrop">
      <strong className="font-mono tabular-nums">{total}</strong> {total === "1" ? "visit" : "visits"} since December 23, 2026
      <span className="text-xs text-on-backdrop/75"> · updated every few hours</span>
    </p>
  );
}
