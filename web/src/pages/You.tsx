import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Avatar } from "../components/Avatar";
import { Logo } from "../components/Logo";
import { PageHead } from "../components/Plate";
import { Ready } from "../components/Ready";
import { SignIn } from "../components/SignIn";
import { Segmented } from "../components/ui";
import type { SiteClaim, SiteData } from "../generated/site";
import { takeWanted, useAccount } from "../lib/account";
import { nextDate, shortDate } from "../lib/card";
import { saidBy, type Said } from "../lib/community";
import { isCounted, setCounted } from "../lib/count";
import { useSiteState } from "../lib/data";
import { questionOf } from "../lib/moments";
import { findStory, storyTitle } from "../lib/news";
import { profileOf } from "../lib/people";
import { commonText, isPending, newYorkDay, scoreOf, scoreText, totalOf, type Pick } from "../lib/picks";
import { forgetRecent } from "../lib/recent";
import { preferLab, prefersLab } from "../lib/view";

const H2 = "display text-[28px] leading-tight";
const QUIET = "btn bg-surface-alt px-4 py-2 text-sm font-medium hover:bg-line disabled:opacity-60";
const LINK = "underline hover:text-fg";

function Row({ pick, item, site }: { pick: Pick; item: SiteClaim; site: SiteData }) {
  const from = shortDate(newYorkDay(pick.picked_at));
  const to = pick.ended_at && shortDate(newYorkDay(pick.ended_at));
  const when = !to ? `since ${from}` : to === from ? `on ${from}` : `${from} to ${to}`;
  const next = isPending(pick, item) ? nextDate(item, site) : null;
  return (
    <li className="flex gap-4 p-5">
      <Logo symbol={item.claim.instrument.symbol} size={36} />
      <div className="min-w-0 flex-1">
        <Link to={`/claims/${pick.claim_id}`} className="font-medium hover:underline">
          {questionOf(item)}
        </Link>
        <p className="mt-1 text-[15px] leading-relaxed text-muted">
          You said <span className="font-medium text-fg">{pick.side}</span>, {when}. {scoreText(scoreOf(item, pick))}
        </p>
        {next && <p className="mt-1 text-[13px] text-accent">Next result after {shortDate(next)}</p>}
      </div>
    </li>
  );
}

function Picks({ site }: { site: SiteData }) {
  const { picks } = useAccount();
  const total = totalOf(picks, site);
  const rows = [...picks].reverse().flatMap((pick) => {
    const item = site.claims.find((c) => c.claim.id === pick.claim_id);
    return item ? [{ pick, item }] : [];
  });
  const list = (some: typeof rows) => (
    <ul className="lift mt-4 divide-y divide-line">
      {some.map((r) => (
        <Row key={r.pick.id} {...r} site={site} />
      ))}
    </ul>
  );
  const open = rows.filter((r) => isPending(r.pick, r.item));
  const past = rows.filter((r) => !isPending(r.pick, r.item));
  return (
    <>
      <section>
        <h2 className={H2}>Open picks</h2>
        {picks.length > 0 && (
          <div className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted" data-testid="total">
            <p>{total.n === 0 ? "No results since your picks yet." : `In all: ${scoreText(total)}`}</p>
            {total.n > 0 && <p className="mt-1">{commonText(total)}</p>}
          </div>
        )}
        {open.length > 0 ? (
          list(open)
        ) : (
          <p className="mt-2 text-[15px] text-muted">
            {picks.length === 0 ? "You have not taken a side yet. " : "Nothing is waiting for a result. "}
            <Link to="/browse" className={LINK}>
              Find a claim
            </Link>
            .
          </p>
        )}
      </section>
      {past.length > 0 && (
        <section>
          <h2 className={H2}>Past picks</h2>
          {list(past)}
        </section>
      )}
    </>
  );
}

/** What a comment is about, and where that is on this site. */
function about(site: SiteData, said: Said): { name: string; to: string | null } {
  const [kind, id] = [said.on.slice(0, said.on.indexOf(":")), said.on.slice(said.on.indexOf(":") + 1)];
  const claim = kind === "claim" ? site.claims.find((c) => c.claim.id === id) : undefined;
  if (claim) return { name: questionOf(claim), to: `/claims/${id}` };
  const story = kind === "event" ? findStory(site, id) : undefined;
  if (story) return { name: storyTitle(story), to: `/events/${id}` };
  return { name: kind === "claim" || kind === "event" ? "An older discussion" : said.on, to: null };
}

