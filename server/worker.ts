import { checkHeard, clean, PROMPT, SCHEMA, type Heard } from "../web/src/lib/hunch.ts";

/**
 * The one thing the site cannot do by itself: ask an AI to label the words of a hunch. It answers with labels
 * from our own lists and nothing else. It holds no prices, no accounts and no results, and it keeps none of
 * the words. Every number on the site comes from the engine, and without this server the site reads hunches
 * by fixed rules.
 *
 * It runs free on Cloudflare. The free plan stops at its daily limit and never bills. Setup: wrangler.toml.
 */

/** Anything that can label a hunch. Swap the provider here; server/eval says how good each one is. */
export interface Labeler {
  name: string;
  label(hunch: string): Promise<unknown>;
}

interface Store {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options: { expirationTtl: number }): Promise<void>;
}
export interface Env {
  AI: { run(model: string, input: object): Promise<unknown> };
  SAVED: Store;
  VISITORS: { limit(options: { key: string }): Promise<{ success: boolean }> };
  MODEL: string;
  /** Sites whose pages may use this, separated by spaces. */
  SITES: string;
  /** Questions a day that may reach the AI, well inside the free allowance. */
  DAILY_LIMIT: string;
}

const DAY = 86_400;
const MAX_BODY = 2_000;

/** What a text model sends back, wherever it puts it, as an object. */
export function unwrap(out: unknown): unknown {
  const o = out as { response?: unknown; choices?: { message?: { content?: unknown } }[] } | null;
  const said = o?.response ?? o?.choices?.[0]?.message?.content;
  if (typeof said !== "string") return said;
  try {
    return JSON.parse(said.slice(said.indexOf("{"), said.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
}

/** The request is the same here and in the evaluation, so the score is for what people really get. */
export const askModel = (hunch: string) => ({
  messages: [
    { role: "system", content: PROMPT },
    { role: "user", content: `Hunch: ${JSON.stringify(hunch)}` },
  ],
  response_format: { type: "json_schema", json_schema: SCHEMA },
  max_tokens: 200,
  temperature: 0,
});

const cloudflare = (env: Env): Labeler => ({ name: env.MODEL, label: async (hunch) => unwrap(await env.AI.run(env.MODEL, askModel(hunch))) });

const hex = async (text: string): Promise<string> =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Labels we already have for these words, or new ones. Null when today's limit is used up. */
export async function labels(hunch: string, env: Env, labeler: Labeler, now = new Date()): Promise<Heard | null> {
  // The words themselves are never stored: only this one-way code, which changes when the instructions do.
  const key = `v1:${await hex([labeler.name, PROMPT, hunch.toLowerCase()].join("\n"))}`;
  const saved = await env.SAVED.get(key).catch(() => null);
  const known = saved ? checkHeard(JSON.parse(saved)) : null;
  if (known) return known;

  // Two questions at the same moment can count as one, which the room under the free allowance absorbs.
  const day = `n:${now.toISOString().slice(0, 10)}`;
  const used = Number((await env.SAVED.get(day).catch(() => null)) ?? 0);
  if (used >= Number(env.DAILY_LIMIT)) return null;
  await env.SAVED.put(day, String(used + 1), { expirationTtl: 2 * DAY }).catch(() => undefined);

  const heard = checkHeard(await labeler.label(hunch));
  if (!heard) throw new Error("the model's answer was not on our lists");
  await env.SAVED.put(key, JSON.stringify(heard), { expirationTtl: 30 * DAY }).catch(() => undefined);
  return heard;
}

export async function handle(request: Request, env: Env, labeler: Labeler = cloudflare(env)): Promise<Response> {
  const origin = request.headers.get("Origin") ?? "";
  const allowed = env.SITES.split(" ").includes(origin);
  const reply = (status: number, body: object | null): Response =>
    new Response(body && JSON.stringify(body), {
      status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        Vary: "Origin",
        ...(allowed ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "POST", "Access-Control-Max-Age": "86400" } : {}),
      },
    });

  if (new URL(request.url).pathname !== "/interpret") return reply(404, { error: "not found" });
  if (!allowed) return reply(403, { error: "this site may not use it" });
  if (request.method === "OPTIONS") return reply(204, null);
  if (request.method !== "POST") return reply(405, { error: "send a POST" });

  let hunch = "";
  try {
    const body = await request.text();
    if (body.length <= MAX_BODY) hunch = clean(String((JSON.parse(body) as { hunch?: unknown }).hunch ?? ""));
  } catch {
    // Left empty: answered below.
  }
  if (hunch.length < 3) return reply(400, { error: "send a hunch" });

  const visitor = request.headers.get("CF-Connecting-IP") ?? "unknown";
  if (!(await env.VISITORS.limit({ key: visitor })).success) return reply(429, { error: "too many at once" });

  try {
    const heard = await labels(hunch, env, labeler);
    return heard ? reply(200, { heard }) : reply(503, { error: "used up for today" });
  } catch {
    // Not logged with the words. The site reads the hunch by its fixed rules instead.
    return reply(502, { error: "the AI did not answer" });
  }
}

export default { fetch: (request: Request, env: Env) => handle(request, env) };
