import { Fragment } from "react";
import { Link, useParams } from "react-router-dom";
import { Cite } from "../components/Cite";
import { Ready } from "../components/Ready";
import type { SiteClaim } from "../generated/site";
import { citeRich } from "../lib/cite";
import { findClaim } from "../lib/data";
import { citeInput, progressText, reportPath, reportSections, reportTitle, savedText, useReport, type Block, type Inline } from "../lib/report";

const A = "underline underline-offset-2 hover:text-fg";
const QUIET = "bg-surface-alt px-5 py-2.5 text-sm font-medium hover:bg-line";
const TH = "py-2 pr-4 text-left align-bottom font-medium text-muted";
const TD = "py-2 pr-4 align-top";

function Words({ body }: { body: Inline[] }) {
  return body.map((x, i) =>
    typeof x === "string" ? (
      <Fragment key={i}>{x}</Fragment>
    ) : x.href.startsWith("https://") ? (
      <a key={i} className={A} href={x.href} target="_blank" rel="noopener noreferrer">
        {x.text}
      </a>
    ) : (
      <Link key={i} className={A} to={`/${x.href}`}>
        {x.text}
      </Link>
    ),
  );
}

function Piece({ block: b }: { block: Block }) {
  if (b.kind === "text") return <p className={`[overflow-wrap:anywhere] ${b.strong ? "text-lg leading-snug text-fg" : ""}`}><Words body={b.body} /></p>;
  if (b.kind === "list")
    return (
      <ul className="list-disc space-y-1.5 pl-5">
        {b.items.map((x, i) => (
          <li key={i}><Words body={x} /></li>
        ))}
      </ul>
    );
  if (b.kind === "code")
    return (
      <pre tabIndex={0} aria-label="Commands" className="overflow-x-auto rounded-xl bg-surface p-4 font-mono text-[13px] leading-relaxed text-fg print:whitespace-pre-wrap print:break-words">
        {b.code}
      </pre>
    );
  if (b.kind === "facts")
    return (
      <div>
        <h3 className="text-sm font-medium text-fg">{b.label}</h3>
        <ul className="mt-2 columns-2 gap-x-8 text-[13px] md:columns-3 print:columns-5 print:text-[11px]">
          {b.items.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </div>
    );
  return (
    <div tabIndex={0} role="region" aria-label={b.label} className="overflow-x-auto print:overflow-visible">
      <table className="w-full text-sm">
        <caption className="sr-only">{b.label}</caption>
        <thead>
          <tr>
            {b.head.map((h, i) => (h ? <th key={i} scope="col" className={TH}>{h}</th> : <td key={i} />))}
          </tr>
        </thead>
        <tbody className="text-fg">
          {b.rows.map((r, i) => (
            <tr key={i} className="border-t border-line">
              {r.map((x, j) => (j === 0 ? <th key={j} scope="row" className={`${TD} whitespace-nowrap text-left font-normal`}>{x}</th> : <td key={j} className={TD}>{x}</td>))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReportBody({ item, repo, name }: { item: SiteClaim; repo: string; name?: string }) {
  const loaded = useReport(item, name);
  const id = item.claim.id;
  const back = (
    <Link className={A} to={`/claims/${id}`}>
      Back to the claim
    </Link>
  );
  if (loaded.phase === "loading") return <p role="status" className="text-muted">Loading the report…</p>;
  if (loaded.phase === "failed") return <p role="alert">The report could not be loaded. Try again in a moment. {back}.</p>;
  if (loaded.phase === "none")
    return (
      <>
        <h1 className="display text-[40px] leading-tight">{name ? "No such report" : "No report yet"}</h1>
        <p className="mt-4 text-muted">
          {name ? "No report of this claim was saved under that date. " : "This claim is a draft. Its report starts when it is registered. "}
          {name && item.status !== "Draft" ? <Link className={A} to={`/${reportPath(id)}`}>See the newest report</Link> : back}.
        </p>
      </>
    );

  const { report } = loaded;
  const saved = item.reports.find((r) => r.name === loaded.name) ?? null;
  const newest = item.reports[0];
  const old = saved !== null && newest !== undefined && newest.name !== saved.name;
  const state = progressText(report);
  const cited = citeInput(item, repo, saved, report);
  return (
    <article data-testid="report">
      <header>
        <p className="text-sm text-muted">
          {saved ? savedText(saved) : "Not saved yet"}, {state}
        </p>
        <h1 className="display mt-3 text-[36px] leading-[1.08] md:text-[48px] print:text-[30px]">{reportTitle(item).replaceAll("S&P 500", "S&P\u00a0500")}</h1>
        <div className="mt-6 flex flex-wrap items-center gap-2 print:hidden">
          <Cite item={item} repo={repo} name={saved?.name} className="bg-pop px-5 py-2.5 text-sm font-semibold text-on-pop hover:brightness-110" />
          <button type="button" onClick={() => window.print()} className={QUIET}>
            Print or save as PDF
          </button>
          <Link to={`/claims/${id}`} className={`btn ${QUIET}`}>
            Open the claim
          </Link>
        </div>
      </header>

      {old && (
        <p role="note" data-testid="newer-report" className="mt-6 bg-notice-bg px-4 py-3 text-sm text-notice-fg">
          There are newer results.{" "}
          <Link className="font-medium text-fg underline underline-offset-2" to={`/${reportPath(id, newest.name)}`}>
            See the report saved {savedText(newest).replace("Saved ", "")}
          </Link>
          . This one still shows the numbers it had when it was saved.
        </p>
      )}
      {!saved && (
        <p role="note" className="mt-6 bg-notice-bg px-4 py-3 text-sm text-notice-fg">
          These are today&apos;s numbers, and they can still change. The daily check saves a report with a lasting link.
        </p>
      )}

      {reportSections(report, item, { repo, commit: report.commit, name: saved?.name ?? null }).map((s, i) => (
        <section key={s.title} aria-labelledby={`part-${i + 1}`} className="mt-12 print:mt-7">
          <h2 id={`part-${i + 1}`} className="display text-[28px] leading-tight print:text-[20px]">
            {s.title}
          </h2>
          <div className="mt-3 space-y-3 leading-relaxed text-muted">
            {s.blocks.map((b, j) => (
              <Piece key={j} block={b} />
            ))}
          </div>
        </section>
      ))}

      <p className="mt-8 hidden text-sm [overflow-wrap:anywhere] print:block">
        Cite as: {citeRich("apa", cited).map((r, i) => (r.italic ? <i key={i}>{r.text}</i> : r.text))}
      </p>
    </article>
  );
}

/** A claim's report: the newest at claims/<id>/report, and each saved one at its own lasting address. */
export default function ReportPage() {
  const { id, name } = useParams();
  return (
    <Ready>
      {(site) => {
        const item = findClaim(site, id);
        if (!item)
          return (
            <p>
              No claim named <code className="font-mono">{id}</code>. <Link className={A} to="/browse">Back to all claims</Link>.
            </p>
          );
        return <ReportBody key={name ?? ""} item={item} repo={site.meta.repo} name={name} />;
      }}
    </Ready>
  );
}
