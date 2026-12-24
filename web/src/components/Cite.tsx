import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import { Link } from "react-router-dom";
import type { SiteClaim } from "../generated/site";
import { citation, citationHtml, citeRich, FILE_ENDING, STYLES, type Style } from "../lib/cite";
import { copyWords, saveFile } from "../lib/copy";
import { citeInput, progressText, reportMarkdown, reportPath, reportSections, reportTitle, savedText, summaryText, useReport } from "../lib/report";
import { pageUrl } from "../lib/site";
import { Icon } from "./Icon";
import { PillButton, Segmented } from "./ui";

const WHAT = [
  { value: "citation", label: "Citation" },
  { value: "summary", label: "Summary" },
  { value: "report", label: "Full report" },
] as const;
type What = (typeof WHAT)[number]["value"];

const paragraph = (s: string) => `<p>${s}</p>`;
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Inside the panel, so a report's file is fetched only once someone opens it. */
function Panel({ item, repo, name }: { item: SiteClaim; repo: string; name?: string }) {
  const [style, setStyle] = useState<Style>("apa");
  const [what, setWhat] = useState<What>("citation");
  const [said, setSaid] = useState("");
  const loaded = useReport(item, name);
  const report = loaded.phase === "ready" ? loaded.report : null;
  const saved = item.reports.find((r) => r.name === (name ?? item.reports[0]?.name)) ?? null;
  const input = citeInput(item, repo, saved, report);
  const cited = citation(style, input);
  const html = citationHtml(style, input);
  const picked = report ? what : "citation";
  const file = FILE_ENDING[style];
  const summary = report ? summaryText(report, item) : "";

  const copy = async () => {
    let done: boolean;
    if (picked === "report" && report) {
      const about = `${saved ? savedText(saved) : "Not saved yet"}. ${progressText(report)}. ${input.url}`;
      const place = { repo, commit: report.commit, name: saved?.name ?? null };
      done = await copyWords(reportMarkdown(reportTitle(item), about, reportSections(report, item, place), file ? `\`\`\`\n${cited}\n\`\`\`` : cited, pageUrl));
    } else if (picked === "summary") done = await copyWords(`${summary}\n\n${cited}`, html && paragraph(escape(summary)) + paragraph(html));
    else done = await copyWords(cited, html);
    setSaid(done ? "Copied" : "");
    if (done) setTimeout(() => setSaid(""), 2000);
  };
  const change = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setSaid("");
  };

  if (loaded.phase === "loading") return <p role="status" className="py-10 text-sm text-muted">Loading…</p>;
  return (
    <>
      <div role="group" aria-label="Citation style" className="-mx-5 mt-5 flex gap-1.5 overflow-x-auto px-5 no-scrollbar md:-mx-7 md:px-7">
        {STYLES.map((s) => (
          <PillButton key={s.id} active={style === s.id} onClick={() => change(setStyle)(s.id)}>
            {s.label}
          </PillButton>
        ))}
      </div>

      <div data-testid="citation" tabIndex={0} role="region" aria-label="What will be copied" className="mt-4 max-h-[38dvh] overflow-y-auto rounded-xl bg-bg p-4 text-[15px] leading-relaxed">
        {picked === "summary" && <p className="mb-3">{summary}</p>}
        {picked === "report" && <p className="mb-3 text-muted">The whole report as Markdown, ending with this citation:</p>}
        {style === "bibtex" || style === "ris" ? (
          <pre className="whitespace-pre-wrap break-words font-mono text-[13px]">{cited}</pre>
        ) : (
          <p className="[overflow-wrap:anywhere]">
            {citeRich(style, input).map((r, i) => (r.italic ? <i key={i}>{r.text}</i> : r.text))}
          </p>
        )}
      </div>

      {report && (
        <div className="mt-4">
          <Segmented label="What to copy" value={what} options={WHAT} onChange={change(setWhat)} />
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void copy()} className="inline-flex items-center gap-2 bg-pop px-5 py-2.5 text-sm font-semibold text-on-pop hover:brightness-110">
          <Icon name="copy" size={14} />
          {said || "Copy"}
        </button>
        {file && picked === "citation" && (
          <button type="button" onClick={() => saveFile(`${item.claim.id}.${file}`, `${cited}\n`)} className="bg-surface-alt px-5 py-2.5 text-sm font-medium hover:bg-line">
            Save as .{file}
          </button>
        )}
        <span role="status" className="sr-only">
          {said}
        </span>
      </div>

      <p className="mt-5 text-[13px] leading-relaxed text-muted">
        {saved ? (
          <>
            The link leads to the{" "}
            <Link to={`/${reportPath(item.claim.id, saved.name)}`} className="underline hover:text-fg">
              report of {savedText(saved).replace("Saved ", "")}
            </Link>
            , which never changes.
          </>
        ) : item.status === "Draft" ? (
          "This claim is still a draft, so it can change."
        ) : (
          "No report of this claim has been saved yet, so the link leads to its live page and the citation says when you read it."
        )}
        {loaded.phase === "failed" && " The report itself could not be loaded, so only the citation can be copied."}
      </p>
    </>
  );
}

/** "Cite": opens a panel with the citation in five styles. `name` is a saved report; without it, the newest. */
export function Cite({ item, repo, name, className }: { item: SiteClaim; repo: string; name?: string; className: string }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger className={className}>Cite</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] overflow-y-auto rounded-t-[20px] bg-surface p-5 md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:w-[620px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[20px] md:p-7">
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="display text-[28px] leading-tight">Cite this claim</Dialog.Title>
            <Dialog.Close className="-mr-2 px-2 py-1 text-sm text-muted hover:text-fg">Close</Dialog.Close>
          </div>
          <Panel item={item} repo={repo} name={name} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
