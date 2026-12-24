import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { SiteData } from "../generated/site";
import type { ClaimWork } from "../lib/claimWork";
import { suggestedFalsifier } from "../lib/claimGuide";
import { answered, canCompare, DAYS, MARKETS, MAX_WORDS, NEWS, SIDES, type Draft, type Part, type Reading } from "../lib/hunch";
import { canSuggest, draftCode, readHunch, snagCode, suggest } from "../lib/hunchClient";
import { ASK, askInstead, canSettle, chanceFor, DAYS_WORDS, MARKET_WORDS, NEWS_WORDS, SIDE_WORDS, snagWords, versusWords } from "../lib/hunchWords";
import { claimsNear, draftIdea } from "../lib/ideas";
import { shortHeadline } from "../lib/plain";
import { Banner } from "./Banner";
import { ClaimCard } from "./ClaimCard";
import { PastAnswer } from "./PastAnswer";
import { ActionLink } from "./ui";

const EXAMPLES = ["The Nasdaq jumps when inflation comes out", "The dollar falls after the Fed speaks", "Big tech IPOs drag the market down for a week"];
const PRIMARY = "bg-pop px-6 py-2.5 text-[15px] font-medium text-on-pop hover:brightness-110 disabled:opacity-60";
const QUIET = "border border-line px-4 py-2 text-sm hover:bg-surface-alt";

/** One part of the sentence. A dashed line under it means we guessed it. */
function Choice<T extends string | number>({ label, value, options, guessed, after = "", onChange }: { label: string; value: T; after?: string; options: { value: T; text: string }[]; guessed: boolean; onChange: (v: T) => void }) {
  return (
    // Kept with its comma or full stop, so no line can start with one.
    <span className="inline-block max-w-full whitespace-nowrap">
    <select
      aria-label={`${label}${guessed ? " (our guess)" : ""}`}
      value={value}
      onChange={(e) => onChange(options.find((o) => String(o.value) === e.target.value)!.value)}
      className={`word ${guessed ? "border-dashed border-accent" : "border-line"}`}
    >
      {options.map((o) => (
        <option key={String(o.value)} value={o.value}>
          {o.text}
        </option>
      ))}
    </select>
    {after}
    </span>
  );
}

function Sentence({ draft: d, stated, onChange }: { draft: Draft; stated: Part[]; onChange: (d: Draft, part: Part) => void }) {
  const guess = (p: Part) => !stated.includes(p);
  const versus = versusWords(d.side);
  return (
    <p className="text-[23px] leading-[1.7] tracking-[-0.025em] md:text-[30px] md:leading-[1.65]" data-testid="hunch-sentence">
      When{" "}
      <Choice label="Which news" value={d.news} guessed={guess("news")} options={NEWS.map((n) => ({ value: n, text: NEWS_WORDS[n].when }))} onChange={(news) => onChange({ ...d, news }, "news")} after="," />{" "}
      <Choice label="Which market" value={d.market} guessed={guess("market")} options={MARKETS.map((m) => ({ value: m, text: MARKET_WORDS[m].name }))} onChange={(market) => onChange({ ...d, market, versus: d.versus && canCompare(market) }, "market")} />{" "}
      should <Choice label="What happens" value={d.side} guessed={guess("side")} options={SIDES.map((s) => ({ value: s, text: SIDE_WORDS[s].should }))} onChange={(side) => onChange({ ...d, side }, "side")} />{" "}
      {canCompare(d.market) ? (
        <Choice label="Compared with" value={d.versus ? "market" : "own"} guessed={guess("versus")} options={(["own", "market"] as const).map((v) => ({ value: v, text: versus[v] }))} onChange={(v) => onChange({ ...d, versus: v === "market" }, "versus")} />
      ) : (
        versus.own
      )}{" "}
      <Choice label="How long" value={d.days} guessed={guess("days")} options={DAYS.map((n) => ({ value: n, text: DAYS_WORDS[n].within }))} onChange={(days) => onChange({ ...d, days }, "days")} after="." />
    </p>
  );
}

const CHOICES: Record<"news" | "market" | "side", { value: string; text: string }[]> = {
  news: NEWS.map((n) => ({ value: n, text: NEWS_WORDS[n].tab })),
  market: MARKETS.map((m) => ({ value: m, text: MARKET_WORDS[m].tab })),
  side: SIDES.map((s) => ({ value: s, text: SIDE_WORDS[s].tab })),
};

