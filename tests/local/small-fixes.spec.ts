import { expect, test, type Page } from "@playwright/test";

// Run against a disposable test copy (harness/test-copy.sh dev) with its exports
// (eval "$(harness/test-copy.sh env)") and QUERINO_TEST_APP_URL set.
// Small faults a visitor met, one test each.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("querino-consent", "essential"),
  );
});

async function signInAsAuthor(page: Page) {
  await page.goto("/auth");
  await page
    .getByLabel("Email")
    .fill(process.env.QUERINO_TEST_COPY_AUTHOR_EMAIL!);
  await page
    .getByLabel("Password")
    .fill(process.env.QUERINO_TEST_COPY_AUTHOR_PASSWORD!);
  await page.getByRole("button", { name: /sign in with email/i }).click();
  await page.waitForURL(/\/library/);
}

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const path of ["/privacy", "/terms"]) {
    test(`${path}: a contents link leaves the heading below the fixed header`, async ({
      page,
    }) => {
      await page.goto(path, { waitUntil: "networkidle" });
      const link = page
        .locator("main button, main a[href^='#']")
        .filter({ hasText: /Interpretation and Definitions/ })
        .first();
      await link.click();
      await page.waitForTimeout(1500); // the jump scrolls smoothly
      const heading = page
        .getByRole("heading", { name: /Interpretation and Definitions/ })
        .first();
      const top = (await heading.boundingBox())!.y;
      expect(top).toBeGreaterThanOrEqual(64);
    });
  }
});

test("the New Collection page sends no creation form to a signed-out visitor", async ({
  request,
}) => {
  const html = await (await request.get("/collections/new")).text();
  expect(html).not.toContain("<form");
});

test("the old /dashboard address tells search engines to stay away", async ({
  request,
}) => {
  const res = await request.get("/dashboard", { maxRedirects: 0 });
  expect(res.status()).toBe(301);
  expect(res.headers()["x-robots-tag"]).toContain("noindex");
});

test("Back from an item returns to the profile tab it was opened from", async ({
  page,
}) => {
  await page.goto("/u/test-author", { waitUntil: "networkidle" });
  await page.getByRole("tab", { name: /^Skills/ }).click();
  await page.locator("main a[href^='/skills/']").first().click();
  await expect(page).toHaveURL(/\/skills\//);
  await page.goBack();
  await expect(page.getByRole("tab", { name: /^Skills/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("Library search narrows My Collections too", async ({ page }) => {
  await signInAsAuthor(page);
  const cards = page.locator("main a[href^='/collections/']").filter({
    has: page.locator("h3"),
  });
  await expect(cards.first()).toBeVisible();
  const before = await cards.count();
  expect(before).toBeGreaterThan(1);
  const title = (await cards.first().locator("h3").innerText()).trim();
  await page.getByPlaceholder(/search your library/i).fill(title);
  await expect(cards).toHaveCount(
    await cards.filter({ hasText: title }).count(),
  );
  expect(await cards.count()).toBeLessThan(before);
  await page.getByPlaceholder(/search your library/i).fill("zzzzqqqq");
  await expect(
    page.getByText("No collection matches your search."),
  ).toBeVisible();
});

test.describe("desktop", () => {
  test.use({ viewport: { width: 1280, height: 840 } });

  test("a card's author name is not cut to a few letters", async ({ page }) => {
    await page.goto("/discover?sort=newest", { waitUntil: "networkidle" });
    const name = page.getByText("test-new-author", { exact: true }).first();
    await expect(name).toBeVisible();
    expect(await name.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(
      true,
    );
  });

  test("Discover's Skills and Workflows lists settle with items", async ({
    page,
  }) => {
    await page.goto("/discover", { waitUntil: "networkidle" });
    await page.getByRole("tab", { name: "Skills" }).click();
    await expect(
      page.locator("main a[href^='/skills/']").first(),
    ).toBeVisible();
    await page.getByRole("tab", { name: "Workflows" }).click();
    await expect(
      page.locator("main a[href^='/workflows/']").first(),
    ).toBeVisible();
  });

  test("the Collections index says kits are included", async ({ page }) => {
    await page.goto("/collections", { waitUntil: "networkidle" });
    await expect(
      page.getByText(/Curate and share sets of .*prompt kits/i),
    ).toBeVisible();
  });
});
