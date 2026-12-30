import { expect, test, type Page } from "@playwright/test";

// Run against a disposable test copy (harness/test-copy.sh dev), QUERINO_TEST_APP_URL set.
// The page is server-rendered, so a visitor can click or type a moment before the page's scripts
// have run. These tests hold those scripts back for a few seconds, act on the visible HTML, and
// then check that nothing the visitor did was lost (src/lib/earlyInput.ts).

const HOLD_MS = 3000;

async function holdScripts(page: Page) {
  // every script waits for one release, HOLD_MS after the first request, so the window is the
  // same however deep the module chain is
  let release: () => void = () => undefined;
  const released = new Promise<void>((r) => (release = r));
  let started = false;
  await page.route("**/*", async (route) => {
    const req = route.request();
    if (req.resourceType() === "script" && !req.url().includes("__l5e")) {
      if (!started) {
        started = true;
        setTimeout(release, HOLD_MS);
      }
      await released;
    }
    await route.continue().catch(() => undefined);
  });
}

test.beforeEach(async ({ page }) => {
  // warm the dev server so the held scripts are the only delay
  await page.goto("/discover", { waitUntil: "networkidle" });
  await page.evaluate(() =>
    localStorage.setItem("querino-consent", "essential"),
  );
});

test("text typed before the page is ready still filters Discover", async ({
  page,
}) => {
  await holdScripts(page);
  await page.goto("/discover", { waitUntil: "commit" });
  const box = page
    .getByRole("searchbox")
    .or(page.getByPlaceholder(/search/i))
    .first();
  await box.waitFor();
  await box.click();
  await page.keyboard.type("meeting");
  await expect(box).toHaveValue("meeting");
  await expect(page).toHaveURL(/[?&]q=meeting/, { timeout: 20_000 });
  await expect(box).toHaveValue("meeting");
  await expect(
    page.getByText("Summarise a meeting transcript").first(),
  ).toBeVisible();
});

test("a tab clicked before the page is ready is opened", async ({ page }) => {
  await holdScripts(page);
  await page.goto("/discover", { waitUntil: "commit" });
  const tab = page.getByRole("tab", { name: "Skills" });
  await tab.waitFor();
  await tab.click({ noWaitAfter: true });
  await expect(page).toHaveURL(/[?&]type=skills/, { timeout: 20_000 });
  await expect(tab).toHaveAttribute("aria-selected", "true");
});

test("Copy Prompt clicked before the page is ready copies", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await holdScripts(page);
  await page.goto("/prompts/summarise-a-meeting-transcript", {
    waitUntil: "commit",
  });
  const copy = page.getByRole("button", { name: /copy prompt/i }).first();
  await copy.waitFor();
  await copy.click({ noWaitAfter: true });
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()), {
      timeout: 20_000,
    })
    .not.toBe("");
});

test("opening a card right after typing keeps the search for Back", async ({
  page,
}) => {
  await page.goto("/discover", { waitUntil: "networkidle" });
  const box = page
    .getByRole("searchbox")
    .or(page.getByPlaceholder(/search/i))
    .first();
  await box.fill("meeting");
  // click at once, well inside the 300 ms pause before the address is written
  await page
    .getByRole("link", { name: /summarise a meeting transcript/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/prompts\//);
  await page.goBack();
  await expect(page).toHaveURL(/[?&]q=meeting/);
  await expect(box).toHaveValue("meeting");
});
