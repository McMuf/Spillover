import { useEffect, useState } from "react";
import type { Report, ReportRef, SiteClaim } from "../generated/site";
import { countedRows, shortDate } from "./card";
import type { CiteInput } from "./cite";
import { claimStat, intervalText, STATUS_LABEL } from "./format";
import { isSize, ordinaryScore } from "./moments";
import { shortHeadline, shortName, whatWeTest, windowWords } from "./plain";
import { luckText, SCORE_LABEL } from "./score";
import { asset, pageUrl } from "./site";

/**
 * A claim's report: the same nine sections every time, in the same order, put together by fixed rules from a
 * saved report's numbers. The page and the Markdown copy are both drawn from this, so they cannot differ.
 */

export type Inline = string | { text: string; href: string };
export type Block =
  | { kind: "text"; body: Inline[]; strong?: boolean }
  | { kind: "list"; items: Inline[][] }
  | { kind: "table"; label: string; head: string[]; rows: string[][] }
  | { kind: "code"; code: string }
  /** Many short facts, set in columns. */
  | { kind: "facts"; label: string; items: string[] };
export interface Section {
  title: string;
  blocks: Block[];
}

const p = (...body: Inline[]): Block => ({ kind: "text", body });
const NO = "n/a";

/** A claim is being tested, so its title never states it as a fact. */
export const reportTitle = (item: SiteClaim): string => (item.claim.event_type === "RANDOM_DATE" ? shortHeadline(item) : `Testing: ${shortHeadline(item)}`);

export const reportPath = (id: string, name?: string): string => `claims/${id}/report${name ? `/${name}` : ""}`;
const events = (n: number) => `${n} ${n === 1 ? "event" : "events"}`;

/** How far the test has got, in the words every citation carries. */
export function progressText(r: { status: SiteClaim["status"]; counted: number; needed: number; superseded_by?: string | null }): string {
  if (r.status === "Draft") return "draft, not registered yet";
  if (r.counted >= r.needed) return `finished, ${STATUS_LABEL[r.status].toLowerCase()} after ${events(r.needed)}`;
  if (r.superseded_by) return `stopped at ${r.counted} of ${events(r.needed)}, replaced by a newer version`;
  return `in progress, ${r.counted} of ${events(r.needed)}`;
}

/** The same, from the claim itself, for one that has no report. */
export const claimProgress = (item: SiteClaim): string => progressText({ status: item.status, counted: countedRows(item).length, needed: item.claim.success.min_forward_events, superseded_by: item.superseded_by });

/** How many went as claimed, never without what ordinary days would give. */
function countText(r: Report, item: SiteClaim): string {
  const went = `${r.hits} of ${r.counted} went as claimed`;
  if (!isSize(item)) return `${went}. For claims about direction we do not know how often ordinary days do the same, so the count alone says little.`;
  return r.counted === 1 ? `${went}. An ordinary day would do that about half the time.` : `${went}. Ordinary days would give ${ordinaryScore(r.counted)}.`;
}

const MEANING: Record<Report["status"], string> = {
  Proposed: "",
  Supported: "The whole 95% range is on the side the claim named, and that held after allowing for the other finished claims.",
  "Not supported": "The whole 95% range is on the opposite side from the one the claim named.",
  Inconclusive: "The events cannot tell the claim from chance. That is not the same as the claim being false.",
};

function outcome(r: Report, item: SiteClaim): Block[] {
  const done = r.counted >= r.needed;
  const out: Block[] = [];
  if (r.superseded_by && !done) out.push({ kind: "text", strong: true, body: [`Stopped at ${r.counted} of ${events(r.needed)}.`] }, p("A newer version replaced this claim: ", { text: r.superseded_by, href: `claims/${r.superseded_by}` }, "."));
  else if (!done) out.push({ kind: "text", strong: true, body: [`In progress: ${r.counted} of ${events(r.needed)}.`] }, p(`There is no result yet. The test gives one only when all ${r.needed} are in.`));
  else out.push({ kind: "text", strong: true, body: [`${STATUS_LABEL[r.status]}.`] }, p(MEANING[r.status]));
  if (r.counted > 0) out.push(p(countText(r, item)));
  if (r.result && r.called_it !== null && r.busted !== null && r.luck !== null)
    out.push(p(`Simple score: ${SCORE_LABEL[r.result]}. ${luckText({ needed: r.needed, counted: r.counted, hits: r.hits, called_it: r.called_it, busted: r.busted, luck: r.luck, result: r.result })} The score is not proof.`));
  return out;
}

