import { siDiscord, siImessage, siInstagram, siX } from "simple-icons";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { SiteClaim, SiteData } from "../generated/site";
import { countedRows } from "../lib/card";
import { cardImage, cardsOf, tallImage, type CardKind, type Shape } from "../lib/cards";
import { hasEventDays, isEventDay, momentOf, questionOf, scoreLine } from "../lib/moments";
import { cardPath } from "../lib/pages";
import type { Side } from "../lib/picks";
import { pastAnswer } from "../lib/plain";
import { asset, pageUrl } from "../lib/site";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";
import { Segmented } from "./ui";

const BUTTON = "btn inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium";
const MAIN = `${BUTTON} bg-pop text-on-pop hover:brightness-110`;
const QUIET = `${BUTTON} bg-surface-alt hover:bg-line`;
const KINDS: { value: CardKind; label: string }[] = [
  { value: "score", label: "Score" },
  { value: "past", label: "Past record" },
];
const SHAPES: { value: Shape; label: string }[] = [
  { value: "story", label: "Story" },
  { value: "post", label: "Post" },
];

/** A phone that can hand a picture to its other apps. */
const onPhone = () => window.matchMedia("(pointer: coarse)").matches && typeof navigator.canShare === "function";
/** Text-message links do nothing on most Windows and Linux computers. */
const canText = () => /Mac|iPhone|iPad|Android/.test(navigator.userAgent);

async function loadPicture(address: string, name: string): Promise<File> {
  const res = await fetch(address);
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || !type.startsWith("image/")) throw new Error("no picture");
  return new File([await res.blob()], name, { type });
}

/** Open the phone's own share menu. False when there is none, or it refused. */
async function shareMenu(what: ShareData): Promise<boolean> {
  if (what.files && !(onPhone() && navigator.canShare(what))) return false;
  try {
    await navigator.share(what);
    return true;
  } catch (e) {
    // Closing the menu is a choice, not a failure.
    return e instanceof DOMException && e.name === "AbortError";
  }
}

function download(file: File) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

const Brand = ({ path }: { path: string }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
    <path d={path} />
  </svg>
);

/** One place to share to: a round button with its name under it. */
function Place({ name, icon, href, onClick }: { name: string; icon: ReactNode; href?: string; onClick?: () => void }) {
  const inside = (
    <>
      <span className="grid h-14 w-14 place-items-center rounded-full bg-surface-alt text-fg group-hover:bg-line">{icon}</span>
      {name}
    </>
  );
  const look = "square group flex w-full flex-col items-center gap-2 rounded-xl text-[13px] text-muted hover:text-fg";
  return (
    <li>
      {href ? (
        <a href={href} {...(href.startsWith("https:") && { target: "_blank", rel: "noopener noreferrer" })} className={look}>
          {inside}
        </a>
      ) : (
        <button type="button" onClick={onClick} className={look}>
          {inside}
        </button>
      )}
    </li>
  );
}

/** The card itself. It is the very file that gets posted, so what you see is what others will. */
function Picture({ src, alt, shape }: { src: string; alt: string; shape?: Shape }) {
  const [missing, setMissing] = useState(false);
  if (missing) return <p className="py-16 text-center text-sm text-muted">The picture could not be loaded.</p>;
  const [width, height] = shape === "story" ? [1080, 1920] : shape === "post" ? [1080, 1350] : [1200, 630];
  return <img src={src} alt={alt} width={width} height={height} onError={() => setMissing(true)} className={`mx-auto h-auto rounded-2xl ${shape ? "max-h-[50dvh] w-auto" : "w-full"}`} />;
}

const NOT_LOADED = "The image could not be loaded. Try again in a moment.";
interface Said {
  text: string;
  open?: { name: string; url: string };
}

