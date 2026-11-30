import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/local",
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 12_000 },
  use: { baseURL: process.env.QUERINO_TEST_APP_URL },
});
