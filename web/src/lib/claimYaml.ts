import { parse, stringify } from "yaml";
import validateClaim from "../generated/validateClaim.js";
import type { Direction } from "./claimGuide";
import { EMPTY_FORM, symbols, type ClaimForm } from "./claimForm";

export { EMPTY_FORM, type ClaimForm } from "./claimForm";

const indent = (text: string): string =>
  text
    .trim()
    .split("\n")
    .map((l) => `  ${l.trim()}`)
    .join("\n");

/** The engine's YAML reader takes a bare ON or NO as true or false and 005930 as a number, so those get quotes. */
const quoted = (s: string) => (/^(y|n|yes|no|on|off|true|false|null|~|[-+.\d]+)$/i.test(s) ? `"${s}"` : s);
const list = (text: string) => `[${symbols(text).map(quoted).join(", ")}]`;

/** The claim as a YAML file, in the same layout as claims/_template.yaml. */
export function toYaml(f: ClaimForm): string {
  const basket = symbols(f.basket).length ? `, basket: ${list(f.basket)}` : "";
  return [
    `id: ${f.id.trim()}`,
    "",
    "statement: >",
    indent(f.statement || "REPLACE_ME"),
    "",
    `event_type: ${f.eventType.trim() || "REPLACE_ME"}`,
    `trigger_entities: ${list(f.entities)}`,
    "",
    `instrument: {venue: ${f.venue.trim()}, symbol: ${quoted(f.symbol.trim())}${basket}}`,
    "",
    `window: {start: first_report, end: ${f.windowEnd.trim()}}`,
    `expected_sign: ${f.expectedSign}`,
    "",
    `baseline: ${f.baseline}`,
    ...(symbols(f.factors).length ? [`factors: ${list(f.factors)}`] : []),
    ...(f.measure === "abs_excess_return" ? ["measure: abs_excess_return"] : []),
    ...(f.confidence !== null ? [`confidence: ${f.confidence}`] : []),
    ...(f.respondsTo ? [`responds_to: {claim: ${f.respondsTo.claim}, stance: ${f.respondsTo.stance}}`] : []),
    ...(f.relation ? [`relation: ${f.relation}`] : []),
    ...(f.reportedBy.length ? [`reported_by: [${f.reportedBy.join(", ")}]`] : []),
    ...(Object.keys(f.kept).length ? [stringify(f.kept).trimEnd()] : []),
    "",
    `success: {spillover_ci_excludes_zero: true, min_forward_events: ${f.minEvents}}`,
    "",
    "falsifier: >",
    indent(f.falsifier || "REPLACE_ME"),
    "",
    ...(f.versions !== null ? [`versions_previewed: ${f.versions}`] : []),
    `registered_by: ${f.handle.trim() ? quoted(f.handle.trim()) : "YOUR_GITHUB_HANDLE"}`,
    "registered_at: set_by_ci_on_merge",
    "",
  ].join("\n");
}

type Raw = Record<string, unknown>;
const isObject = (x: unknown): x is Raw => typeof x === "object" && x !== null && !Array.isArray(x);
const text = (x: unknown) => (typeof x === "string" || typeof x === "number" ? String(x).trim() : "");
const joined = (x: unknown) => (Array.isArray(x) ? x.map(text).filter(Boolean).join(", ") : "");
const oneOf = <T extends string>(x: unknown, all: readonly T[], or: T): T => (all.includes(x as T) ? (x as T) : or);

const BIGGEST_FILE = 20_000;
/** Every part the form has a place for. Anything else in a file is kept and written back as it was. */
const IN_FORM = "id statement event_type trigger_entities instrument window expected_sign baseline factors measure confidence responds_to relation reported_by success falsifier versions_previewed registered_by registered_at".split(" ");

/** A claim file as a filled-in form, or one plain sentence on why it cannot be read. */
export function fromYaml(source: string): { form: ClaimForm; direction: Direction } | { problem: string } {
  if (source.length > BIGGEST_FILE) return { problem: "That file is too long to be a claim." };
  let c: unknown;
  try {
    c = parse(source);
  } catch (e) {
    const line = /line (\d+)/.exec(e instanceof Error ? e.message : "")?.[1];
    return { problem: `That is not a claim file we can read${line ? `. The first problem is on line ${line}` : ""}.` };
  }
  if (!isObject(c) || !("event_type" in c || "statement" in c)) return { problem: "That does not look like a claim file. It should have parts such as statement and event_type." };
  const market = isObject(c.instrument) ? c.instrument : {};
  const answers = isObject(c.responds_to) ? c.responds_to : null;
  const measure = oneOf(c.measure, ["abnormal_return", "abs_excess_return"] as const, "abnormal_return");
  const expectedSign = oneOf(c.expected_sign, ["positive", "negative"] as const, "positive");
  const up = expectedSign === "positive";
  const least = isObject(c.success) ? Number(c.success.min_forward_events) : NaN;
  const RELATIONS = ["supplier", "customer", "competitor", "peer", "cross_asset"] as const;
  return {
    direction: measure === "abs_excess_return" ? (up ? "swing" : "calm") : up ? "up" : "down",
    form: {
      id: text(c.id),
      statement: text(c.statement),
      eventType: text(c.event_type),
      entities: joined(c.trigger_entities),
      venue: text(market.venue),
      symbol: text(market.symbol),
      basket: joined(market.basket),
      windowEnd: isObject(c.window) ? text(c.window.end) : EMPTY_FORM.windowEnd,
      expectedSign,
      baseline: oneOf(c.baseline, ["factor_only", "constant_mean"] as const, "factor_only"),
      factors: joined(c.factors),
      measure,
      confidence: typeof c.confidence === "number" ? c.confidence : null,
      respondsTo: answers ? { claim: text(answers.claim), stance: oneOf(answers.stance, ["counter", "refine"] as const, "refine") } : null,
      relation: RELATIONS.find((r) => r === c.relation) ?? null,
      reportedBy: Array.isArray(c.reported_by) ? c.reported_by.map(text).filter(Boolean) : [],
      minEvents: Number.isFinite(least) ? least : EMPTY_FORM.minEvents,
      falsifier: text(c.falsifier),
      versions: typeof c.versions_previewed === "number" ? c.versions_previewed : null,
      handle: text(c.registered_by) === "YOUR_GITHUB_HANDLE" ? "" : text(c.registered_by),
      kept: Object.fromEntries(Object.entries(c).filter(([k]) => !IN_FORM.includes(k))),
    },
  };
}