const LEFT_OUT: Record<NonNullable<Report["events"][number]["left_out"]>, string> = {
  other_news: "No: other scheduled news in the same days",
  same_days: "No: same days as an earlier event",
  after_sample: "No: came after the last one needed",
};

const time = (iso: string) => `${shortDate(iso.slice(0, 10))}, ${iso.slice(11, 16)} UTC`;
const pValue = (x: number | null) => (x === null ? NO : x < 0.001 ? "below 0.001" : x.toFixed(3));

export interface ReportPlace {
  /** The repository on GitHub, "owner/name". */
  repo: string;
  /** The commit the numbers were made from: the report's own, or the site's while none is saved. */
  commit: string;
  /** The saved report's address part, or null. */
  name: string | null;
}

export function reportSections(r: Report, item: SiteClaim, at: ReportPlace): Section[] {
  const c = item.claim;
  const name = shortName(c.instrument.symbol);
  const size = isSize(item);
  const beyond = c.baseline === "factor_only";
  const hub = `https://github.com/${at.repo}`;
  const h = r.history;
  const stat = (v: number | null) => claimStat(c.measure, v).text;
  const prices = r.sources.some((s) => s.what === "prices");
  const placebo = c.event_type === "RANDOM_DATE";

  return [
    {
      title: "The claim",
      blocks: [
        { kind: "text", strong: true, body: [r.statement] },
        p(whatWeTest(item)),
        p(`What would prove it wrong: ${c.falsifier.replace(/\s+/g, " ").trim()}`),
        p(`Written by ${r.registered_by}. Claim id ${r.claim_id}.`),
      ],
    },
    { title: r.counted >= r.needed ? "The outcome" : "The outcome so far", blocks: outcome(r, item) },
    {
      title: "When it was locked",
      blocks: [
        p(`Locked on ${time(r.registered_at)}. It has not changed since. `, { text: "See the file's history", href: `${hub}/commits/main/claims/${r.claim_id}.yaml` }, "."),
        p("Each prediction is saved before its result is in, and its fingerprint is recorded in the Bitcoin blockchain, which nobody can back-date. ", { text: "Check the proofs", href: `claims/${r.claim_id}#verify` }, "."),
      ],
    },
    {
      title: "How it is tested",
      blocks: [
        size
          ? p(`For each event we measure how far ${name} moved over ${windowWords(c.window.end)}${beyond ? ", after taking out what the wider market explains" : ""}. We then rank that among ordinary stretches of the same length in the months before. A normal day sits in the middle, at 50%.`)
          : p(`For each event we add up how ${name} moved over ${windowWords(c.window.end)}, and take away ${beyond ? "what the wider market explains" : "what it does on an average day"}. A normal day sits at zero.`),
        p("An event is left out when other scheduled news falls in the same days, or when there is too little history before it to say what normal looks like."),
        p(`The result rests on exactly the first ${r.needed} events that count. Later ones are shown but never counted, so nobody can stop at a good moment.`),
        p(`A result is clear only when the whole 95% range is on one side of a normal day, and still is after allowing for every other finished claim. Rules version ${r.rules_version}. `, { text: "Read the full method", href: `${hub}/blob/main/docs/methodology.md` }, "."),
      ],
    },
    {
      title: "Where the data comes from",
      blocks: [
        ...(r.sources.length ? [{ kind: "list", items: r.sources.map((s): Inline[] => [s.what === "prices" ? "Prices: " : "Event dates: ", { text: s.name, href: s.url }, `, ${s.owner}`]) } as Block] : []),
        ...(prices || !r.sources.length ? [] : [p(`There is no price source for ${name} yet, so its events cannot be graded.`)]),
        p(r.data_synthetic ? "These numbers come from demo data, not real markets." : `Prices up to ${shortDate(r.data_as_of)}. Only results worked out from them are published, never the prices.`),
      ],
    },
    {
      title: "Every event",
      blocks: r.events.length
        ? [
            {
              kind: "table",
              label: "Every event since the claim was locked",
              head: ["Date", "Result", "As claimed", "Counted"],
              rows: r.events.map((e) => [shortDate(e.date), e.hit === null ? "No result yet" : stat(e.value), e.hit === null ? NO : e.hit ? "Yes" : "No", e.counted ? "Yes" : e.left_out ? LEFT_OUT[e.left_out] : "No result to count"]),
            },
            p("Events still to come are not listed."),
          ]
        : [p("None yet. Only events after the claim was locked are listed here.")],
    },
    {
      title: "Full statistics",
      blocks: [
        {
          kind: "table",
          label: "The test on new events, beside the same test on past ones",
          head: ["", "New events", "Past events"],
          rows: [
            ["Events counted", String(r.counted), h ? String(h.n_effective) : NO],
            ["Average", stat(r.mean), h ? stat(h.mean) : NO],
            ["95% range", intervalText(r.ci_lo, r.ci_hi, c.measure), h ? intervalText(h.ci_lo, h.ci_hi, c.measure) : NO],
            ["p-value", pValue(r.ci_lo === null ? null : r.p_value), h ? pValue(h.p_value) : NO],
            ["Adjusted for other claims", pValue(r.q_value), NO],
          ],
        },
        p(size ? "On a normal day the average is 50%." : "On a normal day the average is zero."),
        ...(h
          ? [
              p(`Only the new events decide the claim. The past column covers every event in our price record, new ones included: ${h.n_matched} found, ${h.n_no_history} left out for too little history, ${h.n_scheduled_overlap} for other scheduled news in the same days, and ${h.n_overlap_collapsed} for overlapping an earlier one.`),
              { kind: "facts", label: "Each past event used", items: h.events.map(([d, v]) => `${shortDate(d)}: ${claimStat(c.measure, v).value}`) } as Block,
            ]
          : [p("There is no past record to compare with.")]),
      ],
    },
    {
      title: "What this cannot tell you",
      blocks: [
        {
          kind: "list",
          items: [
            ["This shows what happened around the news, not that the news caused it."],
            [`${r.needed} events is a small number. A real but small difference can be missed, and luck can look like a pattern.`],
            ["Whoever wrote the claim could see the past, so past events are not a fair test of it."],
            ...(c.versions_previewed ? [[`${c.versions_previewed === 1 ? "One version" : `${c.versions_previewed} versions`} of this idea ${c.versions_previewed === 1 ? "was" : "were"} checked against history first. The more someone tries, the easier it is to find one that fits by luck.`]] : []),
            ...(placebo ? [["This is a control. Random days should show nothing, so a clear result here would point to a fault in the method."]] : []),
            ["This is research, not investment advice."],
          ],
        },
      ],
    },
    {
      title: "How to reproduce it",
      blocks: [
        p("With git, make and Python 3.12 or later, these commands check every hash and work the results out again:"),
        {
          kind: "code",
          code: [
            `git clone ${hub}`,
            `cd ${at.repo.split("/")[1]}`,
            `git checkout ${at.commit}`,
            "make setup",
            "uv run spillover verify-ledger",
            "uv run spillover verify-outcomes",
            "uv run spillover scoreboard",
          ].join("\n"),
        },
        ...(prices ? [p("For the past events you also need prices, with a free FRED key in FRED_API_KEY. Prices fetched later include later events."), { kind: "code", code: `uv run spillover ingest --config data/sources.ci.toml\nuv run spillover test-claim claims/${r.claim_id}.yaml --data data/cache` } as Block] : []),
        ...(at.name ? [p("The numbers on this page are kept in ", { text: "this file", href: `${hub}/blob/main/reports/${r.claim_id}/${at.name}.json` }, `. Its fingerprint (SHA-256) is ${r.sha256}.`)] : []),
      ],
    },
  ];
}

