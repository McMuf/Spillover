import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { ClaimCards } from "../components/ClaimCard";
import { HonestLine } from "../components/HonestLine";
import { PageHead } from "../components/Plate";
import { Ready } from "../components/Ready";
import { SearchField } from "../components/SearchField";
import { PillButton } from "../components/ui";
import type { SiteData } from "../generated/site";
import { browse, CONTROL } from "../lib/browse";

const ANY: Record<string, string> = { way: "Any direction", direction: "Any direction", stage: "Any stage" };

/** The filters in the address right now. The page redraws a moment after the address changes, so a quick second change must not start from the old ones. */
const asked = () => new URLSearchParams(window.location.search);

/** Every claim being tested, by topic. The filters live in the address, so a view can be shared or bookmarked. */
function BrowseBody({ site }: { site: SiteData }) {
  const [params, setParams] = useSearchParams();
  const view = useMemo(() => browse(site, params), [site, params]);
  const query = params.get("q") ?? "";
  const set = (key: string, value: string | null) => {
    const next = asked();
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const clear = () => setParams(view.control && params.get("control") ? { control: "1" } : {}, { replace: true });

  return (
    <>
      <PageHead title="Browse claims" art="river">
        <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-muted">
          What markets should do after a kind of news. Each claim was locked before the events that test it, so nobody can change it afterwards.
        </p>
      </PageHead>

      <div className="mt-8 lg:hidden">
        <SearchField />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 lg:mt-8">
        {view.filters.map((f) => (
          <label key={f.key} className="min-w-0">
            <span className="sr-only">{f.label}</span>
            <select value={params.get(f.key) ?? ""} onChange={(e) => set(f.key, e.target.value)} className={`pick max-w-full py-2 pl-4 text-sm font-medium ${params.get(f.key) ? "!bg-accent-soft text-accent" : "text-fg"}`}>
              <option value="">{ANY[f.key] ?? `All ${f.label.toLowerCase()}s`}</option>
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
        {query && (
          <PillButton active={false} onClick={() => set("q", null)} icon="close" label={`Clear search for ${query}`}>
            “{query}”
          </PillButton>
        )}
        {view.filtered && (
          <button type="button" onClick={clear} className="px-2 py-1 text-sm font-medium text-accent hover:underline">
            Clear filters
          </button>
        )}
        <p className="ml-auto text-sm text-muted" role="status">
          {view.filtered ? `${view.shown} of ${view.total} claims` : `${view.total} claims`}
        </p>
      </div>

      {view.groups.map((g) => (
        <section key={g.topic} aria-labelledby={`topic-${g.topic.replace(/\W+/g, "-")}`} className="mt-12">
          <h2 id={`topic-${g.topic.replace(/\W+/g, "-")}`} className="display text-[28px] leading-tight">
            {g.topic}
          </h2>
          <p className="mb-5 mt-1 text-[15px] text-muted">{g.line}</p>
          <ClaimCards items={g.claims} site={site} />
        </section>
      ))}
      {view.shown === 0 && <p className="mt-10 text-muted">No claims match. Try clearing the filters.</p>}
      <HonestLine className="mt-6" />

      {view.controls > 0 && (
        <div className="lift mt-12 flex items-start gap-4 p-5">
          <div className="min-w-0 flex-1 text-sm">
            <p id="control-name" className="font-medium">
              Show control tests
            </p>
            <p id="control-why" className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted">
              These use random days, when nothing should show up. They check that our method does not find patterns that are not there.
            </p>
          </div>
          <button
            id="control"
            type="button"
            role="switch"
            aria-checked={view.control}
            aria-labelledby="control-name"
            aria-describedby="control-why"
            onClick={() => {
              const next = asked();
              next.delete("control");
              if (!view.control) next.set("control", "1");
              else if (next.get("topic") === CONTROL) next.delete("topic");
              setParams(next, { replace: true });
            }}
            className={`flex h-7 w-12 shrink-0 items-center px-1 ${view.control ? "justify-end bg-pop" : "bg-line"}`}
          >
            <span aria-hidden="true" className={`h-5 w-5 rounded-full ${view.control ? "bg-on-pop" : "bg-muted"}`} />
          </button>
        </div>
      )}
    </>
  );
}

export default function BrowsePage() {
  return <Ready>{(site) => <BrowseBody site={site} />}</Ready>;
}