/** Where on the form a problem is shown. "file": it has no field of its own. */
export type Field = keyof ClaimForm | "file";
export interface Problem {
  field: Field;
  text: string;
}

/** One plain sentence for each part of a claim, whatever the checker found wrong with it. */
const SAY: Record<string, [Field, string]> = {
  id: ["id", "The claim id needs lowercase words joined by underscores and a version at the end, like clm_fed_sp500_up_v1."],
  statement: ["statement", "Write your idea as one full sentence."],
  event_type: ["eventType", "Choose a kind of event."],
  trigger_entities: ["entities", "Say who the news is about, such as NVDA for Nvidia or FED for the Federal Reserve."],
  "instrument.symbol": ["symbol", "Name one market by its symbol, such as SPX. Letters, numbers, dots and dashes only."],
  "instrument.venue": ["venue", "Say where it trades in lowercase, such as us_equity."],
  "instrument.basket": ["basket", "A basket needs 2 to 50 symbols, separated by commas."],
  window: ["windowEnd", "Choose how long to wait."],
  baseline: ["baseline", "Choose what the move is compared with."],
  factors: ["factors", "List one to three symbols, separated by commas."],
  confidence: ["confidence", "How sure you are has to be between 0.5 and 0.99."],
  success: ["minEvents", "A verdict needs at least 8 new events. Use a whole number."],
  falsifier: ["falsifier", "Say what result would prove you wrong, in one full sentence."],
  registered_by: ["handle", "Add your GitHub username."],
  versions_previewed: ["versions", "The number of versions looked at has to be a whole number from 1 to 999."],
  responds_to: ["respondsTo", "The claim this one answers is not named properly. It should look like clm_fed_sp500_up_v1."],
  reported_by: ["reportedBy", "Choose up to five news outlets."],
  relation: ["relation", "Choose how the market is linked to the company in the news."],
  analyst: ["file", "The part of the file about an AI author is not filled in properly. It needs a name, a model and a version."],
};
const said = (path: string): Problem => {
  const parts = path.split(".");
  const hit = SAY[parts.slice(0, 2).join(".")] ?? SAY[parts[0]!];
  return hit ? { field: hit[0], text: hit[1] } : { field: "file", text: `The part called "${parts[0]}" is not filled in properly.` };
};

/**
 * What still has to be fixed, from the engine's own rules for a claim file, each in one plain sentence. The
 * file is what gets checked, so the form can never call something fine that the engine would turn away.
 */
export function problemsIn(f: ClaimForm, source: string = toYaml(f)): Problem[] {
  let file: unknown;
  try {
    file = parse(source);
  } catch {
    return [{ field: "file", text: "Something you typed breaks the claim file. Look for quotes, colons or brackets in the short fields." }];
  }
  const found: Problem[] = [];
  if (!validateClaim(file)) {
    for (const e of validateClaim.errors ?? []) {
      const at = e.instancePath.replace(/^\//, "").replace(/\//g, ".");
      if (e.keyword === "additionalProperties") found.push({ field: "file", text: `"${String(e.params.additionalProperty)}" is not a part of a claim. Take it out of the file.` });
      else if (e.keyword === "required") found.push(said([at, String(e.params.missingProperty)].filter(Boolean).join(".")));
      else found.push(said(at));
    }
  }
  // Left empty, these are written as placeholders the engine's rules would let through.
  if (f.statement.trim().length < 10) found.push(said("statement"));
  if (f.falsifier.trim().length < 10) found.push(said("falsifier"));
  if (!f.eventType.trim()) found.push(said("event_type"));
  if (!f.handle.trim()) found.push(said("registered_by"));
  return found.filter((p, i) => found.findIndex((q) => q.field === p.field && q.text === p.text) === i);
}

export function pullRequestUrl(repo: string, id: string, yamlText: string): string {
  const q = new URLSearchParams({ filename: `${id}.yaml`, value: yamlText });
  return `https://github.com/${repo}/new/main/claims?${q.toString()}`;
}