/** One paragraph that can stand on its own in a paper or a post. */
export function summaryText(r: Report, item: SiteClaim): string {
  const done = r.counted >= r.needed;
  const state = done ? `The test is finished: ${STATUS_LABEL[r.status].toLowerCase()}.` : r.superseded_by ? `A newer version replaced it after ${r.counted} of ${events(r.needed)}, so it has no result.` : `The test is in progress, with ${r.counted} of ${events(r.needed)} in, so there is no result yet.`;
  return [
    `Spillover is an open record of claims about news and markets, each locked before its results come in. This one was locked on ${shortDate(r.registered_at.slice(0, 10))}: “${r.statement}”`,
    state,
    ...(r.counted > 0 ? [countText(r, item)] : []),
    "This shows what happened around the news, not that the news caused it.",
  ].join(" ");
}

const cell = (s: string) => s.replaceAll("|", "\\|");
/** The whole report as Markdown. `link` turns an address inside the site into a full one. */
export function reportMarkdown(title: string, about: string, sections: Section[], cited: string, link: (path: string) => string): string {
  const inline = (body: Inline[]) => body.map((x) => (typeof x === "string" ? x : `[${x.text}](${x.href.startsWith("https://") ? x.href : link(x.href)})`)).join("");
  const block = (b: Block): string => {
    if (b.kind === "text") return b.strong ? `**${inline(b.body)}**` : inline(b.body);
    if (b.kind === "list") return b.items.map((i) => `- ${inline(i)}`).join("\n");
    if (b.kind === "code") return `\`\`\`sh\n${b.code}\n\`\`\``;
    if (b.kind === "facts") return `${b.label}: ${b.items.join("; ")}.`;
    return [b.head, b.head.map(() => "---"), ...b.rows].map((r) => `| ${r.map(cell).join(" | ")} |`).join("\n");
  };
  return [`# ${title}`, about, ...sections.flatMap((s) => [`## ${s.title}`, ...s.blocks.map(block)]), "## Cite this report", cited].join("\n\n") + "\n";
}

