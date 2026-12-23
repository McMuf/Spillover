import { Link, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useEffect, useRef } from "react";
import { COUNTER, countView, countVisit } from "../lib/count";
import { useSiteState } from "../lib/data";
import { titleFor } from "../lib/pages";
import { useView } from "../lib/view";
import { BrandMark } from "./BrandMark";
import { DelayedNotice } from "./DelayedNotice";
import { Icon } from "./Icon";
import { VisitTotal } from "./VisitTotal";

/** The whole menu. "under" lists the addresses that belong to a section besides its own. */
const NAV: { to: string; label: string; under?: string }[] = [
  { to: "/", label: "Look it up", under: "/after" },
  { to: "/browse", label: "Browse", under: "/claims" },
  { to: "/news", label: "News", under: "/events" },
  { to: "/method", label: "How it works" },
];

const within = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

function Menu({ pathname, className }: { pathname: string; className: string }) {
  return (
    <nav aria-label="Main" className={`no-scrollbar flex gap-6 overflow-x-auto ${className}`}>
      {NAV.map((n) => {
        const on = (n.to === "/" ? pathname === "/" : within(pathname, n.to)) || (n.under !== undefined && within(pathname, n.under));
        return (
          <Link
            key={n.to}
            to={n.to}
            aria-current={pathname === n.to ? "page" : on ? "true" : undefined}
            className={`shrink-0 whitespace-nowrap border-b-2 py-1.5 text-[15px] font-medium ${on ? "border-fg text-fg" : "border-transparent text-muted hover:text-fg"}`}
          >
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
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
  const wide = ["/", "/browse", "/news", "/questions", "/scoreboard", "/method", "/architecture"].includes(pathname) || pathname.startsWith("/claims/") || pathname.startsWith("/after");
  // Only pages that have a Lab view offer the switch.
  const hasLab = pathname.startsWith("/after");

  // Someone who prefers Lab passes it on when they copy the address.
  const unsaid = hasLab && lab && !params.has("view");
  useEffect(() => {
    if (unsaid) setLab(true);
  }, [unsaid, setLab]);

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
          <Link to="/" className="flex shrink-0 items-center gap-2.5 text-[19px] font-extrabold tracking-tight">
            <BrandMark size={30} />
            Spillover
          </Link>
          <Menu pathname={pathname} className="hidden shrink-0 lg:flex" />
          <div className="hidden max-w-md flex-1 md:block">{search}</div>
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
        {/* Narrower screens: the menu gets its own row, then search. */}
        <div className="px-3 md:px-4 lg:hidden">
          <Menu pathname={pathname} className="-mx-3 px-3 pb-2 md:-mx-4 md:px-4" />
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
