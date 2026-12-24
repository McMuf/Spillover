import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Moved } from "./components/Moved";
import { Shell } from "./components/Shell";
import type { SiteData } from "./generated/site";
import { AccountProvider } from "./lib/account";
import { SiteProvider } from "./lib/data";
import { BASE } from "./lib/site";
import Architecture from "./pages/Architecture";
import ClaimPage from "./pages/Claim";
import ComparePage from "./pages/Compare";
import EmbedClaim from "./pages/Embed";
import EventPage from "./pages/Event";
import BrowsePage from "./pages/Browse";
import LabelPage from "./pages/Label";
import CommunityPage from "./pages/Community";
import Home from "./pages/Home";
import Method from "./pages/Method";
import NewsPage from "./pages/News";
import PeoplePage from "./pages/People";
import QuestionsPage from "./pages/Questions";
import LookupPage from "./pages/Lookup";
import NotFound from "./pages/NotFound";
import PrivacyPage from "./pages/Privacy";
import ReportPage from "./pages/Report";
import ScoreboardPage from "./pages/Scoreboard";
import YouPage from "./pages/You";

// The submit form pulls in the schema validator and YAML parser, so it loads on demand.
const SubmitPage = lazy(() => import("./pages/Submit"));

// Each page also has its own HTML file on the static host (scripts/prerender.mjs), so its address works
// when it is opened directly, shared or refreshed.
export default function App({ initial }: { initial?: SiteData }) {
  return (
    <SiteProvider initial={initial}>
      <AccountProvider>
        <BrowserRouter basename={BASE}>
          <Routes>
            {/* Outside the shell on purpose: no header or footer, so it can be framed elsewhere. */}
            <Route path="embed/claims/:id" element={<EmbedClaim />} />
            {/* Addresses that have moved keep working: claims, explore and feed. */}
            <Route element={<Shell />}>
              <Route index element={<Home />} />
              <Route path="claims" element={<Moved to="/browse" />} />
              <Route path="community" element={<CommunityPage />} />
              <Route path="claims/:id" element={<ClaimPage />} />
              {/* The addresses of a claim's two cards: the same page, with a different picture in the link. */}
              <Route path="claims/:id/score" element={<ClaimPage />} />
              <Route path="claims/:id/past" element={<ClaimPage />} />
              <Route path="claims/:id/report" element={<ReportPage />} />
              <Route path="claims/:id/report/:name" element={<ReportPage />} />
              <Route path="after" element={<ComparePage />} />
              <Route path="after/:report/:market" element={<LookupPage />} />
              <Route path="browse" element={<BrowsePage />} />
              <Route path="explore" element={<Moved to="/browse" />} />
              <Route path="news" element={<NewsPage />} />
              <Route path="questions" element={<QuestionsPage />} />
              <Route path="people" element={<PeoplePage />} />
              <Route path="people/:handle" element={<PeoplePage />} />
              <Route path="feed" element={<Moved to="/news" />} />
              <Route path="label" element={<LabelPage />} />
              <Route path="events/:id" element={<EventPage />} />
              <Route path="scoreboard" element={<ScoreboardPage />} />
              <Route path="method" element={<Method />} />
              <Route path="architecture" element={<Architecture />} />
              <Route path="submit" element={<Suspense fallback={<p className="text-muted">Loading form…</p>}><SubmitPage /></Suspense>} />
              <Route path="privacy" element={<PrivacyPage />} />
              <Route path="you" element={<YouPage />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AccountProvider>
    </SiteProvider>
  );
}
