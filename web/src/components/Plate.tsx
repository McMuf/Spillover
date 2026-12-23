import type { ReactNode } from "react";
import { ART, type Art, type ArtName } from "../lib/art";

/** One of the site's old prints. The caption names it; the picture itself is decoration. */
export function Plate({ name, className = "", caption = false }: { name: ArtName; className?: string; caption?: boolean }) {
  const art: Art = ART[name];
  return (
    <figure>
      <img src={art.src} alt="" width={960} height={720} decoding="async" className={`w-full rounded-2xl bg-surface object-cover ${className}`} />
      {caption && <figcaption className="mt-2.5 text-xs text-muted">{art.caption}</figcaption>}
    </figure>
  );
}

/** The top of a page: its name and what it is for, with a print beside it. */
export function PageHead({ title, art, children }: { title: string; art: ArtName; children?: ReactNode }) {
  return (
    <header className="mb-10 grid items-end gap-x-14 gap-y-7 md:mb-14 md:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
      <div className="order-last md:order-none">
        <h1 className="display text-[42px] leading-[1.04] md:text-[64px]">{title}</h1>
        {children}
      </div>
      <Plate name={art} caption className="aspect-[2/1] md:aspect-[16/10]" />
    </header>
  );
}