/** A question or two, asked only when the answer changes the test. */
function Ask({ reading, onAnswer }: { reading: Reading; onAnswer: (r: Reading) => void }) {
  const instead = reading.snag !== null;
  const Title = instead ? "h3" : "h2";
  return (
    <section aria-label={instead ? "What we can check instead" : "Before we check"} className="space-y-7">
      {instead && <h2 className="display text-[28px] leading-tight">What we can check instead</h2>}
      {(reading.ask as ("news" | "market" | "side")[]).map((part) => {
        const title = instead ? askInstead(part, reading) : ASK[part];
        return (
        <div key={part}>
          <Title className={instead ? "text-[17px]" : "display text-[28px] leading-tight"}>{title}</Title>
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={title}>
            {CHOICES[part].map((c) => (
              <button key={c.value} type="button" className={QUIET} onClick={() => onAnswer(answered(reading, part, c.value))}>
                {c.text}
              </button>
            ))}
          </div>
        </div>
        );
      })}
    </section>
  );
}

/** Saves an idea for the people who look after the site, and says plainly how it went. */
function Send({ label, busyLabel, done, send, quiet = false }: { quiet?: boolean; label: string; busyLabel: string; done: ReactNode; send: () => Promise<void> }) {
  const [state, setState] = useState<"idle" | "sending" | "done" | "failed">("idle");
  const go = async () => {
    setState("sending");
    try {
      await send();
      setState("done");
    } catch {
      setState("failed");
    }
  };
  return (
    <div aria-live="polite">
      {state === "done" ? (
        <p className="text-[15px]">{done}</p>
      ) : (
        <button type="button" disabled={state === "sending"} onClick={() => void go()} className={quiet ? QUIET : PRIMARY}>
          {state === "sending" ? busyLabel : label}
        </button>
      )}
      {state === "failed" && <p className="mt-2 text-sm">That did not save. Try again in a minute, or use the full form.</p>}
    </div>
  );
}

