import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { ClaimCards } from "../components/ClaimCard";
import { HonestLine } from "../components/HonestLine";
import { Ready } from "../components/Ready";
import { PillButton } from "../components/ui";
import type { SiteData } from "../generated/site";
import { browse, CONTROL } from "../lib/browse";

/** Every claim being tested, by topic. The filters live in the address, so a view can be shared or bookmarked. */
function BrowseBody({ site }: { site: SiteData }) {
  const [params, setParams] = useSearchParams();
  const view = useMemo(() => browse(site, params), [site, params]);
  const query = params.get("q") ?? "";
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const clear = () => setParams(view.control && params.get("control") ? { control: "1" } : {}, { replace: true });

  return (
    <>
      <h1 className="text-3xl font-extrabold tracking-tight">Browse claims</h1>
      <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">
        A claim says what a market should do after a kind of news. Each was locked before the events that test it, so nobody can change it after seeing the result.
      </p>

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {view.filters.map((f) => (
          <label key={f.key} className="text-[13px] font-semibold text-muted">
            {f.label}
            <select value={params.get(f.key) ?? ""} onChange={(e) => set(f.key, e.target.value)} className="mt-1 block w-full border border-line bg-bg px-3 py-2 text-sm font-medium text-fg">
              <option value="">All</option>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
              {/* An address can ask for something no claim matches; say what was asked for. */}
              {params.get(f.key) && !f.options.some((o) => o.value === params.get(f.key)) && <option value={params.get(f.key)!}>{params.get(f.key)}</option>}
            </select>
          </label>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <p className="text-sm text-muted" role="status">
          {view.filtered ? `${view.shown} of ${view.total} claims` : `${view.total} claims`}
        </p>
        {query && (
          <PillButton active={false} onClick={() => set("q", null)} icon="close" label={`Clear search for ${query}`}>
            “{query}”
          </PillButton>
        )}
        {view.filtered && (
          <button type="button" onClick={clear} className="text-sm font-semibold underline underline-offset-2">
            Clear filters
          </button>
        )}
        {view.controls > 0 && (
          <div className="flex w-full items-start gap-2.5 sm:ml-auto sm:w-auto sm:max-w-md">
            <button
              id="control"
              type="button"
              role="switch"
              aria-checked={view.control}
              aria-labelledby="control-name"
              aria-describedby="control-why"
              onClick={() => {
                const next = new URLSearchParams(params);
                next.delete("control");
                if (!view.control) next.set("control", "1");
                else if (next.get("topic") === CONTROL) next.delete("topic");
                setParams(next, { replace: true });
              }}
              className={`btn mt-0.5 flex h-5 w-9 shrink-0 items-center border px-0.5 ${view.control ? "justify-end border-accent bg-accent" : "border-muted"}`}
            >
              <span aria-hidden="true" className={`h-3.5 w-3.5 rounded-full ${view.control ? "bg-on-accent" : "bg-muted"}`} />
            </button>
            <div className="text-sm">
              <p id="control-name" className="font-semibold">
                Show control tests
              </p>
              <p id="control-why" className="text-[13px] leading-snug text-muted">
                These use random days, when nothing should show up. They check that our method does not find patterns that are not there.
              </p>
            </div>
          </div>
        )}
      </div>

      {view.groups.map((g) => (
        <section key={g.topic} aria-labelledby={`topic-${g.topic.replace(/\W+/g, "-")}`} className="mt-10">
          <h2 id={`topic-${g.topic.replace(/\W+/g, "-")}`} className="text-[22px] font-bold tracking-tight">
            {g.topic}
          </h2>
          <p className="mb-4 mt-1 text-[15px] text-muted">{g.line}</p>
          <ClaimCards items={g.claims} site={site} />
        </section>
      ))}
      {view.shown === 0 && <p className="mt-10 text-muted">No claims match. Try clearing the filters.</p>}
      <HonestLine className="mt-8" />
    </>
  );
}

export default function BrowsePage() {
  return <Ready>{(site) => <BrowseBody site={site} />}</Ready>;
}