function Comments({ site }: { site: SiteData }) {
  const { person } = useAccount();
  const handle = person?.handle;
  const said = handle ? saidBy(site.community, handle) : [];
  return (
    <section>
      <h2 className={H2}>Your comments</h2>
      <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted">
        {!handle
          ? "Comments are posted through GitHub, so only people who signed in with GitHub can see theirs here."
          : !site.community.fetched_at
            ? "Comments could not be read in the last update. They are still on GitHub."
            : said.length === 0
              ? "Nothing yet. Every claim has a discussion further down its page. New comments show up here within about an hour."
              : "Public on GitHub. New ones show up here within about an hour."}
      </p>
      {said.length > 0 && (
        <ul className="lift mt-4 divide-y divide-line">
          {said.map((s) => {
            const { name, to } = about(site, s);
            return (
              <li key={s.url} className="p-5">
                <p className="text-[13px] text-muted">
                  {s.kind === "question" ? "You asked" : "You commented"} on {shortDate(newYorkDay(s.at))}
                </p>
                <p className="mt-1 font-medium">
                  {to ? (
                    <Link to={to} className="hover:underline">
                      {name}
                    </Link>
                  ) : (
                    name
                  )}
                </p>
                {s.excerpt && <p className="mt-1.5 text-[15px] leading-relaxed text-muted [overflow-wrap:anywhere]">{s.excerpt}</p>}
                <a href={s.url} target="_blank" rel="noopener noreferrer" className={`mt-2 inline-block text-[13px] text-muted ${LINK}`}>
                  Open on GitHub
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Setting({ name, note, children }: { name: string; note: string; children: ReactNode }) {
  return (
    <div className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 [&_[role=group]]:bg-bg">
        <p className="font-medium">{name}</p>
        {children}
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-muted">{note}</p>
    </div>
  );
}

/** Kept in this browser, so they work signed in or not. */
function Settings() {
  const [lab, setLab] = useState(prefersLab);
  const [counted, setCount] = useState(isCounted);
  const [cleared, setCleared] = useState(false);
  return (
    <section>
      <h2 className={H2}>Settings</h2>
      <div className="lift mt-4 divide-y divide-line">
        <Setting name="Open results in" note="Simple gives the answer. Lab adds the full numbers.">
          <Segmented
            label="Open results in"
            value={lab ? "lab" : "simple"}
            options={[{ value: "simple", label: "Simple" }, { value: "lab", label: "Lab" }]}
            onChange={(v) => {
              preferLab(v === "lab");
              setLab(v === "lab");
            }}
          />
        </Setting>
        <Setting name="Count my visits" note="Helps us see which pages are read. No cookies and no names.">
          <Segmented
            label="Count my visits"
            value={counted ? "yes" : "no"}
            options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }]}
            onChange={(v) => {
              setCounted(v === "yes");
              setCount(v === "yes");
            }}
          />
        </Setting>
        <Setting name="Recent lookups" note="The list on the home page of what you looked up last.">
          <button
            type="button"
            disabled={cleared}
            onClick={() => {
              forgetRecent();
              setCleared(true);
            }}
            className={QUIET}
          >
            {cleared ? "Cleared" : "Clear"}
          </button>
        </Setting>
      </div>
      <p className="mt-3 text-[13px] text-muted">Kept in this browser only.</p>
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
    <section>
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

/** Who is signed in, under the page's title. */
function Who({ site }: { site: SiteData | null }) {
  const { person } = useAccount();
  const handle = person?.handle;
  const name = handle ?? person?.email;
  return (
    <div className="mt-6 flex items-center gap-4">
      <Avatar person={person} size={56} />
      <div className="min-w-0">
        <p className="truncate text-lg font-medium">{name ?? "Signed in"}</p>
        <p className="text-[13px] text-muted">
          {handle ? "Signed in with GitHub" : name ? "Signed in" : "Only you can see this page"}
          {handle && site && profileOf(site, handle) && (
            <>
              {". "}
              <Link to={`/people/${handle}`} className={LINK}>
                Your claims
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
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

/** A person's own page: their picks, their comments and their settings. Only they see what is on it. */
export default function YouPage() {
  const { phase } = useAccount();
  const state = useSiteState();
  const back = useReturn();
  const said = back === "cancelled" ? "Sign-in was cancelled. Nothing was saved." : back === "failed" ? "Sign-in did not finish. Try once more." : "";
  const waiting = back === "working" || phase === "loading";
  const signedIn = phase === "in" && !waiting;
  return (
    <>
      <PageHead title="Your account" art="account">
        <p role="status" className="mt-4 text-[15px] text-muted empty:hidden">
          {said}
        </p>
        {signedIn ? (
          <Who site={state.phase === "ready" ? state.site : null} />
        ) : phase === "off" ? (
          <p className="mt-4 text-muted">Taking sides is not open yet.</p>
        ) : waiting ? (
          <p className="mt-4 text-muted">One moment…</p>
        ) : phase === "down" ? (
          <p className="mt-4 text-muted">Your picks cannot be reached right now. They are safe; try again in a while.</p>
        ) : (
          <div className="mt-4">
            <p className="mb-5 max-w-md text-lg leading-relaxed text-muted">Sign in to take a side of a claim and see how your picks and comments are doing.</p>
            <SignIn />
          </div>
        )}
      </PageHead>
      <div className={signedIn ? "grid items-start gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_340px]" : "max-w-lg"}>
        {signedIn && (
          <div className="min-w-0 space-y-12">
            <Ready>
              {(site) => (
                <>
                  <Picks site={site} />
                  <Comments site={site} />
                </>
              )}
            </Ready>
          </div>
        )}
        <div className="space-y-12">
          <Settings />
          {signedIn && <Yours />}
        </div>
      </div>
    </>
  );
}
