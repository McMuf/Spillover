/**
 * Scores the hunch reader on hunches.csv.
 *   node --experimental-strip-types server/eval/run.ts                the fixed rules
 *   node --experimental-strip-types server/eval/run.ts @cf/meta/…     also a free Cloudflare model
 * A model needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (permission: Workers AI, Read). The 70
 * questions use about a third of one day's free allowance. Fails below 90% on any of the four, because then the
 * site would be better off with the rules alone. The rules' own score flatters them: they were written by the
 * same person as the hunches, and corrected on them.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkHeard, hear, type Heard } from "../../web/src/lib/hunch.ts";
import { askModel, unwrap } from "../worker.ts";
import { readCases, report, score } from "./score.ts";

const cases = readCases(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "hunches.csv"), "utf8"));
const rules = score(cases, cases.map((c) => hear(c.hunch)));
console.log(report("Fixed rules", rules));

const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
for (const model of process.argv.slice(2)) {
  if (!account || !token) throw new Error("set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN to score a model");
  const heard: (Heard | null)[] = new Array<Heard | null>(cases.length).fill(null);
  let next = 0;
  const work = async () => {
    for (let i = next++; i < cases.length; i = next++) {
      const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(askModel(cases[i]!.hunch)),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`Cloudflare answered ${res.status} for ${model}`);
      heard[i] = checkHeard(unwrap(((await res.json()) as { result?: unknown }).result));
    }
  };
  await Promise.all([1, 2, 3, 4].map(work));
  const s = score(cases, heard);
  console.log(`\n${report(model, s)}`);
  if (Math.min(s.news, s.market, s.side, s.testable) < 0.9 * s.total) process.exitCode = 1;
}
