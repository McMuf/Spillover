import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { SiteClaim } from "../generated/site";
import { useAccount } from "../lib/account";
import { shortDate } from "../lib/card";
import { canPick, isSide, newYorkDay, other, scoreOf, scoreText, type Side } from "../lib/picks";
import { layerName } from "../lib/moments";
import { SignIn } from "./SignIn";

const BUTTON = "btn px-5 py-2.5 text-sm font-medium disabled:opacity-60";
const MAIN = `${BUTTON} bg-pop text-on-pop hover:brightness-110`;
const QUIET = `${BUTTON} bg-surface-alt hover:bg-line`;

/** Take a side of a claim, switch, or stop. The main thing to do on a claim's page. */
export function PickSide({ item }: { item: SiteClaim }) {
  const { phase, picks, sides, pick, stop } = useAccount();
  const [params] = useSearchParams();
  const [asked, setAsked] = useState<Side | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const signInRef = useRef<HTMLDivElement>(null);
  const id = item.claim.id;
  const mine = picks.find((p) => p.claim_id === id && !p.ended_at) ?? null;
  const open = canPick(item);
  const count = sides[id];
  // Someone who came from a friend's card is offered the side their friend did not take.
  const from = params.get("from");
  const friend = isSide(from) ? from : null;
  const next = layerName(item);

  useEffect(() => {
    if (asked && phase === "out") signInRef.current?.querySelector("button")?.focus();
  }, [asked, phase]);

  const act = async (work: () => Promise<void>, done: string) => {
    setBusy(true);
    setSaid("");
    try {
      await work();
      setSaid(done);
    } catch {
      setSaid("That did not save. Picking may be unavailable right now; the rest of the site still works.");
    } finally {
      setBusy(false);
    }
  };
  const take = (side: Side) => (phase === "in" ? void act(() => pick(id, side), "Locked in.") : setAsked(side));

  return (
    <section aria-labelledby="side-h" data-testid="pick" className="lift mt-7 max-w-2xl p-5">
      {mine ? (
        <>
          <h2 id="side-h" className="display text-[24px] leading-tight">
            You said {mine.side}
          </h2>
          <p className="mt-2 text-[15px] leading-relaxed text-muted">
            Since {shortDate(newYorkDay(mine.picked_at))}. {scoreText(scoreOf(item, mine))}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {open && (
              <button type="button" disabled={busy} onClick={() => void act(() => pick(id, other(mine.side)), "Switched.")} className={QUIET}>
                Switch to {other(mine.side)}
              </button>
            )}
            <button type="button" disabled={busy} onClick={() => void act(() => stop(id), "Stopped.")} className={`${BUTTON} text-muted hover:text-fg`}>
              Stop
            </button>
            <Link to="/you" className="ml-auto text-[13px] text-muted underline hover:text-fg">
              All your picks
            </Link>
          </div>
          {open && <p className="mt-3 text-[13px] text-muted">If you switch, this pick keeps its results and the new one starts at zero.</p>}
        </>
      ) : !open ? null : phase === "down" ? (
        <>
          <h2 id="side-h" className="font-semibold">
            Picking is unavailable right now
          </h2>
          <p className="mt-1 text-[15px] text-muted">Your picks are safe. Everything else on this page still works.</p>
        </>
      ) : (
        <>
          <h2 id="side-h" className="display text-[24px] leading-tight">
            {friend ? `They said ${friend}. What do you say?` : "Which side are you on?"}
          </h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {friend ? (
              <>
                <button type="button" disabled={busy || phase === "loading"} aria-pressed={asked === other(friend)} onClick={() => take(other(friend))} className={asked === friend ? QUIET : MAIN}>
                  Take the other side
                </button>
                <button type="button" disabled={busy || phase === "loading"} aria-pressed={asked === friend} onClick={() => take(friend)} className={asked === friend ? MAIN : QUIET}>
                  Agree
                </button>
              </>
            ) : (
              (["yes", "no"] as const).map((s) => (
                <button key={s} type="button" disabled={busy || phase === "loading"} aria-pressed={asked === s} onClick={() => take(s)} className={`${asked && asked !== s ? QUIET : MAIN} min-w-24`}>
                  {s === "yes" ? "Yes" : "No"}
                </button>
              ))
            )}
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            {count && `${count.yes} said yes, ${count.no} said no. `}
            Counts from the next {next} after today. No money, no prizes, for curiosity only.
          </p>
          {asked && phase === "out" && (
            <div ref={signInRef} className="mt-5 border-t border-line pt-5">
              <p className="mb-3 text-[15px] font-medium">Sign in to lock in {asked === "yes" ? "yes" : "no"}</p>
              <SignIn wanted={{ claim: id, side: asked }} />
            </div>
          )}
        </>
      )}
      <p role="status" className="text-[13px] text-muted empty:hidden [&:not(:empty)]:mt-3">
        {said}
      </p>
    </section>
  );
}
