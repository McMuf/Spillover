import { useState } from "react";
import type { SiteClaim, SiteData } from "../generated/site";
import { countedRows } from "../lib/card";
import { cardImage, cardsOf, type CardKind } from "../lib/cards";
import { hasEventDays, isEventDay, momentOf, questionOf, scoreLine, storyPath } from "../lib/moments";
import { cardPath } from "../lib/pages";
import type { Side } from "../lib/picks";
import { pastAnswer } from "../lib/plain";
import { asset, pageUrl } from "../lib/site";
import { Sheet } from "./Sheet";
import { Segmented } from "./ui";

const BUTTON = "btn inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium";
const MAIN = `${BUTTON} bg-pop text-on-pop hover:brightness-110`;
const QUIET = `${BUTTON} bg-surface-alt hover:bg-line`;
type Look = CardKind | "story";
const NAME: Record<Look, string> = { score: "Score", past: "Past record", story: "Story" };

/** Hand the picture to the phone's own share sheet. False when it cannot, so the caller saves it instead. */
async function viaShareSheet(file: File): Promise<boolean> {
  if (!window.matchMedia("(pointer: coarse)").matches || !navigator.canShare?.({ files: [file] })) return false;
  try {
    await navigator.share({ files: [file] });
    return true;
  } catch (e) {
    // Closing the sheet is a choice, not a failure.
    return e instanceof DOMException && e.name === "AbortError";
  }
}

function Panel({ item, previews, side }: { item: SiteClaim; previews: SiteData["previews"]; side: Side | null }) {
  const id = item.claim.id;
  const today = hasEventDays(item) && isEventDay(item);
  const no = side === "no";
  const moment = momentOf(item, today, no);
  const cards = cardsOf(item, previews);
  const looks: Look[] = moment ? [...cards, "story"] : cards;
  const [look, setLook] = useState<Look>(cards[0]!);
  const [said, setSaid] = useState("");
  const [missing, setMissing] = useState(false);
  const story = look === "story";
  const past = look === "past" ? pastAnswer(item, previews) : null;

  // The number of results so far is in the address, so apps that keep a copy of a link's card fetch the new one.
  const query = new URLSearchParams({ ...(side && { from: side }), r: String(countedRows(item).length) }).toString();
  const url = pageUrl(`${story || look === cards[0] ? `claims/${id}` : cardPath(id, look)}/?${query}`);
  const words = past
    ? `${questionOf(item)} ${past.label}, across ${item.backtest!.n_effective} past events.`
    : moment
      ? `${moment.headline} ${moment.line}`
      : `${questionOf(item)} ${scoreLine(item)}.`;
  const post = `https://x.com/intent/post?${new URLSearchParams({ text: words, url }).toString()}`;
  const picture = asset(story ? storyPath(id, today, no) : cardImage(id, look));

  const save = async () => {
    setSaid("");
    try {
      const res = await fetch(picture);
      const type = res.headers.get("content-type") ?? "";
      if (!res.ok || !type.startsWith("image/")) throw new Error("no picture");
      const blob = await res.blob();
      const file = new File([blob], `spillover-${id}${story ? "" : `-${look}`}.${story ? "png" : "jpg"}`, { type });
      if (await viaShareSheet(file)) return;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
      setSaid("Image saved.");
    } catch {
      setSaid("The image could not be loaded. Try again in a moment.");
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setSaid("Link copied.");
    } catch {
      window.prompt("Copy this link:", url);
    }
  };

  return (
    <>
      <div className="mt-5 flex justify-center">
        {missing ? (
          <p className="py-16 text-sm text-muted">The picture could not be loaded.</p>
        ) : (
          <img
            key={picture}
            src={picture}
            alt={`The card: ${words}`}
            width={story ? 1080 : 1200}
            height={story ? 1920 : 630}
            onError={() => setMissing(true)}
            className={`h-auto rounded-2xl ${story ? "max-h-[52dvh] w-auto" : "w-full"}`}
          />
        )}
      </div>
      {looks.length > 1 && (
        <div className="mt-5 flex justify-center [--c-surface:var(--c-bg)]">
          <Segmented
            label="Which card"
            value={look}
            options={looks.map((l) => ({ value: l, label: NAME[l] }))}
            onChange={(l) => {
              setLook(l);
              setSaid("");
              setMissing(false);
            }}
          />
        </div>
      )}
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        {!story && (
          <a href={post} target="_blank" rel="noopener noreferrer" className={MAIN}>
            Post to X
          </a>
        )}
        <button type="button" onClick={() => void save()} className={story ? MAIN : QUIET}>
          Save image
        </button>
        <button type="button" onClick={() => void copy()} className={QUIET}>
          Copy link
        </button>
      </div>
      <p role="status" className="mt-4 min-h-5 text-center text-[13px] text-muted">
        {said || (story ? "Save it, then add it to your story." : "The card shows up under your link once it is posted.")}
      </p>
    </>
  );
}

/**
 * "Share" opens the claim's cards: pick one, then post it, save the picture or copy the link. X takes no
 * pictures from a website, so a post carries a link whose own card is the one picked. Someone who took a
 * side shares it, and the link lets whoever follows it take the other one. `quiet`: another button on the
 * page matters more.
 */
export function Share({ item, previews, side = null, quiet = false }: { item: SiteClaim; previews: SiteData["previews"]; side?: Side | null; quiet?: boolean }) {
  return (
    <Sheet trigger="Share" className={quiet ? QUIET : MAIN} title="Share this claim">
      <Panel item={item} previews={previews} side={side} />
    </Sheet>
  );
}