/** "Saved 24 Dec 2026", and which one it was if that day had several. */
export function savedText(ref: Pick<ReportRef, "name" | "date">): string {
  const nth = ref.name.slice(11);
  return `Saved ${shortDate(ref.date)}${nth ? ` (no. ${nth} that day)` : ""}`;
}

/** Which report someone is looking at: a saved one by its name, the unsaved one, or none at all. */
export type Loaded = { phase: "loading" } | { phase: "failed" } | { phase: "none" } | { phase: "ready"; report: Report; name: string | null };

/** The report saved under `name`, or the newest one, or the numbers as they are now if none is saved. */
export function useReport(item: SiteClaim, name: string | undefined): Loaded {
  const id = item.claim.id;
  const wanted = name ?? item.reports[0]?.name;
  const known = wanted !== undefined && item.reports.some((r) => r.name === wanted);
  const [got, setGot] = useState<{ key: string; report: Report | null } | null>(null);
  const key = `${id}/${wanted}`;
  useEffect(() => {
    if (!known) return;
    let live = true;
    void fetch(asset(`data/reports/${key}.json`))
      .then(async (res) => (res.ok ? ((await res.json()) as Report) : null))
      .catch(() => null)
      .then((report) => live && setGot({ key, report: report?.claim_id === id ? report : null }));
    return () => {
      live = false;
    };
  }, [known, key, id]);
  if (wanted === undefined) return item.unsaved_report ? { phase: "ready", report: item.unsaved_report, name: null } : { phase: "none" };
  if (!known) return { phase: "none" };
  if (got?.key !== key) return { phase: "loading" };
  return got.report ? { phase: "ready", report: got.report, name: wanted } : { phase: "failed" };
}

/** What a citation needs. `saved` is the report it leads to; `report` its numbers, when they have loaded. */
export function citeInput(item: SiteClaim, repo: string, saved: ReportRef | null, report: Report | null, now = new Date()): CiteInput {
  const c = item.claim;
  const hub = `https://github.com/${repo}`;
  return {
    id: c.id,
    title: reportTitle(item),
    author: c.registered_by,
    progress: report ? progressText(report) : saved ? progressText({ ...saved, superseded_by: item.superseded_by }) : claimProgress(item),
    date: saved?.date ?? null,
    read: now.toISOString().slice(0, 10),
    url: pageUrl(saved ? reportPath(c.id, saved.name) : `claims/${c.id}`),
    source: report ? `${hub}/tree/${report.commit}` : hub,
  };
}
