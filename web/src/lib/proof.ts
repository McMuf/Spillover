import type { SiteClaim } from "../generated/site";
import { shortDate } from "./card";

/** Where the files behind "Locked" live: in the public repository, next to everything else. */

export function claimHistoryUrl(item: SiteClaim, repo: string): string {
  return `https://github.com/${repo}/commits/main/claims/${encodeURIComponent(item.claim.id)}.yaml`;
}

export interface ProofFile {
  eventId: string;
  date: string;
  /** The saved prediction, and its proof of date once there is one. */
  file: string;
  proof: string | null;
}

/** Every saved prediction with its proof, newest event first. */
export function proofFiles(item: SiteClaim, repo: string): ProofFile[] {
  return [...item.forward_log]
    .sort((a, b) => b.event_date.localeCompare(a.event_date))
    .map((r) => {
      const file = `https://github.com/${repo}/blob/main/predictions/${encodeURIComponent(item.claim.id)}/${encodeURIComponent(r.event_id)}.json`;
      return { eventId: r.event_id, date: shortDate(r.event_date), file, proof: r.proof === "present" ? `${file}.ots` : null };
    });
}
