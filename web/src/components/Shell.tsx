import { Link, Outlet, useLocation, useSearchParams } from "react-router-dom";
import { useEffect, useRef } from "react";
import dusk from "../assets/art/dusk.webp";
import { useAccount } from "../lib/account";
import { COUNTER, countView, countVisit } from "../lib/count";
import { useSiteState } from "../lib/data";
import { titleFor } from "../lib/pages";
import { useView } from "../lib/view";
import { BrandMark } from "./BrandMark";
import { DelayedNotice } from "./DelayedNotice";
import { Avatar } from "./Avatar";
import { Icon, type IconName } from "./Icon";
import { SearchField } from "./SearchField";
import { VisitTotal } from "./VisitTotal";

/** The whole menu. "under" lists the addresses that belong to a section besides its own. */
const NAV: { to: string; label: string; icon: IconName; under?: string }[] = [
  { to: "/", label: "Look it up", icon: "search", under: "/after" },
  { to: "/browse", label: "Browse", icon: "layers", under: "/claims" },
  { to: "/news", label: "News", icon: "news", under: "/events" },
  { to: "/method", label: "How it works", icon: "method" },
];

const within = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/** The menu: words along the top on wider screens, a tab bar under the thumb on a phone. */
function Menu({ pathname, bar = false }: { pathname: string; bar?: boolean }) {
  return (
    <nav
      aria-label="Main"
      className={bar ? "fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-line bg-bg/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden" : "hidden shrink-0 items-center gap-1 md:flex"}
    >
      {NAV.map((n) => {
        const on = (n.to === "/" ? pathname === "/" : within(pathname, n.to)) || (n.under !== undefined && within(pathname, n.under));
        const look = bar ? "flex flex-col items-center gap-1 pb-2 pt-2.5 text-[11px]" : "rounded-full px-3.5 py-2 text-sm";
        return (
          <Link
            key={n.to}
            to={n.to}
            aria-current={pathname === n.to ? "page" : on ? "true" : undefined}
            className={`whitespace-nowrap font-medium ${look} ${on ? `text-fg ${bar ? "" : "bg-surface-alt"}` : "text-muted hover:text-fg"}`}
          >
            {bar && <Icon name={n.icon} size={21} />}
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
  const [params] = useSearchParams();
  const searchRef = useRef<HTMLInputElement>(null);
  const counted = useRef<string | null>(null);
  const { lab, setLab } = useView();
  const { phase, person } = useAccount();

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
  // Listing and claim pages use the full width; reading pages stay at a readable measure, with a fern beside them.
  const wide = ["/", "/browse", "/news", "/questions", "/scoreboard", "/method", "/architecture", "/you", "/submit"].includes(pathname) || pathname.startsWith("/claims/") || pathname.startsWith("/after");
  // Only pages that have a Lab view offer the switch.
  const hasLab = pathname.startsWith("/after") || pathname === "/submit";

  // Someone who prefers Lab passes it on when they copy the address.
  const unsaid = hasLab && lab && !params.has("view");
  useEffect(() => {
    if (unsaid) setLab(true);
  }, [unsaid, setLab]);

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-full focus:bg-pop focus:px-4 focus:py-2 focus:text-on-pop">
        Skip to content
      </a>

      <div aria-hidden="true" className="ambient pointer-events-none fixed inset-0 -z-10" />

      <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-4 px-4 md:px-6 lg:gap-6">
          <Link to="/" className="flex shrink-0 items-center gap-2.5 display text-[25px]">
            <BrandMark size={30} />
            <span className={hasLab ? "max-[359px]:sr-only" : ""}>Spillover</span>
          </Link>
          <Menu pathname={pathname} />
          <div className="ml-auto flex shrink-0 items-center gap-2.5">
            {hasLab && (
              <div role="group" aria-label="View" className="flex rounded-full bg-surface p-1 text-[13px] font-medium">
                {[false, true].map((on) => (
                  <button key={String(on)} type="button" aria-pressed={lab === on} onClick={() => setLab(on)} className={`px-3 py-1 ${lab === on ? "bg-surface-alt text-fg" : "text-muted hover:text-fg"}`}>
                    {on ? "Lab" : "Simple"}
                  </button>
                ))}
              </div>
            )}
            <div className={`hidden w-52 ${hasLab ? "xl:block" : "lg:block"}`}><SearchField inputRef={searchRef} /></div>
            <Link to="/submit" aria-label="Test a hunch" className={`btn inline-flex h-9 items-center gap-1.5 whitespace-nowrap bg-pop px-2.5 text-sm font-medium text-on-pop hover:brightness-110 ${hasLab ? "lg:px-4" : "sm:px-4"}`}>
              <span className={hasLab ? "lg:hidden" : "sm:hidden"}>
                <Icon name="submit" size={16} />
              </span>
              <span className={hasLab ? "hidden lg:inline" : "hidden sm:inline"}>Test a hunch</span>
            </Link>
            {phase !== "off" && (
              <Link
                to="/you"
                aria-label="Your account"
                title="Your account"
                aria-current={pathname === "/you" ? "page" : undefined}
                className={`rounded-full border ${pathname === "/you" ? "border-fg" : "border-line hover:border-muted"}`}
              >
                <Avatar person={person} size={34} />
              </Link>
            )}
          </div>
        </div>
      </header>

      {site && <DelayedNotice jobs={site.meta.jobs} />}

      {site?.meta.data_synthetic && (
        <p role="note" className="mx-auto mt-4 w-[calc(100%-2rem)] max-w-[1152px] rounded-xl bg-notice-bg px-4 py-2 text-center text-[13px] text-notice-fg" data-testid="synthetic-banner">
          <strong className="font-semibold text-fg">Synthetic demo data.</strong> Every number on this site comes from simulated returns, not real markets.
        </p>
      )}

      <main id="main" className="relative z-0 mx-auto w-full max-w-[1200px] flex-1 px-4 pb-16 pt-8 md:px-6 md:pt-12">
        {!wide && <div aria-hidden="true" className="margin-fern pointer-events-none absolute -right-10 bottom-0 top-[470px] -z-10 hidden w-[300px] lg:block" />}
        <div className={wide ? "" : "max-w-3xl"}>
          <Outlet />
        </div>
      </main>

      <div aria-hidden="true" className="relative z-10 mt-10 h-36 [mask-image:linear-gradient(transparent,black_45%)] md:h-72">
        <img src={dusk} alt="" loading="lazy" className="h-full w-full object-cover object-top" />
      </div>
      <footer className="relative z-10 bg-bg pb-28 pt-10 text-xs leading-relaxed text-muted md:pb-10">
        <div className="mx-auto grid max-w-[1200px] gap-8 px-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] md:gap-12 md:px-6">
          <div className="space-y-3">
            <p className="text-[13px]">
              <strong className="font-semibold text-fg">Research, not investment advice.</strong> Spillover never places trades and holds no funds. Nothing here is a recommendation to buy or sell anything.
            </p>
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
              <Link className="text-fg hover:underline" to="/community">
                Community
              </Link>
              <a className="text-fg hover:underline" href={`https://github.com/${repo}`}>
                Source on GitHub
              </a>
              <Link className="text-fg hover:underline" to="/privacy">
                Privacy
              </Link>
              {phase !== "off" && (
                <Link className="text-fg hover:underline" to="/you">
                  Your account
                </Link>
              )}
            </p>
            <VisitTotal />
            <p>Open source: Apache-2.0 code, CC-BY-4.0 data. Build {__COMMIT__}</p>
          </div>
          <div className="space-y-3">
            <p>
              Market data via FRED, Federal Reserve Bank of St. Louis: dollar and yen series from the
              Board of Governors of the Federal Reserve System (public domain). S&amp;P 500 © S&amp;P Dow Jones Indices LLC; Nasdaq Composite © Nasdaq,
              Inc.; used for non-commercial educational research. Only statistics derived from them are shown. Headlines come from the outlets&apos; own public feeds and the{" "}
              <a className="underline hover:text-fg" href="https://www.gdeltproject.org/" rel="noopener noreferrer">
                GDELT Project
              </a>
              , with each article linked, never copied, and charts are drawn with{" "}
              <a className="underline hover:text-fg" href="https://www.tradingview.com/" rel="noopener noreferrer">
                TradingView Lightweight Charts
              </a>
              .
            </p>
            <p>
              This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis. By using this
              site you agree to the{" "}
              <a className="underline hover:text-fg" href="https://fred.stlouisfed.org/docs/api/terms_of_use.html" rel="noopener noreferrer">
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
          </div>
        </div>
      </footer>
      <Menu pathname={pathname} bar />
    </div>
  );
}
