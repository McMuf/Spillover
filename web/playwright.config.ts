import { defineConfig } from "@playwright/test";

// Runs against the *built* site (`pnpm build` first). Locally it drives the installed Chrome;
// in CI it uses the Chromium that `playwright install` downloads.
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://localhost:4173",
    channel: process.env.CI ? undefined : "chrome",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "pnpm exec vite preview --port 4173 --strictPort",
      url: "http://localhost:4173",
      reuseExistingServer: !process.env.CI,
    },
    {
      // The same site with sign-in on, for picks.spec.ts. Its database exists only inside that test.
      command: "pnpm exec vite build --outDir dist-picks --logLevel error && pnpm exec vite preview --outDir dist-picks --port 4174 --strictPort",
      url: "http://localhost:4174",
      reuseExistingServer: false,
      env: { SUPABASE_URL: "https://picks.invalid", SUPABASE_KEY: "sb_publishable_only_for_tests", SIGN_IN: "google,github", HUNCH_URL: "https://hunch.invalid" },
    },
  ],
});
