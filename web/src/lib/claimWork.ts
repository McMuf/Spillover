import { useMemo, useState } from "react";
import type { Preview, SiteClaim, SiteData } from "../generated/site";
import { baselineFor, suggestedId, venueFor, WINDOWS, type Direction } from "./claimGuide";
import { EMPTY_FORM, type ClaimForm } from "./claimForm";
import { problemsIn, toYaml, type Problem } from "./claimYaml";
import type { Draft, Reading } from "./hunch";
import { draftCode } from "./hunchClient";
import { findPreview, fromForm, toForm, whoFor } from "./hunchWords";
import { existingClaim } from "./ideas";
import { eventLabel, shortName } from "./plain";
import { useVersions } from "./versions";

/** Start from the address: a kind of event, or another claim to counter or refine. */
export function initialForm(site: SiteData, params: URLSearchParams): { form: ClaimForm; direction: Direction; from: SiteClaim | null } {
  const answer = params.get("counter") ?? params.get("refine");
  const other = answer ? (site.claims.find((c) => c.claim.id === answer) ?? null) : null;
  if (other) {
    const c = other.claim;
    const counter = params.has("counter");
    const swing = c.measure === "abs_excess_return";
    const up = c.expected_sign === "positive";
    const direction: Direction = swing ? (up ? "swing" : "calm") : up !== counter ? "up" : "down";
    return {
      direction,
      from: other,
      form: {
        ...EMPTY_FORM,
        statement: counter
          ? `Counter to ${c.id}: ${swing ? "the market does not move more than usual after these events" : `when ${eventLabel(c.event_type)}, ${shortName(c.instrument.symbol)} ${direction === "up" ? "rises" : "falls"} instead`}.`
          : "",
        eventType: c.event_type,
        entities: c.trigger_entities.join(", "),
        symbol: c.instrument.symbol,
        venue: c.instrument.venue,
        basket: c.instrument.basket?.join(", ") ?? "",
        factors: c.factors?.join(", ") ?? "",
        windowEnd: c.window.end,
        baseline: c.baseline,
        respondsTo: { claim: c.id, stance: counter ? "counter" : "refine" },
      },
    };
  }
  const t = params.get("eventType") ?? "";
  const symbol = (params.get("symbol") ?? "").toUpperCase().replace(/[^A-Z0-9.]/g, "").slice(0, 12);
  const dir = params.get("direction");
  const windowEnd = WINDOWS.find((w) => w.value === params.get("window"))?.value ?? EMPTY_FORM.windowEnd;
  return {
    direction: dir === "up" || dir === "down" || dir === "swing" ? dir : "down",
    from: null,
    form: {
      ...EMPTY_FORM,
      statement: (params.get("statement") ?? "").slice(0, 600),
      eventType: site.taxonomy.some((e) => e.name === t) ? t : "",
      entities: (params.get("entities") ?? whoFor(t)).replace(/[^A-Za-z0-9., _]/g, "").slice(0, 80),
      symbol,
      venue: symbol ? venueFor(symbol) : EMPTY_FORM.venue,
      baseline: symbol ? baselineFor(symbol) : EMPTY_FORM.baseline,
      windowEnd,
    },
  };
}

export interface ClaimWork {
  f: ClaimForm;
  set: <K extends keyof ClaimForm>(k: K, v: ClaimForm[K]) => void;
  patch: (p: Partial<ClaimForm>) => void;
  direction: Direction;
  setDirection: (d: Direction) => void;
  setId: (id: string) => void;
  /** Replace everything, from an imported file. */
  load: (form: ClaimForm, direction: Direction) => void;
  from: SiteClaim | null;
  /** The form with everything that follows from other choices worked out. This is what gets written to the file. */
  derived: ClaimForm;
  text: string;
  problems: Problem[];
  twin: SiteClaim | null;
  /** The same thing in Simple mode's words, or null when Simple has no words for it. */
  draft: Draft | null;
  takeDraft: (d: Draft) => void;
  preview: Preview | undefined;
  versions: number;
  hunch: string;
  setHunch: (t: string) => void;
  read: { reading: Reading; by: "ai" | "rules" } | null;
  setRead: (r: ClaimWork["read"]) => void;
}

/** One idea being worked on. Simple and Lab are two views of it, so switching between them loses nothing. */
export function useClaimWork(site: SiteData, start: ReturnType<typeof initialForm>, words: string): ClaimWork {
  const [f, setF] = useState<ClaimForm>(start.form);
  const [direction, setWay] = useState<Direction>(start.direction);
  const [doubt, setDoubt] = useState(false);
  const [idEdited, setIdEdited] = useState(false);
  const [hunch, setHunch] = useState(words);
  const [read, setRead] = useState<ClaimWork["read"]>(null);

  const draft = fromForm(f, direction, doubt);
  const preview = draft ? findPreview(site, draft) : undefined;
  const looked = useVersions(draft && preview ? draftCode(draft) : null);
  const versions = Math.max(f.versions ?? 0, draft && preview ? looked : 0);

  const names = f.entities.split(",").map((e) => e.trim());
  const derived: ClaimForm = {
    ...f,
    expectedSign: direction === "down" || direction === "calm" ? "negative" : "positive",
    measure: direction === "swing" || direction === "calm" ? "abs_excess_return" : "abnormal_return",
    id: idEdited ? f.id : suggestedId(f.eventType, f.symbol, direction),
    // A link only makes sense while the market is not itself in the news; outlets only for headlines.
    relation: f.relation && !names.includes(f.symbol) ? f.relation : null,
    reportedBy: site.taxonomy.find((t) => t.name === f.eventType)?.origin === "headlines" ? f.reportedBy : [],
    versions: versions || null,
  };
  const text = toYaml(derived);
  const problems = useMemo(() => problemsIn(derived, text), [text]); // eslint-disable-line react-hooks/exhaustive-deps -- the text holds all of it

  const patch = (p: Partial<ClaimForm>) => setF((x) => ({ ...x, ...p }));
  return {
    f,
    set: (k, v) => setF((x) => ({ ...x, [k]: v })),
    patch,
    direction,
    setDirection: (d) => {
      setWay(d);
      setDoubt(false);
    },
    setId: (id) => {
      setIdEdited(true);
      patch({ id });
    },
    load: (form, d) => {
      setF(form);
      setWay(d);
      setDoubt(false);
      setIdEdited(true);
      setRead(null);
    },
    from: start.from,
    derived,
    text,
    problems,
    twin: existingClaim(derived, site),
    draft,
    takeDraft: (d) => {
      const next = toForm(d, f, direction);
      setF(next.form);
      setWay(next.direction);
      setDoubt(d.side === "same");
    },
    preview,
    versions,
    hunch,
    setHunch,
    read,
    setRead,
  };
}
