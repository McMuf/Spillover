import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { Lookup } from "../generated/site";
import { eventSentence, isBigger, isCounted, longDate, marketName, reportName } from "../lib/lookup";

const HALF = 64; // pixels above and below the line
const MIN = 3; // so a tiny move still shows which way it went

/**
 * Every past report as one mark: up or down from the line, taller for a bigger move, newest on the
 * right. Direction is shown by the side of the line as well as by colour. Tapping a mark says what
 * happened in words underneath; with a keyboard, the arrow keys walk along the marks.
 */
export function ReportStrip({ lookup }: { lookup: Lookup }) {
  const { events } = lookup;
  const [at, setAt] = useState(events.length - 1);
  const box = useRef<HTMLDivElement>(null);
  const marks = useRef<(HTMLButtonElement | null)[]>([]);
  const [wider, setWider] = useState(false); // more marks than fit, so older ones are off to the left
  const top = useMemo(() => Math.max(0.001, ...events.map((e) => Math.abs(e.move))), [events]);

  // Start at the newest report, and go back there when the page changes to another market.
  useEffect(() => {
    setAt(events.length - 1);
    const el = box.current;
    if (!el) return;
    el.scrollLeft = el.scrollWidth;
    const measure = () => setWider(el.scrollWidth > el.clientWidth + 1);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [events]);

  const chosen = events[Math.min(at, events.length - 1)];
  if (!chosen) return null;

  const onKey = (e: KeyboardEvent) => {
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: events.length - 1 }[e.key];
    if (to === undefined || to < 0 || to >= events.length) return;
    e.preventDefault();
    setAt(to);
    marks.current[to]?.focus();
  };

  const shared = events.some((e) => !isCounted(e));
  return (
    <div data-testid="report-strip">
      <div ref={box} className="overflow-x-auto pb-2">
        <div
          role="group"
          aria-label={`Every past ${reportName(lookup.report).one}, oldest first. ${marketName(lookup.market).tab}: move over the day and the next.`}
          onKeyDown={onKey}
          className="relative flex min-w-full"
          style={{ height: HALF * 2 + 8 }}
        >
          <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-px bg-line" />
          {events.map((e, i) => {
            const up = e.move >= 0;
            const h = Math.max(MIN, (Math.abs(e.move) / top) * HALF);
            const color = up ? "bg-positive" : "bg-negative";
            const fill = !isCounted(e) ? "border border-muted" : isBigger(e) ? color : `${color} opacity-40`;
            return (
              <button
                key={e.event_id}
                ref={(el) => {
                  marks.current[i] = el;
                }}
                type="button"
                aria-pressed={i === at}
                aria-label={`${longDate(e.date)}: ${up ? "rose" : "fell"} ${Math.abs(e.move * 100).toFixed(1)}%`}
                tabIndex={i === at ? 0 : -1}
                onClick={() => setAt(i)}
                className={`square relative h-full min-w-[24px] flex-1 ${i === at ? "bg-surface-alt" : "hover:bg-surface"}`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute left-1/2 w-3 -translate-x-1/2 ${up ? "bottom-1/2 rounded-t-[3px]" : "top-1/2 rounded-b-[3px]"} ${fill}`}
                  style={{ height: h }}
                />
              </button>
            );
          })}
        </div>
      </div>
      <div aria-hidden="true" className="flex justify-between text-xs text-muted">
        <span>{wider ? `← Scroll back to ${longDate(events[0]!.date)}` : longDate(events[0]!.date)}</span>
        <span>{longDate(events[events.length - 1]!.date)}</span>
      </div>
      <p role="status" className="mt-4 min-h-[4.5rem] border-l-2 border-line pl-3 text-[15px] leading-relaxed sm:min-h-[3rem]">
        {eventSentence(lookup, chosen)}
      </p>
      <ul aria-label="How to read the marks" className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-muted">
        <li>Above the line: rose. Below: fell.</li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="flex gap-0.5">
            <span className="h-3 w-3 bg-positive" />
            <span className="h-3 w-3 bg-negative" />
          </span>
          Bright: moved more than on a normal day
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="flex gap-0.5">
            <span className="h-3 w-3 bg-positive opacity-40" />
            <span className="h-3 w-3 bg-negative opacity-40" />
          </span>
          Faded: did not
        </li>
        {shared && (
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-3 w-3 border border-muted" />
            Hollow: other scheduled news in the same days, not counted
          </li>
        )}
      </ul>
    </div>
  );
}
