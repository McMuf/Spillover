/**
 * A small chart of past events, oldest first. The dashed line is a normal day. Bars stand on the floor when
 * they show size, or grow from the line when they show up and down. Decorative: the words beside it carry
 * the meaning. Clicks pass through, so a card that is one big link still works on top of its chart.
 */
export interface Bar {
  /** 0 to 1; 0.5 is a normal day. */
  level: number;
  over: boolean;
}

/** Older events drop off so each bar stays readable; say so beside the chart with `drawn`. */
const MOST = 46;

/** "46 past events", or "Latest 46 of 112 past events" when only those are drawn. */
export const drawn = (n: number) => (n > MOST ? `Latest ${MOST} of ${n} past events` : `${n} past events`);

export function MiniBars({ bars, height = 44, centered = false }: { bars: Bar[]; height?: number; centered?: boolean }) {
  const shown = bars.slice(-MOST);
  return (
    <div aria-hidden="true" className="pointer-events-none relative flex gap-[2px]" style={{ height }} data-testid="mini-bars">
      {shown.map((b, i) => {
        const from = centered ? Math.min(b.level, 0.5) : 0;
        const tall = centered ? Math.abs(b.level - 0.5) : b.level;
        return (
          <span key={i} className="relative min-w-0 max-w-[14px] flex-1">
            <span
              className={`absolute inset-x-0 rounded-[2px] ${b.over ? "bg-accent" : "bg-muted/35"}`}
              style={{ bottom: `${from * 100}%`, height: `${Math.max(centered ? 2 : 5, tall * 100)}%` }}
            />
          </span>
        );
      })}
      <span className="absolute inset-x-0 top-1/2 border-t border-dashed border-muted/60 !rounded-none" />
    </div>
  );
}
