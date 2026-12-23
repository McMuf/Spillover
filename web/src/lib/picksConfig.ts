/** Where people's picks are kept, and how they can sign in. Read while the site is built (vite.config.ts). */

export type Provider = "google" | "github";
export const PROVIDER_NAME: Record<Provider, string> = { google: "Google", github: "GitHub" };

export interface PicksConfig {
  url: string;
  /** The publishable key. It is public by design: the database's own rules decide what it can reach. */
  key: string;
  providers: Provider[];
}

/** Keys that open everything. One of these in a public page would hand over the whole database. */
function isSecret(key: string): boolean {
  if (key.startsWith("sb_secret_")) return true;
  try {
    return (JSON.parse(atob(key.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/"))) as { role?: string }).role !== "anon";
  } catch {
    return false;
  }
}

/** The settings, or why sign-in stays off. A setting that is wrong must never stop the site from publishing. */
export function picksConfig(env: { SUPABASE_URL?: string; SUPABASE_KEY?: string; SIGN_IN?: string }): { config: PicksConfig | null; problem: string | null } {
  const off = (problem: string | null) => ({ config: null, problem });
  const url = (env.SUPABASE_URL ?? "").trim().replace(/\/$/, "");
  const key = (env.SUPABASE_KEY ?? "").trim();
  if (!url && !key) return off(null);
  if (!/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(url)) return off("SUPABASE_URL should look like https://yourproject.supabase.co");
  if (isSecret(key)) return off("SUPABASE_KEY is a secret key. Use the publishable key, and replace the secret one now: it may have been seen");
  if (!/^[\w.-]{20,}$/.test(key)) return off("SUPABASE_KEY should be the publishable key, starting sb_publishable_");
  const asked = (env.SIGN_IN ?? "").toLowerCase().split(/[\s,]+/).filter(Boolean);
  const providers = (Object.keys(PROVIDER_NAME) as Provider[]).filter((p) => asked.includes(p));
  if (providers.length === 0) return off("SIGN_IN should list google, github or both");
  return { config: { url, key, providers }, problem: null };
}

/** How many people are on each side of a claim. */
export type Sides = Record<string, { yes: number; no: number }>;

/**
 * Asked once while the site is built, never by a reader's browser, so reading a page tells the database
 * nothing about who is reading. The database leaves out claims with fewer than five people.
 */
export async function sideCounts(config: PicksConfig | null, get: typeof fetch = fetch): Promise<Sides> {
  if (!config) return {};
  try {
    const res = await get(`${config.url}/rest/v1/rpc/side_counts`, { headers: { apikey: config.key }, signal: AbortSignal.timeout(10_000) });
    const rows: unknown = res.ok ? await res.json() : [];
    const whole = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;
    return Object.fromEntries((Array.isArray(rows) ? rows : []).filter((r) => typeof r?.claim_id === "string" && whole(r.yes) && whole(r.no)).map((r) => [r.claim_id, { yes: r.yes, no: r.no }]));
  } catch {
    return {};
  }
}
