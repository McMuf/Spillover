import { AuthClient } from "@supabase/auth-js";
import type { PicksConfig, Provider } from "./picksConfig";
import type { Pick, Side } from "./picks";

/**
 * Talks to the picks database. Loaded only when someone signs in or already has: reading the site never
 * contacts it. Sign-in uses Supabase's own library; the rest is plain web requests, so it can move.
 */

export const SESSION_KEY = "spillover-account";
export class SignedOut extends Error {}

export interface AccountClient {
  /** Whether someone is signed in, refreshing their sign-in if it has run out. */
  signedIn: () => Promise<boolean>;
  /** Leaves this page for the provider's. `back` is where it returns to. */
  signIn: (provider: Provider, back: string) => Promise<void>;
  /** The last step, back on this site. */
  finish: (code: string) => Promise<void>;
  picks: () => Promise<Pick[]>;
  pick: (claim: string, side: Side) => Promise<Pick>;
  stop: (claim: string) => Promise<void>;
  /** Everything kept about this person. */
  everything: () => Promise<unknown>;
  erase: () => Promise<void>;
  signOut: () => Promise<void>;
}

const patient: typeof fetch = (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(10_000) });

export function accountClient({ url, key }: PicksConfig): AccountClient {
  const auth = new AuthClient({ url: `${url}/auth/v1`, headers: { apikey: key }, storageKey: SESSION_KEY, flowType: "pkce", detectSessionInUrl: false, fetch: patient });

  const ask = async <T>(path: string, body?: object): Promise<T> => {
    const { data, error } = await auth.getSession();
    // A sign-in that has run out is not the same as a database that cannot be reached.
    if (error && error.name === "AuthRetryableFetchError") throw error;
    if (!data.session) throw new SignedOut();
    const res = await patient(`${url}/rest/v1/${path}`, {
      method: body ? "POST" : "GET",
      headers: { apikey: key, Authorization: `Bearer ${data.session.access_token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (res.status === 401) throw new SignedOut();
    if (!res.ok) throw new Error(`the database answered ${res.status}`);
    return (res.status === 204 ? null : await res.json()) as T;
  };
  const forget = async () => void (await auth.signOut({ scope: "local" }));

  return {
    signedIn: async () => {
      const { data, error } = await auth.getSession();
      if (error && error.name === "AuthRetryableFetchError") throw error;
      return data.session !== null;
    },
    signIn: async (provider, back) => {
      const { error } = await auth.signInWithOAuth({ provider, options: { redirectTo: back } });
      if (error) throw error;
    },
    finish: async (code) => {
      const { error } = await auth.exchangeCodeForSession(code);
      if (error) throw error;
    },
    picks: () => ask<Pick[]>("picks?select=id,claim_id,side,picked_at,ended_at&order=id"),
    pick: (claim, side) => ask<Pick>("rpc/pick", { claim, chosen: side }),
    stop: (claim) => ask<void>("rpc/stop_pick", { claim }),
    everything: async () => {
      const [{ data, error }, profile, picks] = await Promise.all([auth.getUser(), ask("profiles?select=*"), ask("picks?select=*&order=id")]);
      if (error) throw error;
      return { account: data.user, profile, picks };
    },
    erase: async () => {
      await ask<void>("rpc/delete_me", {});
      await forget();
    },
    signOut: forget,
  };
}
