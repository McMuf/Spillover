import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { AccountClient, Person } from "./accountClient";
import { isSide, type Pick, type Side } from "./picks";
import type { PicksConfig, Provider, Sides } from "./picksConfig";
import { pageUrl } from "./site";

/** Sign-in and picks for the whole site. With no database set up, or none reachable, every page still works. */

export type Phase =
  /** No sign-in on this site. */
  | "off"
  | "out"
  | "loading"
  | "in"
  /** Signed in before, but the database cannot be reached. */
  | "down";

export interface Account {
  phase: Phase;
  providers: Provider[];
  sides: Sides;
  picks: Pick[];
  /** Who is signed in; null until then. */
  person: Person | null;
  /** Remember the side being taken, then go and sign in. */
  signIn: (provider: Provider, wanted: Wanted | null) => Promise<void>;
  /** Back from the provider. Saves the side they were taking, and returns it. */
  finish: (code: string) => Promise<Wanted | null>;
  pick: (claim: string, side: Side) => Promise<void>;
  stop: (claim: string) => Promise<void>;
  everything: () => Promise<unknown>;
  erase: () => Promise<void>;
  signOut: () => Promise<void>;
}
export interface Wanted {
  claim: string;
  side: Side;
}

const SESSION_KEY = "spillover-account"; // kept in step with accountClient.ts, which is not loaded yet
const WANTED_KEY = "spillover-wanted";

function hasSession(): boolean {
  try {
    return window.localStorage.getItem(SESSION_KEY) !== null;
  } catch {
    return false;
  }
}

/** Read once, then forgotten: going back to the page must not pick again. */
export function takeWanted(): Wanted | null {
  try {
    const kept = window.sessionStorage.getItem(WANTED_KEY);
    window.sessionStorage.removeItem(WANTED_KEY);
    const w = JSON.parse(kept ?? "null") as Partial<Wanted> | null;
    return w && typeof w.claim === "string" && /^clm_[a-z0-9_]+$/.test(w.claim) && isSide(w.side) ? { claim: w.claim, side: w.side } : null;
  } catch {
    return null;
  }
}

const nowhere = () => Promise.reject(new Error("sign-in is off"));
const OFF: Account = { phase: "off", providers: [], sides: {}, picks: [], person: null, signIn: nowhere, finish: nowhere, pick: nowhere, stop: nowhere, everything: nowhere, erase: nowhere, signOut: nowhere };
const AccountContext = createContext<Account>(OFF);
export const useAccount = () => useContext(AccountContext);

interface Props {
  children: ReactNode;
  config?: PicksConfig | null;
  sides?: Sides;
  /** Loads the part that talks to the database. Tests pass their own. */
  load?: (config: PicksConfig) => Promise<AccountClient>;
}
const loadClient = (config: PicksConfig) => import("./accountClient").then((m) => m.accountClient(config));

export function AccountProvider({ children, config = __PICKS__, sides = __SIDES__, load = loadClient }: Props) {
  const [phase, setPhase] = useState<Phase>(() => (!config ? "off" : hasSession() ? "loading" : "out"));
  const [picks, setPicks] = useState<Pick[]>([]);
  const [person, setPerson] = useState<Person | null>(null);
  const client = useMemo(() => {
    let one: Promise<AccountClient> | null = null;
    // Loaded at most once, and again only if loading it failed.
    return () => (one ??= config ? load(config).catch((e: unknown) => { one = null; throw e; }) : nowhere());
  }, [config, load]);

  const forget = useCallback(() => {
    setPicks([]);
    setPerson(null);
    setPhase("out");
  }, []);
  /** Run something, and notice when it shows that the sign-in has ended. */
  const run = useCallback(
    async <T,>(work: (c: AccountClient) => Promise<T>): Promise<T> => {
      const c = await client();
      try {
        return await work(c);
      } catch (e) {
        if (!(await c.signedIn().catch(() => true))) forget();
        throw e;
      }
    },
    [client, forget],
  );
  const reload = useCallback(
    async (c: AccountClient) => {
      const [got, who] = await Promise.all([c.picks(), c.person()]);
      setPicks(got);
      setPerson(who);
      setPhase("in");
    },
    [],
  );

  useEffect(() => {
    if (phase !== "loading") return;
    let live = true;
    void run(async (c) => {
      if (!(await c.signedIn())) return live && forget();
      const [got, who] = await Promise.all([c.picks(), c.person()]);
      if (!live) return;
      setPicks(got);
      setPerson(who);
      setPhase("in");
    }).catch(() => live && setPhase((p) => (p === "loading" ? "down" : p)));
    return () => {
      live = false;
    };
  }, [phase, run, forget]);

  const value = useMemo<Account>(() => {
    if (!config) return OFF;
    return {
      phase,
      providers: config.providers,
      sides,
      picks,
      person,
      signIn: async (provider, wanted) => {
        const c = await client();
        if (wanted) window.sessionStorage.setItem(WANTED_KEY, JSON.stringify(wanted));
        else window.sessionStorage.removeItem(WANTED_KEY);
        await c.signIn(provider, pageUrl("you/"));
      },
      finish: (code) =>
        run(async (c) => {
          await c.finish(code);
          const wanted = takeWanted();
          if (wanted) await c.pick(wanted.claim, wanted.side);
          await reload(c);
          return wanted;
        }),
      pick: (claim, side) => run(async (c) => { await c.pick(claim, side); await reload(c); }),
      stop: (claim) => run(async (c) => { await c.stop(claim); await reload(c); }),
      everything: () => run((c) => c.everything()),
      erase: () => run(async (c) => { await c.erase(); forget(); }),
      signOut: () => run(async (c) => { await c.signOut(); forget(); }),
    };
  }, [config, phase, sides, picks, person, client, run, reload, forget]);
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
