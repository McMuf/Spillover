import { settle, type Heard } from "../../web/src/lib/hunch.ts";

/** One hunch and the answer a person expects. The list is server/eval/hunches.csv, which GitHub shows as a table. */
export interface Case {
  id: number;
  group: "clear" | "vague" | "cannot";
  hunch: string;
  news: string;
  market: string;
  side: string;
  /** Why it cannot be tested; empty when it can. */
  cannot: string;
}

export function readCases(csv: string): Case[] {
  const rows = csv.trim().split("\n").slice(1);
  return rows.map((line) => {
    const cells = [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] !== undefined ? m[1].replaceAll('""', '"') : (m[2] ?? "")));
    if (cells.length !== 7) throw new Error(`this row does not have 7 columns: ${line}`);
    const [id, group, hunch, news, market, side, cannot] = cells as [string, string, string, string, string, string, string];
    return { id: Number(id), group: group as Case["group"], hunch, news, market, side, cannot };
  });
}

export interface Score {
  /** Right answers out of all of them, for each thing we report. */
  news: number;
  market: number;
  side: number;
  /** Whether it can be tested at all, and if not, whether the reason is right too. */
  testable: number;
  reason: number;
  total: number;
  /** What it got wrong, in words. */
  misses: string[];
}

export function score(cases: Case[], heard: (Heard | null)[]): Score {
  const s: Score = { news: 0, market: 0, side: 0, testable: 0, reason: 0, total: cases.length, misses: [] };
  cases.forEach((c, i) => {
    const h = heard[i];
    if (!h) return void s.misses.push(`${c.id}. "${c.hunch}": no usable answer`);
    const snag = settle(h).snag ?? "";
    const wrong: string[] = [];
    const check = (key: "news" | "market" | "side" | "reason", got: string, want: string) => {
      if (got === want) s[key]++;
      else wrong.push(`${key === "reason" ? "cannot test" : key} "${got || "no"}", expected "${want || "no"}"`);
    };
    check("news", h.news, c.news);
    check("market", h.market, c.market);
    check("side", h.side, c.side);
    check("reason", snag, c.cannot);
    if ((snag === "") === (c.cannot === "")) s.testable++;
    if (wrong.length) s.misses.push(`${c.id}. "${c.hunch}": ${wrong.join("; ")}`);
  });
  return s;
}

const pct = (n: number, of: number) => `${Math.round((n / of) * 100)}%`;
export function report(name: string, s: Score): string {
  return [
    `${name}, ${s.total} hunches`,
    `  kind of news   ${pct(s.news, s.total)}`,
    `  market         ${pct(s.market, s.total)}`,
    `  which way      ${pct(s.side, s.total)}`,
    `  can't test     ${pct(s.testable, s.total)} (with the right reason: ${pct(s.reason, s.total)})`,
    ...(s.misses.length ? ["  Wrong:", ...s.misses.map((m) => `    ${m}`)] : []),
  ].join("\n");
}