function Panel({ item, previews, side }: { item: SiteClaim; previews: SiteData["previews"]; side: Side | null }) {
  const id = item.claim.id;
  const cards = cardsOf(item, previews);
  const [kind, setKind] = useState<CardKind>(cards[0]!);
  const [instagram, setInstagram] = useState(false);
  const [shape, setShape] = useState<Shape>("story");
  const [said, setSaid] = useState<Said | null>(null);
  const ready = useRef<Promise<File> | null>(null);

  const day = hasEventDays(item) && isEventDay(item);
  const no = side === "no";
  const moment = momentOf(item, day, no);
  const past = kind === "past" ? pastAnswer(item, previews) : null;
  const text = past
    ? `${questionOf(item)} ${past.label}, across ${item.backtest!.n_effective} past events.`
    : moment
      ? `${moment.headline} ${moment.line}`
      : `${questionOf(item)} ${scoreLine(item)}.`;
  // The number of results so far is in the address, so apps that keep a copy of a link's card fetch the new one.
  const query = new URLSearchParams({ ...(side && { from: side }), r: String(countedRows(item).length) }).toString();
  const url = pageUrl(`${kind === cards[0] ? `claims/${id}` : cardPath(id, kind)}/?${query}`);
  const picture = asset(instagram ? tallImage(id, { kind, shape, day: day && moment !== null, no: no && moment !== null }) : cardImage(id, kind));
  const name = `spillover-${id}-${kind}${instagram ? `-${shape}` : ""}.jpg`;
  const phone = onPhone();

  // Phones open their share menu only right after a tap, so Instagram's picture is fetched beforehand.
  useEffect(() => {
    ready.current = instagram ? loadPicture(picture, name) : null;
    ready.current?.catch(() => {});
  }, [instagram, picture, name]);

  const copy = async (done: Said) => {
    try {
      await navigator.clipboard.writeText(url);
      setSaid(done);
    } catch {
      window.prompt("Copy this link:", url);
    }
  };
  const save = async (done: Said) => {
    setSaid(null);
    try {
      const file = await (ready.current ?? loadPicture(picture, name));
      if (await shareMenu({ files: [file] })) return;
      download(file);
      setSaid(done);
    } catch {
      ready.current = null; // the next try fetches it again
      setSaid({ text: NOT_LOADED });
    }
  };
  const status = (hint: string) => (
    <p role="status" className="mt-5 min-h-5 text-center text-[13px] leading-relaxed text-muted">
      {said ? said.text : hint}
      {said?.open && (
        <>
          {" "}
          <a href={said.open.url} target="_blank" rel="noopener noreferrer" className="font-medium text-fg underline underline-offset-2">
            Open {said.open.name}
          </a>
        </>
      )}
    </p>
  );
  const choose = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setSaid(null);
  };

  if (instagram)
    return (
      <>
        <div className="mt-5">
          <Picture key={picture} src={picture} alt={`The picture for Instagram: ${text}`} shape={shape} />
        </div>
        <div className="mt-5 flex justify-center [--c-surface:var(--c-bg)]">
          <Segmented label="Story or post" value={shape} options={SHAPES} onChange={choose(setShape)} />
        </div>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => void save({ text: "Image saved.", open: { name: "Instagram", url: "https://www.instagram.com/" } })} className={MAIN}>
            {phone ? "Share image" : "Save image"}
          </button>
          <button type="button" onClick={() => void copy({ text: shape === "story" ? "Link copied. Paste it into a link sticker on your story." : "Link copied." })} className={QUIET}>
            Copy link
          </button>
          <button type="button" autoFocus onClick={() => choose(setInstagram)(false)} className={QUIET}>
            Back
          </button>
        </div>
        {status(phone ? "Pick Instagram in the menu that opens." : shape === "story" ? "Stories are added in the phone app, so open this page there or send yourself the image." : "Save it, then upload it on Instagram.")}
      </>
    );

  return (
    <>
      <div className="mt-5">
        <Picture key={picture} src={picture} alt={`The card: ${text}`} />
      </div>
      {cards.length > 1 && (
        <div className="mt-5 flex justify-center [--c-surface:var(--c-bg)]">
          <Segmented label="Which card" value={kind} options={KINDS} onChange={choose(setKind)} />
        </div>
      )}
      <ul aria-label="Share to" className="mt-6 grid grid-cols-4 gap-y-5 sm:flex sm:justify-between [&>li]:sm:w-[72px]">
        <Place name="X" icon={<Brand path={siX.path} />} href={`https://x.com/intent/post?${new URLSearchParams({ text, url }).toString()}`} />
        <Place name="Discord" icon={<Brand path={siDiscord.path} />} onClick={() => void copy({ text: "Link copied. Paste it in a chat and the card shows up.", open: { name: "Discord", url: "https://discord.com/app" } })} />
        <Place name="Instagram" icon={<Brand path={siInstagram.path} />} onClick={() => choose(setInstagram)(true)} />
        {canText() && <Place name="Messages" icon={<Brand path={siImessage.path} />} href={`sms:?&body=${encodeURIComponent(url)}`} />}
        <Place name="Copy link" icon={<Icon name="link" />} onClick={() => void copy({ text: "Link copied." })} />
        <Place name="Save image" icon={<Icon name="download" />} onClick={() => void save({ text: "Image saved." })} />
        {typeof navigator.share === "function" && <Place name="More" icon={<Icon name="more" />} onClick={() => void shareMenu({ title: questionOf(item), url })} />}
      </ul>
      {status("The card shows up under your link once it is sent.")}
    </>
  );
}

/**
 * "Share" opens the claim's cards: pick one, then where it goes. X, Discord and Messages take a link and
 * draw its card, so each card has a link of its own. Instagram takes a picture and no link. Nothing is sent
 * from here: every button opens the other app or fills the clipboard. Someone who took a side shares it,
 * and the link lets whoever follows it take the other one. `quiet`: another button on the page matters more.
 */
export function Share({ item, previews, side = null, quiet = false }: { item: SiteClaim; previews: SiteData["previews"]; side?: Side | null; quiet?: boolean }) {
  return (
    <Sheet trigger="Share" className={quiet ? QUIET : MAIN} title="Share this claim">
      <Panel item={item} previews={previews} side={side} />
    </Sheet>
  );
}
