import { useState } from "react";
import { useLocation } from "react-router-dom";
import type { SiteClaim } from "../generated/site";
import { lockedOn } from "../lib/card";
import { claimHistoryUrl, proofFiles } from "../lib/proof";

const A = "font-semibold underline underline-offset-2";

/**
 * "Locked 21 Nov 2026" with a small Verify button, which explains how anyone can check the date without
 * trusting us, and says exactly what each proof covers. A link ending in #verify opens it.
 */
export function Verify({ item, repo }: { item: SiteClaim; repo: string }) {
  const { hash } = useLocation();
  const [open, setOpen] = useState(hash === "#verify");
  const locked = lockedOn(item);
  if (!locked) return <span className="text-xs text-muted">Draft, not locked yet</span>;
  const proofs = proofFiles(item, repo);
  return (
    <>
      <span className="text-[13px] text-muted">
        Locked {locked}
        <button type="button" aria-expanded={open} aria-controls="verify" onClick={() => setOpen(!open)} className="ml-2 underline underline-offset-2 hover:text-fg">
          Verify
        </button>
      </span>
      <div id="verify" hidden={!open} className="mt-3 w-full max-w-2xl lift p-5 text-sm leading-relaxed md:p-6">
        <h2 className="text-[17px] font-semibold text-fg">Check the dates yourself</h2>
        <p className="mt-1 text-muted">A test only means something if it was set before the results came in. Here is how to check that it was.</p>
        <h3 className="mt-4 font-semibold text-fg">The claim</h3>
        <p className="mt-1 text-muted">
          GitHub keeps every version of the claim&apos;s file and when it changed.{" "}
          <a className={`${A} text-fg`} href={claimHistoryUrl(item, repo)} target="_blank" rel="noopener noreferrer">
            See its history
          </a>
          . This date relies on GitHub&apos;s records.
        </p>
        <h3 className="mt-4 font-semibold text-fg">Its predictions</h3>
        {proofs.length === 0 ? (
          <p className="mt-1 text-muted">None yet. One is saved for each new event before its result is in, and each gets a proof of date that does not rely on us or on GitHub.</p>
        ) : (
          <>
            <p className="mt-1 text-muted">
              Before each result was in, we saved a file saying which market should do what. A fingerprint of that file was recorded in the Bitcoin
              blockchain through OpenTimestamps, a free public service. Nobody can back-date that, including us. We only use it as a clock; no
              coins are involved.
            </p>
            <p className="mt-2 text-muted">
              To check one, download the prediction and its proof, then drop both on{" "}
              <a className={`${A} text-fg`} href="https://opentimestamps.org/" target="_blank" rel="noopener noreferrer">
                opentimestamps.org
              </a>
              .
            </p>
            <ul className="mt-3 max-h-64 overflow-y-auto" tabIndex={0} aria-label="Predictions and their proofs">
              {proofs.map((p) => (
                <li key={p.eventId} className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line py-2">
                  <span className="min-w-[8rem] flex-1">For {p.date}</span>
                  <a className={A} href={p.file} target="_blank" rel="noopener noreferrer">
                    Prediction <span className="sr-only">for {p.date}</span>
                  </a>
                  {p.proof ? (
                    <a className={A} href={p.proof} target="_blank" rel="noopener noreferrer">
                      Proof <span className="sr-only">for {p.date}</span>
                    </a>
                  ) : (
                    <span className="text-muted">Proof on its way</span>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}
