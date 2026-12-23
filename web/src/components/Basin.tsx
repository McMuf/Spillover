import { useId } from "react";
import { basinShapes, basinText, HEX, VIEW } from "../lib/basin";
import { layersOf, type Slot } from "../lib/card";

/**
 * A claim's results as a filling basin. `small` drops the dotted lines and widens the stripes so they
 * survive at icon size; it always sits next to the same count in words, so screen readers skip it. `lit` dims every layer but one.
 */
export function Basin({ slots, small, lit = null, className = "" }: { slots: Slot[]; small?: boolean; lit?: number | null; className?: string }) {
  const id = useId();
  const { layers } = layersOf(slots);
  const { filled, dotted } = basinShapes(layers);
  const stripe = small ? 90 : 26;
  return (
    <svg viewBox={VIEW} {...(small ? { "aria-hidden": true } : { role: "img", "aria-label": basinText(slots) })} data-testid="basin" className={`text-accent ${className}`}>
      <defs>
        <clipPath id={`${id}c`}>
          <path d={HEX} />
        </clipPath>
        <pattern id={`${id}s`} width={stripe} height={stripe} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width={stripe * (small ? 0.4 : 0.27)} height={stripe} fill="currentColor" />
        </pattern>
      </defs>
      <g clipPath={`url(#${id}c)`}>
        {filled.map((l) => (
          <path
            key={l.index}
            d={l.d}
            data-layer={l.striped ? "miss" : "hit"}
            fill={l.striped ? `url(#${id}s)` : "currentColor"}
            className="transition-opacity duration-200 motion-reduce:transition-none"
            opacity={lit === null || lit === l.index ? 1 : 0.25}
          />
        ))}
        {!small && <path d={dotted} fill="none" stroke="currentColor" strokeOpacity={0.4} strokeWidth={4} strokeDasharray="4 18" strokeLinecap="round" />}
      </g>
      <path d={HEX} fill="none" stroke="currentColor" strokeWidth={small ? 36 : 26} strokeLinejoin="round" />
    </svg>
  );
}
