import { expect, test, type Page } from "@playwright/test";

// Run against a disposable test copy (harness/test-copy.sh dev), QUERINO_TEST_APP_URL set.
// Phone layouts that clipped or overflowed: the category tabs, a kit's prompt headings, the
// cards of a collection, a long unbroken title, the Clone Collection heading, and a card tap in
// landscape that hit the sticky tab strip.

const LONG_TITLE = "Averyveryveryverylongtitlewithoutanyspacesatall".repeat(3);
const LONG_SLUG = "phone-layout-long-title";
const authorId = "0a000000-0000-4000-a000-000000000001";

function rest(path: string, method: string, data?: unknown) {
  const origin = process.env.QUERINO_TEST_COPY_API_URL!;
  const key = process.env.QUERINO_TEST_COPY_SERVICE_ROLE_KEY!;
  if (!new URL(origin).hostname.startsWith("127."))
    throw new Error("loopback only");
  return fetch(`${origin}/rest/v1/${path}`, {
    method,
    body: data ? JSON.stringify(data) : undefined,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
  });
}

test.beforeAll(async () => {
  await rest(`prompts?slug=eq.${LONG_SLUG}`, "DELETE");
  const r = await rest("prompts", "POST", {
    author_id: authorId,
    title: LONG_TITLE,
    slug: LONG_SLUG,
    description: "A prompt whose title has no spaces.",
    content: "Say hello.",
    category: "business",
    tags: [],
    is_public: true,
    published_at: new Date().toISOString(),
  });
  expect(r.ok, await r.text()).toBe(true);
});
test.afterAll(async () => {
  await rest(`prompts?slug=eq.${LONG_SLUG}`, "DELETE");
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("querino-consent", "essential"),
  );
});

const noSidewaysScroll = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

test.describe("phone, 390 wide", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const path of ["/discover?tab=prompts", "/u/test-author"]) {
    test(`${path}: all four category tabs are whole and on screen`, async ({
      page,
    }) => {
      await page.goto(path, { waitUntil: "networkidle" });
      const tabs = page.getByRole("tab");
      expect(await tabs.count()).toBe(4);
      for (let i = 0; i < 4; i++) {
        const tab = tabs.nth(i);
        const box = (await tab.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(390);
        expect(
          await tab.evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
        ).toBe(true);
      }
      // the four do not overlap each other
      const boxes = await Promise.all(
        [0, 1, 2, 3].map((i) => tabs.nth(i).boundingBox()),
      );
      for (let i = 1; i < 4; i++) {
        expect(boxes[i]!.x).toBeGreaterThanOrEqual(
          boxes[i - 1]!.x + boxes[i - 1]!.width - 1,
        );
      }
    });
  }

  for (const path of [
    "/discover?sort=newest",
    `/prompts/${LONG_SLUG}`,
    "/collections/0b000000-0000-4000-a000-000000000501",
    "/prompt-kits/launch-week-prompt-kit",
  ]) {
    test(`${path}: the page does not scroll sideways`, async ({ page }) => {
      await page.goto(path, { waitUntil: "networkidle" });
      expect(await noSidewaysScroll(page)).toBe(true);
    });
  }

  test("a prompt kit's prompt headings are shown whole beside Copy", async ({
    page,
  }) => {
    await page.goto("/prompt-kits/launch-week-prompt-kit", {
      waitUntil: "networkidle",
    });
    const headings = page
      .locator("article h3, main h3")
      .filter({ hasText: /\w/ });
    const n = await headings.count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      const h = headings.nth(i);
      if (
        !(await h
          .locator("xpath=ancestor::div[contains(@class,'not-prose')]")
          .count())
      )
        continue;
      expect(await h.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(
        true,
      );
    }
    const copy = page
      .getByRole("button", { name: /copy this prompt/i })
      .first();
    const box = (await copy.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  });

  test("collection cards show their whole title and the heading is not squeezed", async ({
    page,
  }) => {
    await page.goto("/collections/0b000000-0000-4000-a000-000000000501", {
      waitUntil: "networkidle",
    });
    const h1 = (await page.locator("h1").first().boundingBox())!;
    // one line: a squeezed heading wraps its three words onto three lines
    expect(h1.height).toBeLessThan(48);
    const titles = page.locator(
      "main a[href*='/prompts/'] span.font-medium, main a[href*='/skills/'] span.font-medium, main a[href*='/workflows/'] span.font-medium",
    );
    expect(await titles.count()).toBeGreaterThan(0);
    for (let i = 0; i < (await titles.count()); i++) {
      expect(
        await titles.nth(i).evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
      ).toBe(true);
    }
  });
});

test.describe("phone in landscape", () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test("tapping a card in Discover opens the card, not a category", async ({
    page,
  }) => {
    await page.goto("/discover", { waitUntil: "networkidle" });
    const card = page.locator("main a[href^='/prompts/']").nth(1);
    // scroll so the top of the card sits just under the fixed header, then tap a point
    // that a sticky tab strip would cover
    await card.evaluate((e) => {
      window.scrollBy(0, e.getBoundingClientRect().top - 70);
    });
    const box = (await card.boundingBox())!;
    expect(box.height).toBeGreaterThan(80);
    await page.mouse.click(box.x + 30, box.y + 40);
    await expect(page).toHaveURL(/\/prompts\//);
  });
});
