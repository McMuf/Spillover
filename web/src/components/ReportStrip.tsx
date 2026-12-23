import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { Lookup } from "../generated/site";
import { eventSentence, isBigger, isCounted, longDate, marketName, reportName } from "../lib/lookup";

const MIN = 3; // so a tiny move still shows which way it went

/**
 * Every past report as one mark: up or down from the line, taller for a bigger move, newest on the
 * right. Direction is the side of the line; blue means bigger than on a normal day, the one question the
 * page asks. Pointing at or tapping a mark says what happened in words above; with a keyboard, the arrow keys walk along the marks.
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
  const size = `${(top * 100).toFixed(1)}%`;
  return (
    <div data-testid="report-strip">
      <p role="status" className="min-h-[4.5rem] text-[15px] leading-relaxed text-muted sm:min-h-[3rem]">
        {eventSentence(lookup, chosen)}
      </p>
      <div className="relative mt-4">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 text-[11px] text-muted">
          <span className="absolute left-0 top-0">+{size}</span>
          <span className="absolute bottom-2 left-0">−{size}</span>
        </div>
        <div ref={box} className="no-scrollbar overflow-x-auto">
          <div
            role="group"
            aria-label={`Every past ${reportName(lookup.report).one}, oldest first. ${marketName(lookup.market).tab}: move over the day and the next.`}
            onKeyDown={onKey}
            className="relative flex h-[230px] min-w-full lg:h-[340px]"
          >
            <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-px bg-line" />
            {events.map((e, i) => {
              const up = e.move >= 0;
              const h = `max(${MIN}px, ${((Math.abs(e.move) / top) * 48).toFixed(1)}%)`;
              const fill = !isCounted(e) ? "border border-dashed border-muted" : isBigger(e) ? "bg-accent" : "bg-muted/40";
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
                  onMouseEnter={() => setAt(i)}
                  className={`square relative h-full min-w-[24px] flex-1 rounded-lg ${i === at ? "bg-fg/[0.07]" : ""}`}
                >
                  <span
                    aria-hidden="true"
                    className={`absolute left-1/2 w-2.5 -translate-x-1/2 ${up ? "bottom-1/2 rounded-b-none rounded-t-[4px]" : "top-1/2 rounded-b-[4px] rounded-t-none"} ${fill}`}
                    style={{ height: h }}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="mt-2 flex justify-between text-xs text-muted">
        <span>{wider ? `← Swipe back to ${longDate(events[0]!.date)}` : longDate(events[0]!.date)}</span>
        <span>{longDate(events[events.length - 1]!.date)}</span>
      </div>
      <ul aria-label="How to read the marks" className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-muted">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-accent" />
          Bigger than on a normal day
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-muted/40" />
          Not bigger
        </li>
        {shared && (
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full border border-dashed border-muted" />
            Not counted: other news the same days
          </li>
        )}
        <li>Up from the line rose, down fell</li>
      </ul>
    </div>
  );
}
