import { useParams } from "react-router-dom";
import { ClaimCard } from "../components/ClaimCard";
import { Ready } from "../components/Ready";
import { findClaim } from "../lib/data";
import { pageUrl } from "../lib/site";

/**
 * A compact claim card with no site chrome, meant to be framed on other pages. It is read-only,
 * is the same card the site shows, with the backtest label and the disclaimer, and links back.
 */
export default function EmbedClaim() {
  const { id } = useParams();
  return (
    <main className="min-h-screen bg-bg p-3">
      <Ready>
        {(site) => {
          const item = findClaim(site, id);
          if (!item) return <p className="text-sm text-muted">This claim was not found.</p>;
          return (
            <div data-testid="embed-card" className="mx-auto max-w-2xl">
              <ClaimCard item={item} site={site} level="h1" away={pageUrl(`claims/${item.claim.id}`)} />
              <p className="mt-3 text-[11px] leading-snug text-muted">
                Research, not investment advice. History is a backtest, not forward evidence. This shows what happened around the news, not that the news caused it.{" "}
                <a className="underline" href={pageUrl(`claims/${item.claim.id}`)} target="_blank" rel="noopener noreferrer">
                  View on Spillover
                </a>
              </p>
            </div>
          );
        }}
      </Ready>
    </main>
  );
}
