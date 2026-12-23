import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { applyTheme } from "./design/theme";
import type { SiteData } from "./generated/site";
import { loadSite } from "./lib/data";
import { BASE, fromOldLink } from "./lib/site";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource-variable/newsreader/opsz.css";
import "./index.css";

// Set the colors before the first render so there is no flash of unstyled content.
applyTheme();

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing from index.html");

/** Send an address from before the site had real ones ("#/claims/x") to the page's real address. */
function followOldLink(): boolean {
  const target = fromOldLink(window.location.hash);
  if (target === null) return false;
  window.location.replace(target);
  return true;
}
window.addEventListener("hashchange", followOldLink);

if (!followOldLink()) {
  // The static host adds a trailing slash; the app's own links have none.
  const { pathname, search, hash } = window.location;
  if (pathname.length > BASE.length && pathname.endsWith("/")) {
    window.history.replaceState(window.history.state, "", pathname.slice(0, -1) + search + hash);
  }
  const start = (initial?: SiteData) =>
    createRoot(root).render(
      <StrictMode>
        <App initial={initial} />
      </StrictMode>,
    );
  // A page file already shows its answer in words. Keep it on screen until the data is here.
  if (root.hasChildNodes()) loadSite().then(start, () => start());
  else start();
}
