import type { Lookup, Preview, SiteClaim, SiteData } from "../generated/site";
import { cardImage, cardsOf, type CardKind } from "./cards";
import { answer, compareAnswer, compared, lookupPath, question, verdict } from "./lookup";
import { eventHeadline, shortHeadline, whatPastDataSays } from "./plain";
import { scoreLine } from "./moments";
import { claimProgress, progressText, reportPath, savedText } from "./report";

/**
 * Every page that gets its own file at build time, with the title, description and share image a
 * link preview or a search engine shows. All words come from the same fixed rules as the page.
 */
export interface PageMeta {
  /** Address below the site's base, without a leading slash. "" is the home page. */
  path: string;
  title: string;
  description: string;
  /** The words on the page before the app has loaded, and on the share image. */
  heading: string;
  answer: string;
  /** File name of the page's own share image; null uses the site's general one. */
  image: string | null;
  /** Pages meant for frames, not for search engines. */
  hidden?: boolean;
}

const NAME = "Spillover";
const ABOUT =
  "Pick a Fed decision, inflation report or jobs report and a market. See every past time, and whether it moved more than on a normal day. Research, not investment advice.";

const plain = (path: string, heading: string, description: string): PageMeta => ({
  path,
  title: path === "" ? heading : `${heading} | ${NAME}`,
  description,
  heading,
  answer: description,
  image: null,
});

const STATIC: PageMeta[] = [
  { ...plain("", "What usually happens after the news?", ABOUT), title: `${NAME}: what usually happens after the news?` },
  plain("community", "Community", "For people who want to write, check or challenge claims."),
  plain("browse", "Browse claims", "Browse every claim about what a market does after a kind of news, with its record so far."),
  // Old addresses keep a file of their own, so links to them open instead of failing.
  { ...plain("claims", "Browse claims", "This page has moved to Browse claims."), hidden: true },
  { ...plain("explore", "Browse claims", "This page has moved to Browse claims."), hidden: true },
  { ...plain("feed", "News", "This page has moved to News."), hidden: true },
  plain("news", "News", "Recent market headlines, and the events in the public record. Every story links to its source."),
  plain("questions", "Questions", "Open questions about news and markets that could become testable claims."),
  plain("people", "People", "Who wrote the claims, and their track records."),
  plain("label", "Label headlines", "Help check the headline labeler by sorting headlines by hand."),
  plain("scoreboard", "Scoreboard", "Every claim's graded results, including the ones that failed."),
  plain("method", "How it works", "How a claim is written, frozen before the news, and graded by fixed rules."),
  plain("architecture", "Architecture", "How the parts of Spillover fit together."),
  plain("privacy", "Privacy", "What this site keeps about you, and what it does not."),
  { ...plain("you", "Your account", "The sides you took, what you said, and your settings."), hidden: true },
  plain("submit", "Test a hunch", "Type a hunch about news and markets in your own words, and see what happened every past time."),
];

const STATUS: Record<SiteClaim["status"], string> = {
  Draft: "Not registered yet.",
  Proposed: "Being tested on new events; no result yet.",
  Supported: "Strict test: strong evidence for it.",
  "Not supported": "Strict test: strong evidence against it.",
  Inconclusive: "Strict test: not proven yet.",
};

export function claimMeta(item: SiteClaim, previews: Preview[]): PageMeta {
  const heading = `Testing: ${shortHeadline(item)}`;
  const demo = item.backtest?.data_synthetic ? " Demo data, not real markets." : "";
  const answer = `${whatPastDataSays(item, previews).headline}. ${STATUS[item.status]}${demo}`;
  const id = item.claim.id;
  return { path: `claims/${id}`, title: `${heading} | ${NAME}`, description: answer, heading, answer, image: cardImage(id, cardsOf(item, previews)[0]!) };
}

/** Both cards keep an address that never goes away, whichever one the claim's own address shows today. */
export const cardPath = (id: string, kind: CardKind) => `claims/${id}/${kind}`;
export function cardMetas(item: SiteClaim, claim: PageMeta, previews: Preview[]): PageMeta[] {
  return cardsOf(item, previews).map((kind) => {
    const said = kind === "score" ? `${scoreLine(item)}. ${claim.answer}` : claim.answer;
    return { ...claim, path: cardPath(item.claim.id, kind), answer: said, description: said, image: cardImage(item.claim.id, kind), hidden: true };
  });
}

/** A claim's report and every saved one. Only the newest is for search engines; the others are for citations. */
export function reportMetas(item: SiteClaim, claim: PageMeta): PageMeta[] {
  if (item.status === "Draft") return [];
  const page = (path: string, heading: string, answer: string): PageMeta => ({ ...claim, path, heading, answer, description: answer, title: `${heading} | ${NAME}` });
  const heading = `Report. ${claim.heading}`;
  return [
    page(reportPath(item.claim.id), heading, `The full record so far: ${claimProgress(item)}.`),
    ...item.reports.map((r) => ({ ...page(reportPath(item.claim.id, r.name), `${heading}, ${r.name}`, `${savedText(r)}, ${progressText(r)}.`), hidden: true })),
  ];
}

export function lookupMeta(l: Lookup, checked: number, demo: boolean): PageMeta {
  const heading = question(l);
  const words = `${answer(l)} ${verdict(l, checked).label}.${demo ? " Demo data, not real markets." : ""}`;
  return { path: lookupPath(l), title: `${heading} | ${NAME}`, description: words, heading, answer: words, image: `share/${l.report}-${l.market}.png` };
}

function compareMeta(site: SiteData): PageMeta {
  const heading = "Which reports are followed by bigger moves than on a normal day?";
  const words = `${compareAnswer(compared(site.lookups))}${site.meta.data_synthetic ? " Demo data, not real markets." : ""}`;
  return { path: "after", title: `${heading} | ${NAME}`, description: words, heading, answer: words, image: "share/compare.png" };
}

export function sitePages(site: SiteData): PageMeta[] {
  const claims = site.claims.map((c) => claimMeta(c, site.previews));
  return [
    ...STATIC,
    compareMeta(site),
    ...site.lookups.map((l) => lookupMeta(l, site.lookups.length, site.meta.data_synthetic)),
    ...claims,
    ...site.claims.flatMap((c, i) => [...cardMetas(c, claims[i]!, site.previews), ...reportMetas(c, claims[i]!)]),
    ...claims.map((c) => ({ ...c, path: `embed/${c.path}`, hidden: true })),
    ...site.events.map((e) => plain(`events/${e.event_id}`, `${eventHeadline(e)}, ${e.date}`, `What each claim about this kind of news shows for ${e.date}.`)),
  ];
}

/** The browser-tab title for an address inside the site, or the site's name. */
export function titleFor(site: SiteData, pathname: string): string {
  const path = pathname.replace(/^\/|\/$/g, "");
  return sitePages(site).find((p) => p.path === path)?.title ?? NAME;
}
