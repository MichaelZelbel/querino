import { defineConfig, devices } from "@playwright/test";

// The visual-regression baseline for the TanStack migration. Separate from
// playwright.config.ts (Lovable's harness, unrunnable outside the sandbox) and from
// playwright.security.config.ts (HTTP-only, no browser).
//
// It photographs every route against the PRODUCTION BUILD, not the dev server, so the
// baseline and the post-migration comparison are taken of the same kind of artifact.
//
// See migration/READINESS.md §4 for the isolated build and both capture commands.
// By default Playwright starts the built Worker and requires port 4173 to be free.
// SHOT_BASE_URL opts into an explicitly managed preview.

export default defineConfig({
  testDir: "./tests/baseline",
  testMatch: "**/*.spec.ts",

  // Screenshots of a page that loads live Supabase data are order-sensitive enough
  // without also fighting for the same preview server.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,

  reporter: [["list"]],

  use: {
    baseURL: process.env.SHOT_BASE_URL ?? "http://127.0.0.1:4173",
    // defaultTheme is "system" (next-themes), so the OS preference decides light vs
    // dark. Pin it, or the baseline changes with whoever runs it.
    colorScheme: "light",
    contextOptions: { reducedMotion: "reduce" },
    ...devices["Desktop Chrome"],
  },

  webServer: process.env.SHOT_BASE_URL
    ? undefined
    : {
        command: "npm run preview -- --port 4173",
        url: "http://127.0.0.1:4173",
        reuseExistingServer: false,
        timeout: 120_000,
      },
});
