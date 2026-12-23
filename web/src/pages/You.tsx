import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Ready } from "../components/Ready";
import { SignIn } from "../components/SignIn";
import type { SiteData } from "../generated/site";
import { takeWanted, useAccount } from "../lib/account";
import { shortDate } from "../lib/card";
import { questionOf } from "../lib/moments";
import { commonText, newYorkDay, scoreOf, scoreText, totalOf, type Pick } from "../lib/picks";

const H2 = "display text-[28px] leading-tight";
const QUIET = "btn bg-surface-alt px-4 py-2 text-sm font-medium hover:bg-line disabled:opacity-60";

function Row({ pick, site }: { pick: Pick; site: SiteData }) {
  const item = site.claims.find((c) => c.claim.id === pick.claim_id);
  if (!item) return null;
  const from = shortDate(newYorkDay(pick.picked_at));
  const to = pick.ended_at && shortDate(newYorkDay(pick.ended_at));
  const when = !to ? `since ${from}` : to === from ? `on ${from}` : `${from} to ${to}`;
  return (
    <li className="border-t border-line py-4 first:border-t-0 !rounded-none">
      <Link to={`/claims/${pick.claim_id}`} className="font-medium hover:underline">
        {questionOf(item)}
      </Link>
      <p className="mt-1 text-[15px] leading-relaxed text-muted">
        You said <span className="font-medium text-fg">{pick.side}</span>, {when}. {scoreText(scoreOf(item, pick))}
      </p>
    </li>
  );
}

function List({ title, picks, site }: { title: string; picks: Pick[]; site: SiteData }) {
  if (picks.length === 0) return null;
  return (
    <section className="mt-10">
      <h2 className={H2}>{title}</h2>
      <ul className="lift mt-4 px-5">
        {picks.map((p) => (
          <Row key={p.id} pick={p} site={site} />
        ))}
      </ul>
    </section>
  );
}

/** Take a copy, sign out, or delete everything. */
function Yours() {
  const { everything, erase, signOut } = useAccount();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const act = (work: () => Promise<void>) => async () => {
    setBusy(true);
    setFailed(false);
    await work().catch(() => setFailed(true));
    setBusy(false);
  };
  const download = act(async () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(await everything(), null, 2)], { type: "application/json" }));
    link.download = "spillover-my-data.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  });
  return (
    <section className="mt-12 border-t border-line pt-8 !rounded-none">
      <h2 className={H2}>Your data</h2>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void download()} className={QUIET}>
          Download it all
        </button>
        <button type="button" disabled={busy} onClick={() => void act(signOut)()} className={QUIET}>
          Sign out
        </button>
        {!sure && (
          <button type="button" disabled={busy} onClick={() => setSure(true)} className={QUIET}>
            Delete my account
          </button>
        )}
      </div>
      {sure && (
        <div role="group" aria-label="Delete my account" className="lift mt-4 p-5">
          <p className="text-[15px] leading-relaxed">This deletes your sign-in and every pick, now, for good.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void act(erase)()} className="btn bg-pop px-4 py-2 text-sm font-medium text-on-pop hover:brightness-110 disabled:opacity-60">
              Delete everything
            </button>
            <button type="button" disabled={busy} onClick={() => setSure(false)} className={QUIET}>
              Keep it
            </button>
          </div>
        </div>
      )}
      <p role="status" className="mt-3 text-[13px] text-muted">
        {failed && "That did not work. Nothing was changed. Try again in a moment."}
      </p>
    </section>
  );
}

function Signed({ site }: { site: SiteData }) {
  const { picks } = useAccount();
  const total = totalOf(picks, site);
  const newest = [...picks].reverse();
  return (
    <>
      {picks.length === 0 ? (
        <p className="mt-3 text-muted">
          You have not taken a side yet.{" "}
          <Link to="/browse" className="underline hover:text-fg">
            Find a claim
          </Link>
          .
        </p>
      ) : (
        <div className="mt-4 max-w-xl text-[15px] leading-relaxed text-muted" data-testid="total">
          <p>{total.n === 0 ? "No results since your picks yet." : `In all: ${scoreText(total)}`}</p>
          {total.n > 0 && <p className="mt-1">{commonText(total)}</p>}
        </div>
      )}
      <List title="Open" picks={newest.filter((p) => !p.ended_at)} site={site} />
      <List title="Ended" picks={newest.filter((p) => p.ended_at)} site={site} />
      <Yours />
    </>
  );
}

/** The last step of signing in: this is where Google and GitHub send people back to. */
function useReturn(): "none" | "working" | "cancelled" | "failed" {
  const { finish, phase } = useAccount();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const started = useRef(false);
  const code = params.get("code");
  const refused = params.get("error") !== null;
  const [state, setState] = useState<"none" | "working" | "cancelled" | "failed">(code && phase !== "off" ? "working" : "none");
  useEffect(() => {
    if (started.current || phase === "off" || (!code && !refused)) return;
    started.current = true; // a sign-in code works once
    setParams({}, { replace: true });
    if (refused || !code) {
      takeWanted();
      setState("cancelled");
      return;
    }
    finish(code).then(
      (wanted) => {
        setState("none");
        if (wanted) void navigate(`/claims/${wanted.claim}`, { replace: true });
      },
      () => {
        takeWanted();
        setState("failed");
      },
    );
  }, [code, refused, phase, finish, navigate, setParams]);
  return state;
}

/** A person's own picks. Only they can see this page's contents. */
export default function YouPage() {
  const { phase } = useAccount();
  const back = useReturn();
  return (
    <>
      <h1 className="display text-[42px] leading-[1.04] md:text-[60px]">Your picks</h1>
      <p role="status" className="mt-2 text-[15px] text-muted empty:hidden">
        {back === "cancelled" ? "Sign-in was cancelled. Nothing was saved." : back === "failed" ? "Sign-in did not finish. Try once more." : ""}
      </p>
      {phase === "off" ? (
        <p className="mt-3 text-muted">Taking sides is not open yet.</p>
      ) : back === "working" || phase === "loading" ? (
        <p className="mt-3 text-muted">One moment…</p>
      ) : phase === "down" ? (
        <p className="mt-3 text-muted">Your picks cannot be reached right now. They are safe; try again in a while.</p>
      ) : phase === "out" ? (
        <div className="mt-6">
          <SignIn />
        </div>
      ) : (
        <Ready>{(site) => <Signed site={site} />}</Ready>
      )}
    </>
  );
}
