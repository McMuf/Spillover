import type { CSSProperties, ReactNode } from "react";
import { ART, type Art, type ArtName } from "../lib/art";

interface Props {
  art: ArtName;
  title: ReactNode;
  children?: ReactNode;
  /** Over the title: a way back, or a date. */
  above?: ReactNode;
  /** "long" for a headline that is a whole question, "big" for the home page. */
  size?: "normal" | "long" | "big";
}
const TITLE = {
  normal: "text-[44px] leading-[1.02] md:text-[clamp(44px,5vw,68px)]",
  long: "text-[34px] leading-[1.05] md:text-[clamp(32px,3.4vw,46px)]",
  big: "text-[50px] leading-[0.96] md:text-[clamp(48px,5.8vw,84px)]",
};
const ROOM = {
  normal: "pb-9 pt-[61vw] md:min-h-[400px] md:py-12",
  long: "pb-9 pt-[61vw] md:min-h-[400px] md:py-12",
  big: "pb-10 pt-[60vw] md:min-h-[clamp(600px,46vw,900px)] md:pb-28 md:pt-12",
};

/**
 * The top of a page. The title is printed on the picture, not beside it: two sheets meet at a torn seam,
 * with the words on the quiet one. The sheet's colour then washes a little way into the black below. On a phone the sheet
 * is torn across instead, with the picture above.
 */
export function Banner({ art, title, children, above, size = "normal" }: Props) {
  const a: Art = ART[art];
  return (
    <header className="bleed relative -mt-8 mb-10 md:-mt-12 md:mb-14" style={{ "--sheet": a.sheet, "--glow": a.glow } as CSSProperties}>
      <div aria-hidden="true" className="wash pointer-events-none absolute inset-x-0 top-full -z-10 h-[340px]" />
      <div className="sheet relative overflow-hidden">
        <picture>
          <source media="(min-width: 768px)" srcSet={a.src} />
          <img src={a.tall} alt="" fetchPriority="high" decoding="async" className="absolute inset-x-0 top-0 w-full md:h-full md:object-cover" />
        </picture>
        <div className={`relative mx-auto flex max-w-[1200px] flex-col justify-center px-4 md:px-6 ${ROOM[size]}`}>
          <div className={size === "big" ? "md:w-[52%]" : "md:w-[46%]"}>
            {above && <div className="mb-4">{above}</div>}
            <h1 className={`display ${TITLE[size]}`}>{title}</h1>
            {children}
          </div>
        </div>
      </div>
    </header>
  );
}
