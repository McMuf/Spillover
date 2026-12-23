import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useEffect, useRef } from "react";
import type { SiteData } from "../generated/site";
import { COUNTER, countView, countVisit } from "../lib/count";
import { useSiteState } from "../lib/data";
import { titleFor } from "../lib/pages";
import { categoryOf, liveClaims, TOPIC_ICON } from "../lib/plain";
import { useView } from "../lib/view";
import { BrandMark } from "./BrandMark";
import { DelayedNotice } from "./DelayedNotice";
import { Icon, type IconName } from "./Icon";
import { VisitTotal } from "./VisitTotal";

const NAV: { to: string; label: string; end: boolean; icon: IconName }[] = [
  { to: "/", label: "Home", end: true, icon: "home" },
  { to: "/after", label: "Compare", end: false, icon: "scoreboard" },
  { to: "/browse", label: "Browse claims", end: false, icon: "explore" },
  { to: "/news", label: "News", end: false, icon: "news" },
  { to: "/method", label: "How it works", end: false, icon: "method" },
];

/** Topics that have claims, most claims first. */
function topicCounts(site: SiteData): [string, number][] {
  const n = new Map<string, number>();
  for (const c of liveClaims(site)) {
    const t = categoryOf(c.claim.event_type);
    if (t !== "Control test") n.set(t, (n.get(t) ?? 0) + 1);
  }
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function Shell() {
  const state = useSiteState();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const searchRef = useRef<HTMLInputElement>(null);
  const counted = useRef<string | null>(null);
  const { lab, setLab } = useView();

  useEffect(() => {
    window.scrollTo(0, 0); // braces: an effect must not return scrollTo's result
  }, [pathname]);

  useEffect(() => {
    // "/" jumps to search, unless you are already typing somewhere.
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const site = state.phase === "ready" ? state.site : null;
  useEffect(() => {
    if (!site) return;
    document.title = titleFor(site, pathname);
    // Once per page opened: a data refresh on an open page is not another view.
    if (counted.current !== pathname) {
      if (counted.current === null) countVisit();
      counted.current = pathname;
      countView(pathname, document.title);
    }
  }, [site, pathname]);
  const repo = site?.meta.repo ?? "McMuf/Spillover";
  // Listing and claim pages use the full width; reading pages stay at a readable measure.
  const wide = ["/", "/claims", "/browse", "/news", "/questions", "/scoreboard", "/method", "/architecture"].includes(pathname) || pathname.startsWith("/claims/") || pathname.startsWith("/after");
  // Only pages that have a Lab view offer the switch.
  const hasLab = pathname.startsWith("/after");

  // Someone who prefers Lab passes it on when they copy the address.
  const unsaid = hasLab && lab && !params.has("view");
  useEffect(() => {
    if (unsaid) setLab(true);
  }, [unsaid, setLab]);

  const topics = site ? topicCounts(site) : [];
  const search = (
    <label className="relative block w-full">
      <span className="sr-only">Search claims</span>
      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted">
        <Icon name="search" size={17} />
      </span>
      <input
        ref={searchRef}
        type="search"
        value={pathname === "/browse" ? (params.get("q") ?? "") : ""}
        onChange={(e) => {
          const q = e.target.value;
          // On Browse, searching narrows what the filters already show.
          const next = new URLSearchParams(pathname === "/browse" ? params : undefined);
          if (q) next.set("q", q);
          else next.delete("q");
          void navigate({ pathname: "/browse", search: next.toString() }, { replace: pathname === "/browse" });
        }}
        placeholder="Search claims, markets or kinds of news"
        className="w-full bg-surface py-2.5 pl-11 pr-10 text-sm text-fg placeholder:text-muted focus:bg-bg"
      />
      <kbd aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 border border-line px-1.5 text-xs text-muted xl:block">
        /
      </kbd>
    </label>
  );

  return (
    <div className="relative isolate flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-accent focus:px-3 focus:py-1 focus:text-on-accent">
        Skip to content
      </a>

      <header className="sticky top-0 z-40 px-2 pt-2 md:px-4 md:pt-3">
        <div className="sheet mx-auto max-w-[1440px]">
        <div className="flex items-center gap-4 px-3 py-2.5 md:px-4 xl:gap-8">
          <Link to="/" className="flex shrink-0 items-center gap-2.5 text-[19px] font-extrabold tracking-tight xl:w-[208px]">
            <BrandMark size={30} />
            Spillover
          </Link>
          <div className="hidden max-w-xl flex-1 md:block">{search}</div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            {hasLab && (
              <div role="group" aria-label="View" className="btn flex border border-line p-0.5 text-[13px] font-semibold">
                {[false, true].map((on) => (
                  <button
                    key={String(on)}
                    type="button"
                    aria-pressed={lab === on}
                    onClick={() => setLab(on)}
                    className={`px-3 py-1 ${lab === on ? "bg-fg text-bg" : "text-muted hover:text-fg"}`}
                  >
                    {on ? "Lab" : "Simple"}
                  </button>
                ))}
              </div>
            )}
            <Link to="/submit" className="btn inline-flex items-center gap-1.5 whitespace-nowrap bg-pop px-4 py-2 text-sm font-semibold text-on-pop hover:brightness-95">
              <Icon name="submit" size={16} />
              <span className="sm:hidden">Submit</span>
              <span className="hidden sm:inline">Submit a claim</span>
            </Link>
            <a href={`https://github.com/${repo}`} aria-label="Source on GitHub" className={`btn h-9 w-9 place-items-center border border-line text-muted hover:text-fg ${hasLab ? "hidden sm:grid" : "grid"}`}>
              <Icon name="source" size={16} />
            </a>
          </div>
        </div>
        {/* Below the wide layout: the sections as a tab row (swipe on a phone), then search. */}
        <div className="px-3 md:px-4 xl:hidden">
          <nav aria-label="Main" className="no-scrollbar -mx-3 flex gap-6 overflow-x-auto px-3 md:-mx-4 md:px-4">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  `flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 pb-2.5 pt-1 text-[15px] font-medium ${
                    isActive ? "border-fg text-fg" : "border-transparent text-muted hover:text-fg"
                  }`
                }
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="pb-3 pt-1 md:hidden">{search}</div>
        </div>
        </div>
      </header>

      {site && <DelayedNotice jobs={site.meta.jobs} />}

      {site?.meta.data_synthetic && (
        <div role="note" className="mx-auto mt-3 w-[calc(100%-1rem)] max-w-[1440px] bg-notice-bg px-4 py-2 text-center text-xs text-notice-fg md:w-[calc(100%-2rem)]" data-testid="synthetic-banner">
          <strong className="text-fg">Synthetic demo data.</strong> Every number on this site comes from simulated returns, not
          real markets. Live data is not connected yet.
        </div>
      )}

      <div className="mx-auto mt-3 flex w-full max-w-[1440px] flex-1 gap-3 px-2 md:px-4">
        {/* Wide screens: a sidebar with the sections and topics. */}
        <aside aria-label="Sections" className="sheet hidden w-[240px] shrink-0 xl:block">
          <div className="no-scrollbar sticky top-[76px] max-h-[calc(100vh-76px)] overflow-y-auto px-4 py-6">
            <nav aria-label="Main">
              <ul className="space-y-1">
                {NAV.map((n) => (
                  <li key={n.to}>
                    <NavLink
                      to={n.to}
                      end={n.end}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 py-2.5 text-[15px] font-medium ${
                          isActive ? "bg-accent-soft font-semibold text-fg" : "text-muted hover:bg-surface hover:text-fg"
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <span className={isActive ? "text-fg" : ""}>
                            <Icon name={n.icon} size={19} />
                          </span>
                          {n.label}
                        </>
                      )}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
            {topics.length > 0 && (
              <>
                <h2 className="mb-2 mt-6 border-t border-line px-3 pt-5 text-[13px] font-medium text-muted">Topics</h2>
                <ul className="space-y-1">
                  {topics.map(([topic, n]) => (
                    <li key={topic}>
                      <Link
                        to={`/browse?topic=${encodeURIComponent(topic)}`}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-sm text-muted hover:bg-surface hover:text-fg"
                      >
                        <span className="flex items-center gap-3">
                          <span aria-hidden="true" className="grid h-6 w-6 place-items-center bg-accent-soft text-accent">
                            <Icon name={TOPIC_ICON[topic] ?? "layers"} size={13} />
                          </span>
                          {topic}
                        </span>
                        <span className="text-xs">{n}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </aside>

        <main id="main" className="sheet min-w-0 flex-1 px-4 py-8 md:px-6 xl:px-10">
          <div className={`mx-auto w-full ${wide ? "max-w-[1180px]" : "max-w-3xl"}`}>
            <Outlet />
          </div>
        </main>
      </div>

      <footer className="mt-3 py-8 text-xs text-on-backdrop/75">
        <div className="mx-auto max-w-[1440px] space-y-2 px-4 md:px-6">
          <VisitTotal />
          <p>
            <strong className="text-on-backdrop">Research, not investment advice.</strong> Spillover never places trades and holds no
            funds. Nothing here is a recommendation to buy or sell anything.
          </p>
          <p>
            Open source (Apache-2.0 code, CC-BY-4.0 data).{" "}
            <a className="underline hover:text-on-backdrop" href={`https://github.com/${repo}`}>
              Source on GitHub
            </a>
            .{" "}
            <Link className="underline hover:text-on-backdrop" to="/community">
              Community
            </Link>
          </p>
          <p>
            Market data via FRED, Federal Reserve Bank of St. Louis: dollar and yen series from the
            Board of Governors of the Federal Reserve System (public domain). S&amp;P 500 © S&amp;P Dow Jones Indices LLC; Nasdaq Composite © Nasdaq,
            Inc.; used for non-commercial educational research. Only statistics derived from them are shown. Headlines come from the outlets&apos; own public feeds and the{" "}
            <a className="underline hover:text-on-backdrop" href="https://www.gdeltproject.org/" rel="noopener noreferrer">
              GDELT Project
            </a>
            , with each article linked, never copied, and charts are drawn with{" "}
            <a className="underline hover:text-on-backdrop" href="https://www.tradingview.com/" rel="noopener noreferrer">
              TradingView Lightweight Charts
            </a>
            .
          </p>
          <p>
            This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis. By using this
            site you agree to the{" "}
            <a className="underline hover:text-on-backdrop" href="https://fred.stlouisfed.org/docs/api/terms_of_use.html" rel="noopener noreferrer">
              FRED® API Terms of Use
            </a>
            .
          </p>
          {COUNTER && (
            <p>
              Visits are counted without cookies, using GoatCounter. Your browser also remembers whether you have looked something up before,
              so we can count how many people come back. Only the count is sent.
            </p>
          )}
          <p>Build {__COMMIT__}</p>
        </div>
      </footer>
    </div>
  );
}