function Next({ work, draft: d, site, openLab }: { work: ClaimWork; draft: Draft; site: SiteData; openLab: () => void }) {
  const { twin, f, direction, preview, versions } = work;
  if (twin) {
    const size = twin.claim.measure === "abs_excess_return";
    const yes = size ? (d.side === "bigger") === (twin.claim.expected_sign === "positive") : (d.side === "up") === (twin.claim.expected_sign === "positive");
    return (
      <section aria-labelledby="next-h" data-testid="already-tested">
        <h2 id="next-h" className="display text-[28px] leading-tight">
          This is already being tested
        </h2>
        <p className="mb-5 mt-2 text-[15px] leading-relaxed text-muted">Your hunch is the {yes ? "yes" : "no"} side of this claim. New events will settle it either way.</p>
        <ClaimCard item={twin} site={site} />
        <div className="mt-5">
          <ActionLink to={`/claims/${twin.claim.id}`}>Follow this</ActionLink>
        </div>
      </section>
    );
  }
  if (!canSettle(preview)) {
    if (d.days === 1) return null;
    return (
      <section aria-labelledby="next-h">
        <h2 id="next-h" className="display text-[28px] leading-tight">
          A shorter time can be tested
        </h2>
        <p className="mb-4 mt-2 text-[15px] leading-relaxed text-muted">New events would run into the same problem, so this could never get a verdict.</p>
        <button type="button" onClick={() => work.takeDraft({ ...d, days: 1 })} className={PRIMARY}>
          Check the next trading day
        </button>
      </section>
    );
  }
  const near = claimsNear(draftIdea(work.derived, site.taxonomy), site).slice(0, 3);
  const chance = chanceFor(d, preview);
  const name = MARKET_WORDS[d.market].name;
  const wrong = { up: `${name} has not clearly gone up more`, down: `${name} has not clearly gone down more`, bigger: `${name} has not clearly moved more`, same: `${name} has clearly moved more` }[d.side];
  const written = f.falsifier.trim() !== suggestedFalsifier(f.symbol, direction, f.minEvents) ? f.falsifier.trim() : "";
  return (
    <section aria-labelledby="next-h">
      <h2 id="next-h" className="display text-[28px] leading-tight">
        Nobody is testing this yet
      </h2>
      <h3 className="mt-5 text-[15px] font-semibold">What would prove you wrong</h3>
      <p className="mt-1 text-[15px] leading-relaxed text-muted">
        After {f.minEvents} new {NEWS_WORDS[d.news].many}, {wrong} than {d.versus ? "the wider market explains" : "usual"}.
      </p>
      {d.side !== "same" && (
        <details className="fold mt-3">
          <summary className="cursor-pointer text-sm text-muted hover:text-fg">Change the wording</summary>
          <label className="mt-2 block text-sm text-muted">
            The exact wording kept with the claim
            <textarea rows={4} maxLength={400} value={f.falsifier} onChange={(e) => work.set("falsifier", e.target.value)} className="mt-1 w-full border border-line bg-surface px-4 py-3 text-[15px] text-fg" />
          </label>
        </details>
      )}
      {chance && (
        <>
          <h3 className="mt-5 text-[15px] font-semibold">Chance of a clear answer</h3>
          <p className="mt-1 text-[15px] leading-relaxed text-muted">{chance}</p>
        </>
      )}
      <div className="mt-6 flex flex-wrap items-start gap-3">
        {canSuggest() && (
          <Send
            key={draftCode(d)}
            label="Suggest this"
            busyLabel="Saving"
            done="Saved. The people who run Spillover read these when they choose what to test next."
            send={() => suggest({ kind: "idea", what: draftCode(d), versions: Math.max(1, versions), falsifier: written || null })}
          />
        )}
        <button type="button" onClick={openLab} className={canSuggest() ? "border border-line px-5 py-2.5 text-[15px] hover:bg-surface-alt" : PRIMARY}>
          Put it forward yourself
        </button>
      </div>
      <p className="mt-3 text-[13px] leading-relaxed text-muted">
        {canSuggest() && `Suggesting saves the choices above${written ? ", your wording" : ""} and that you looked at ${versions === 1 ? "1 version" : `${versions} versions`}. Not who you are, and not what you typed. `}
        Putting it forward yourself needs a free GitHub account, and the claim carries your name.
      </p>
      {near.length > 0 && (
        <>
          <h3 className="mt-7 text-[15px] font-semibold">Close to yours, and already being tested</h3>
          <ul className="mt-2 space-y-1.5 text-[15px]">
            {near.map((c) => (
              <li key={c.claim.id}>
                <Link className="text-accent hover:underline" to={`/claims/${c.claim.id}`}>
                  {shortHeadline(c)}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

const ALL: Part[] = ["news", "market", "side", "days", "versus"];

/** Simple mode: type a hunch, see it as one testable sentence, and what happened every past time. */
export function Hunch({ site, work, start, openLab }: { site: SiteData; work: ClaimWork; start: string; openLab: () => void }) {
  const { hunch, setHunch, read, setRead } = work;
  const [busy, setBusy] = useState(false);
  const turn = useRef(0);
  const results = useRef<HTMLDivElement>(null);
  const reading = read?.reading ?? null;

  const take = (r: Reading, by: "ai" | "rules") => {
    setRead({ reading: r, by });
    if (r.draft && r.ask.length === 0) work.takeDraft(r.draft);
  };
  const check = async (text: string, move = true) => {
    if (!text.trim()) return;
    const mine = ++turn.current;
    setBusy(true);
    const { reading: r, by } = await readHunch(text);
    if (mine !== turn.current) return; // a newer hunch was sent meanwhile
    setBusy(false);
    take(r, by);
    // On a phone the answer is below the picture. Moving focus also reads it out.
    if (move) requestAnimationFrame(() => results.current?.focus());
  };
  // A link that carries a question opens with it checked, once.
  const started = useRef(false);
  useEffect(() => {
    if (!start || started.current || read) return;
    started.current = true;
    void check(start, false);
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void check(hunch);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void check(hunch);
    }
  };

  const asking = reading !== null && reading.ask.length > 0;
  const lost = reading !== null && reading.snag !== null && reading.draft === null;
  const draft = asking || lost ? null : work.draft;
  const change = (d: Draft, part: Part) => {
    work.takeDraft(d);
    // Their own choice now. The note about the original words has done its job.
    if (read) setRead({ ...read, reading: { ...read.reading, snag: null, stated: [...new Set([...read.reading.stated, part])] } });
  };
  const stated = reading?.stated ?? ALL;
  const snag = reading?.snag ? snagWords(reading) : null;
  // A trend or a single day is no use to us however many people want it.
  const wish = canSuggest() && snag && !["nothing", "once", "trend"].includes(reading!.snag!) && (
      <div className="mt-4">
        <Send
          key={snagCode(reading!)}
          quiet
          label="Ask for this"
          busyLabel="Saving"
          done="Saved. We will know someone wanted it."
          send={() => suggest({ kind: "cannot", what: snagCode(reading!), versions: 1, falsifier: null })}
        />
        <p className="mt-2 text-[13px] text-muted">Saves only what kind of thing it was. Not your words, and not who you are.</p>
      </div>
    );

  return (
    <>
      <Banner title="Test a hunch" art="submit">
        <p className="mb-6 mt-4 max-w-md text-[17px] leading-relaxed text-muted">Say it in your own words. See what happened every past time, next to normal days.</p>
        <form onSubmit={submit} aria-label="Your hunch" className="lift max-w-xl !bg-[#0c0c0c]/92 p-2.5">
          <textarea
            aria-label="Your hunch"
            rows={2}
            maxLength={MAX_WORDS}
            value={hunch}
            onChange={(e) => setHunch(e.target.value)}
            onKeyDown={onKey}
            placeholder="Stocks swing more on jobs report days"
            className="field-sizing-content block max-h-60 min-h-[72px] w-full resize-none !rounded-md bg-transparent px-3 py-2 text-[17px] leading-relaxed text-fg placeholder:text-muted/80"
          />
          <div className="flex items-center justify-between gap-3 pl-3">
            <p className="text-[13px] leading-snug text-muted">Please leave out anything private.</p>
            <button type="submit" disabled={busy} className="h-11 shrink-0 bg-pop px-6 text-[15px] font-medium text-on-pop hover:brightness-110 disabled:opacity-60">
              {busy ? "Reading" : "Check it"}
            </button>
          </div>
        </form>
        <p className="mt-5 flex max-w-xl flex-wrap items-center gap-2 text-sm" role="group" aria-label="Examples">
          {EXAMPLES.map((x) => (
            <button
              key={x}
              type="button"
              className="bg-surface px-3.5 py-1.5 text-left text-[13px] hover:bg-surface-alt"
              onClick={() => {
                setHunch(x);
                void check(x);
              }}
            >
              {x}
            </button>
          ))}
        </p>
      </Banner>

      <div ref={results} tabIndex={-1} className="scroll-mt-24 space-y-10 outline-none" data-testid="hunch-result">
        {snag && (
          <section aria-labelledby="snag-h" data-testid="snag">
            <h2 id="snag-h" className="display text-[28px] leading-tight">
              {snag.title}
            </h2>
            <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">{snag.why}</p>
            {!asking && wish}
          </section>
        )}
        {asking && <Ask reading={reading} onAnswer={(r) => take(r, read!.by)} />}
        {asking && wish}
        {draft && (
          <>
            <section aria-label="Your hunch as a test">
              {snag && <p className="mb-2 text-[15px] text-muted">The closest thing we can check:</p>}
              <Sentence draft={draft} stated={stated} onChange={change} />
              <p className="mt-4 text-[13px] leading-relaxed text-muted">
                {ALL.some((p) => !stated.includes(p) && (p !== "versus" || canCompare(draft.market))) && "A dashed line marks our guess. "}
                Tap any part to change it.
                {read && ` ${read.by === "ai" ? "An AI sorted your words into these parts and saw no numbers." : "Fixed rules sorted your words into these parts."} Every number below comes from the same open code as the rest of the site.`}
              </p>
            </section>
            <div className="grid items-start gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
              <PastAnswer draft={draft} preview={work.preview} site={site} versions={Math.max(1, work.versions)} />
              <Next work={work} draft={draft} site={site} openLab={openLab} />
            </div>
          </>
        )}
        {!draft && !asking && !lost && work.f.eventType && (
          <section aria-labelledby="more-h" data-testid="only-lab">
            <h2 id="more-h" className="display text-[28px] leading-tight">
              This one needs the full form
            </h2>
            <p className="mb-4 mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">It asks something this page has no words for. Everything you entered is still there.</p>
            <button type="button" onClick={openLab} className={PRIMARY}>
              Open the full form
            </button>
          </section>
        )}
        {!draft && !asking && !work.f.eventType && (
          <section aria-labelledby="can-h" className="relative md:min-h-[560px]">
            {/* The only picture down here: a fern, on black, while the page is waiting for a hunch. */}
            <div aria-hidden="true" className="margin-fern pointer-events-none absolute -right-10 -top-14 bottom-0 -z-10 hidden w-[300px] lg:block" />
            <h2 id="can-h" className="display text-[28px] leading-tight">
              What we can check today
            </h2>
            <dl className="mt-4 grid max-w-3xl gap-x-10 gap-y-5 sm:grid-cols-2">
              <div>
                <dt className="text-[13px] text-muted">After this news</dt>
                {NEWS.map((n) => (
                  <dd key={n} className="mt-1.5 text-[17px]">{NEWS_WORDS[n].tab}</dd>
                ))}
              </div>
              <div>
                <dt className="text-[13px] text-muted">What this did</dt>
                {MARKETS.map((m) => (
                  <dd key={m} className="mt-1.5 text-[17px]">{MARKET_WORDS[m].tab}</dd>
                ))}
              </div>
            </dl>
          </section>
        )}
      </div>
    </>
  );
}
