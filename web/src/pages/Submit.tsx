import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { ClaimEditor } from "../components/ClaimEditor";
import { Hunch } from "../components/Hunch";
import { Ready } from "../components/Ready";
import type { SiteData } from "../generated/site";
import { initialForm, useClaimWork } from "../lib/claimWork";
import { clean } from "../lib/hunch";
import { useView } from "../lib/view";

/** One idea, two views of it: a hunch in plain words (Simple) or every field of a claim (Lab). */
function Work({ site, params }: { site: SiteData; params: URLSearchParams }) {
  const { lab } = useView();
  const [, setParams] = useSearchParams();
  const start = useMemo(() => initialForm(site, params), [site, params]);
  // A question someone asked elsewhere on the site, unless the address already says what to test.
  const words = start.form.eventType ? "" : clean(params.get("statement") ?? "");
  const work = useClaimWork(site, start, words);
  // Through the address only: opening the form once is not a wish to see Lab everywhere.
  const openLab = () => {
    setParams((p) => new URLSearchParams([...p, ["view", "lab"]]), { replace: true });
    window.scrollTo(0, 0);
  };
  return lab ? <ClaimEditor site={site} work={work} /> : <Hunch site={site} work={work} start={words} openLab={openLab} />;
}

export default function SubmitPage() {
  const [params] = useSearchParams();
  // Another starting point is another idea, but switching the view is not.
  const from = new URLSearchParams(params);
  from.delete("view");
  const key = from.toString();
  const start = useMemo(() => new URLSearchParams(key), [key]);
  return <Ready>{(site) => <Work key={key} site={site} params={start} />}</Ready>;
}
