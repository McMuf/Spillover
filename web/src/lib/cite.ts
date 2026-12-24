/**
 * Citations for a claim. Each one names the exact claim, says in its own words how far the test has got,
 * and links to a saved report whose numbers never change (engine/spillover/reports.py). A claim with no
 * saved report yet has no lasting address, so its citation says when the page was read, as every style
 * asks for a page that changes.
 */
export const STYLES = [
  { id: "apa", label: "APA" },
  { id: "mla", label: "MLA" },
  { id: "chicago", label: "Chicago" },
  { id: "bibtex", label: "BibTeX" },
  { id: "ris", label: "RIS" },
] as const;
export type Style = (typeof STYLES)[number]["id"];

export interface CiteInput {
  id: string;
  title: string;
  author: string;
  /** "in progress, 3 of 8 events". Part of every citation, so nobody can quote half a test as a result. */
  progress: string;
  /** The day the report was saved (YYYY-MM-DD), or null when there is no saved report. */
  date: string | null;
  /** Today (YYYY-MM-DD), for a page that has no lasting address. */
  read: string;
  url: string;
  /** Where the code and data behind the numbers are: a repository and a commit in it. */
  source: string;
}

/** Words, some of them in italics. */
export type Rich = { text: string; italic?: boolean }[];

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MLA_MONTHS = ["Jan.", "Feb.", "Mar.", "Apr.", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."];
const parts = (iso: string) => ({ y: iso.slice(0, 4), m: Number(iso.slice(5, 7)) - 1, d: Number(iso.slice(8, 10)) });
const american = (iso: string) => {
  const { y, m, d } = parts(iso);
  return `${MONTHS[m]} ${d}, ${y}`;
};
const mlaDate = (iso: string) => {
  const { y, m, d } = parts(iso);
  return `${d} ${MLA_MONTHS[m]} ${y}`;
};
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A title that asks a question keeps its question mark and takes no full stop after it. */
const stop = (s: string) => (/[?!.]$/.test(s) ? "" : ".");
const bare = (title: string) => title.replace(/\.$/, "");

/** The citation as it is printed, for the three written styles. */
export function citeRich(style: "apa" | "mla" | "chicago", i: CiteInput): Rich {
  const title = bare(i.title);
  if (style === "apa") {
    const when = i.date ? `${parts(i.date).y}, ${MONTHS[parts(i.date).m]} ${parts(i.date).d}` : "n.d.";
    const link = i.date ? i.url : `Retrieved ${american(i.read)}, from ${i.url}`;
    return [{ text: `${i.author}. (${when}). ` }, { text: title, italic: true }, { text: ` (Spillover claim ${i.id}; ${i.progress}). Spillover. ${link}` }];
  }
  if (style === "mla") {
    const tail = i.date ? `${mlaDate(i.date)}, ${i.url}.` : `${i.url}. Accessed ${mlaDate(i.read)}.`;
    return [{ text: `${i.author}. “${title}${stop(title)}” ` }, { text: "Spillover", italic: true }, { text: `, claim ${i.id}, ${i.progress}, ${tail}` }];
  }
  const when = i.date ? american(i.date) : `Accessed ${american(i.read)}`;
  return [{ text: `${i.author}. “${title}${stop(title)}” Spillover claim ${i.id}. ${upper(i.progress)}. ${when}. ${i.url}.` }];
}

/** BibTeX special characters escaped, so titles with $, %, & or _ compile. */
function tex(s: string): string {
  return s.replace(/([\\{}&%$#_])/g, "\\$1").replace(/~/g, "\\textasciitilde{}").replace(/\^/g, "\\textasciicircum{}");
}

function bibtex(i: CiteInput): string {
  const key = `spillover_${i.id}${i.date ? `_${i.date.replaceAll("-", "")}` : ""}`;
  const month = i.date ? MONTHS[parts(i.date).m]!.slice(0, 3).toLowerCase() : null;
  return [
    `@misc{${key},`,
    `  author       = {{${tex(i.author)}}},`,
    `  title        = {{${tex(bare(i.title))}}},`,
    ...(i.date ? [`  year         = {${i.date.slice(0, 4)}},`, `  month        = ${month},`] : [`  year         = {n.d.},`]),
    `  howpublished = {Spillover claim ${tex(i.id)}},`,
    `  note         = {${tex(upper(i.progress))}. Code and data: ${tex(i.source)}},`,
    `  url          = {${i.url}}${i.date ? "" : ","}`,
    ...(i.date ? [] : [`  urldate      = {${i.read}}`]),
    `}`,
  ].join("\n");
}

function ris(i: CiteInput): string {
  const slashes = (iso: string) => iso.replaceAll("-", "/");
  const line = (tag: string, value: string) => `${tag}  - ${value}`;
  return [
    line("TY", "RPRT"),
    line("AU", i.author),
    line("TI", bare(i.title)),
    ...(i.date ? [line("PY", i.date.slice(0, 4)), line("DA", slashes(i.date))] : [line("Y2", slashes(i.read))]),
    line("PB", "Spillover"),
    line("M1", i.id),
    line("N1", `${upper(i.progress)}. Code and data: ${i.source}`),
    line("UR", i.url),
    line("ER", ""),
  ].join("\r\n");
}

export function citation(style: Style, i: CiteInput): string {
  if (style === "bibtex") return bibtex(i);
  if (style === "ris") return ris(i);
  return citeRich(style, i).map((r) => r.text).join("");
}

const html = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** The same words with their italics, for pasting into a document. Null for the two file formats. */
export function citationHtml(style: Style, i: CiteInput): string | null {
  if (style === "bibtex" || style === "ris") return null;
  return citeRich(style, i).map((r) => (r.italic ? `<i>${html(r.text)}</i>` : html(r.text))).join("");
}

/** Reference managers open these two as files. */
export const FILE_ENDING: Partial<Record<Style, string>> = { bibtex: "bib", ris: "ris" };
