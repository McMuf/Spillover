import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { counterCode } from "./src/lib/counterCode";

// Every page has its own file (see scripts/prerender.mjs), so files are linked from the site's root.
// SITE_URL is the published address, for example https://owner.github.io/Spillover/. Unset: local.
// GOATCOUNTER_CODE is the "mysite" of mysite.goatcounter.com. Unset: no visits are counted. A setting that
// cannot be read turns counting off with a warning: it must never stop the site from publishing.
const COUNTER = counterCode(process.env.GOATCOUNTER_CODE);
if (COUNTER === null) console.warn("::warning::Visits are not being counted: GOATCOUNTER_CODE should be only the site code, such as mysite");

// A Content-Security-Policy for the production build only (the dev server needs inline scripts
// for hot reload). The site is static and runs only its own scripts; no outside script runs in this
// page. Outside origins: giscus.app for discussion threads (a framed comment box, and the bundled
// widget's sign-in exchange), api.gdeltproject.org for live headlines, and news images from any https
// site, because each headline's preview image loads from its own publisher.
// With visit counts on, also this site's own GoatCounter address, for the total in the footer.
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'", // charts and React set inline style attributes
  "img-src 'self' data: https:", // news preview images load live from each publisher's own site
  "font-src 'self'", // the Inter font is bundled and served from this site, never a CDN
  `connect-src 'self' https://giscus.app https://api.gdeltproject.org${COUNTER ? ` https://${COUNTER}.goatcounter.com` : ""}`,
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
