import { expect, test } from "@playwright/test";

// Run against a disposable test copy (harness/test-copy.sh dev), QUERINO_TEST_APP_URL set.
// What a visitor reads in the first moments must not be wrong: no "0" where a number is still
// being fetched.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("querino-consent", "essential"),
  );
});

test("the homepage never shows 0 public prompts while the count is fetched", async ({
  page,
}) => {
  // slow answers from the data service, so the loading moment is long enough to sample
  await page.route("**/rest/v1/**", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue().catch(() => undefined);
  });
  await page.goto("/", { waitUntil: "commit" });
  const stat = page
    .getByText("Public Prompts", { exact: true })
    .locator("xpath=preceding-sibling::div[1]");
  await stat.waitFor({ timeout: 20_000 });
  const seen = new Set<string>();
  for (let i = 0; i < 60; i++) {
    seen.add(((await stat.textContent()) ?? "").trim());
    await page.waitForTimeout(100);
  }
  expect([...seen].filter((t) => t === "0")).toEqual([]);
  await expect(stat).toHaveText(/^[1-9]\d*$/);
});
