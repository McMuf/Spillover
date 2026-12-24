import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { counterCode } from "./src/lib/counterCode";
import { picksConfig, sideCounts } from "./src/lib/picksConfig";
import { hunchServer } from "./src/lib/hunchServer";
import { visitTotal } from "./src/lib/visitTotal";

// Every page has its own file (see scripts/prerender.mjs), so files are linked from the site's root.
// SITE_URL is the published address, for example https://owner.github.io/Spillover/. Unset: local.
// GOATCOUNTER_CODE is the "mysite" of mysite.goatcounter.com. Unset: no visits are counted. A setting that
// cannot be read turns counting off with a warning: it must never stop the site from publishing.
const COUNTER = counterCode(process.env.GOATCOUNTER_CODE);
if (COUNTER === null) console.warn("::warning::Visits are not being counted: GOATCOUNTER_CODE should be only the site code, such as mysite");
const VISITS = await visitTotal(COUNTER ?? "");
if (COUNTER && VISITS === null) console.warn("::warning::The footer has no visit count: GoatCounter did not share it (Settings, Allow adding visitor counts on your website)");

// SUPABASE_URL, SUPABASE_KEY (the publishable one) and SIGN_IN turn on sign-in and picks. Unset: neither
// exists. Setup steps: .github/workflows/picks.yml.
const { config: PICKS, problem } = picksConfig(process.env);
if (problem) console.warn(`::warning::Sign-in is off: ${problem}`);
const SIDES = await sideCounts(PICKS);

// HUNCH_URL is the address of the server that reads hunches with an AI. Unset: fixed rules read them.
const HUNCH = hunchServer(process.env.HUNCH_URL);
if (HUNCH === null) console.warn("::warning::Hunches are read by fixed rules: HUNCH_URL should look like https://spillover-hunch.yourname.workers.dev");

// A Content-Security-Policy for the production build only (the dev server needs inline scripts
// for hot reload). The site is static and runs only its own scripts; no outside script runs in this
// page. Outside origins: giscus.app for discussion threads (a framed comment box, and the bundled
// widget's sign-in exchange), api.gdeltproject.org for live headlines, the picks database once someone
// signs in or suggests an idea, the hunch reader once someone asks it, and news images from any https
// site, because each headline's preview image loads from its own publisher.
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'", // charts and React set inline style attributes
  "img-src 'self' data: https:", // news preview images load live from each publisher's own site
  "font-src 'self'", // the Inter font is bundled and served from this site, never a CDN
  `connect-src 'self' https://giscus.app https://api.gdeltproject.org${PICKS ? ` ${PICKS.url}` : ""}${HUNCH ? ` ${HUNCH}` : ""}`,
  "frame-src https://giscus.app",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

export default defineConfig({
  base: process.env.SITE_URL ? new URL(process.env.SITE_URL).pathname : "/",
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "inject-csp",
      apply: "build",
      transformIndexHtml: (html: string) =>
        html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
    },
  ],
  define: {
    __COUNTER__: JSON.stringify(COUNTER ?? ""),
    __VISITS__: JSON.stringify(VISITS),
    __HUNCH__: JSON.stringify(HUNCH ?? ""),
    __PICKS__: JSON.stringify(PICKS),
    __SIDES__: JSON.stringify(SIDES),
    __COMMIT__: JSON.stringify((process.env.GITHUB_SHA ?? "dev").slice(0, 7)),
  },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
