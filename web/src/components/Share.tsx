import { useState } from "react";
import type { SiteClaim } from "../generated/site";
import { hasEventDays, isEventDay, momentOf, questionOf, scoreLine, storyPath } from "../lib/moments";
import type { Side } from "../lib/picks";
import { asset, pageUrl } from "../lib/site";
import { Icon } from "./Icon";

const BUTTON = "btn inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium";
const QUIET = `${BUTTON} bg-surface-alt hover:bg-line`;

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

/**
 * Save a picture for a story, post to X, copy the link. The picture is a snapshot; the link stays live.
 * Someone who took a side shares it, and the link lets whoever follows it take the other one. `quiet`:
 * another button on the page matters more.
 */
export function Share({ item, side = null, quiet = false }: { item: SiteClaim; side?: Side | null; quiet?: boolean }) {
  const [said, setSaid] = useState("");
  const id = item.claim.id;
  const today = hasEventDays(item) && isEventDay(item);
  const no = side === "no";
  const moment = momentOf(item, today, no);
  const url = pageUrl(`claims/${id}/${side ? `?from=${side}` : ""}`);
  const post = `https://x.com/intent/post?${new URLSearchParams({ text: moment ? `${moment.headline} ${moment.line}` : `${questionOf(item)} ${scoreLine(item)}.`, url }).toString()}`;

  const save = async () => {
    setSaid("");
    try {
      const res = await fetch(asset(storyPath(id, today, no)));
      if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) throw new Error("no picture");
      const blob = await res.blob();
      const file = new File([blob], `spillover-${id}.png`, { type: "image/png" });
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
      {moment && (
        <button type="button" onClick={() => void save()} className={quiet ? QUIET : `${BUTTON} bg-pop text-on-pop hover:brightness-110`}>
          Save story image
        </button>
      )}
      <a href={post} target="_blank" rel="noopener noreferrer" className={QUIET}>
        Post to X
      </a>
      <button type="button" onClick={() => void copy()} className={QUIET}>
        <Icon name="copy" size={14} />
        Copy link
      </button>
      <span role="status" className="order-last text-[13px] text-muted">
        {said}
      </span>
    </>
  );
}
