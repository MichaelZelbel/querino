import { expect, test, type Page } from "@playwright/test";

// Run against a disposable test copy (harness/test-copy.sh dev), QUERINO_TEST_APP_URL set.
// The cookie notice is fixed to the bottom of the screen. It must be there from the first
// moment, stay small, leave the end of the page reachable, keep toasts off its buttons, and
// leave the page where it is when it closes.

const sizes = [
  { name: "phone", width: 390, height: 844, maxShare: 0.2 },
  { name: "phone landscape", width: 844, height: 390, maxShare: 0.3 },
  { name: "desktop", width: 1280, height: 840, maxShare: 0.15 },
];
const pages = ["/", "/discover", "/auth", "/reset-password"];

const notice = (page: Page) => page.getByRole("dialog", { name: /cookies/i });

for (const size of sizes) {
  test.describe(size.name, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    for (const path of pages) {
      test(`${path}: notice is up at once, small, and the page end stays reachable`, async ({
        page,
      }) => {
        await page.goto(path, { waitUntil: "load" });
        // no waiting for it to appear: a visitor must see it as soon as the page works
        await expect(notice(page)).toBeVisible({ timeout: 10_000 });
        const box = (await notice(page).boundingBox())!;
        expect(box.height).toBeLessThanOrEqual(size.height * size.maxShare);

        // the toaster's bottom edge clears the notice
        const toasterBottom = await page.evaluate(() => {
          const t = document.querySelector("[data-sonner-toaster]");
          return t ? parseFloat(getComputedStyle(t).bottom) : null;
        });
        if (toasterBottom !== null) {
          expect(toasterBottom).toBeGreaterThanOrEqual(box.height);
        }

        // scrolled to the end, the last thing on the page is above the notice
        await page.evaluate(() =>
          window.scrollTo(0, document.body.scrollHeight),
        );
        const lastBottom = await page.evaluate(() => {
          const els = [
            ...document.querySelectorAll("footer a, footer button, main *"),
          ];
          const last = els
            .filter((e) => e.getBoundingClientRect().height > 0)
            .pop();
          return last ? last.getBoundingClientRect().bottom : 0;
        });
        expect(lastBottom).toBeLessThanOrEqual(box.y + 1);
      });
    }

    test("closing the notice at the bottom of a page leaves the page where it is", async ({
      page,
    }) => {
      await page.goto("/discover", { waitUntil: "load" });
      await expect(notice(page)).toBeVisible({ timeout: 10_000 });
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const marker = page.locator("footer").first();
      const before = (await marker.boundingBox())!.y;
      await page.getByRole("button", { name: "Just the essentials" }).click();
      await expect(notice(page)).toBeHidden();
      await page.waitForTimeout(300);
      const after = (await marker.boundingBox())!.y;
      expect(Math.abs(after - before)).toBeLessThanOrEqual(1);
    });
  });
}
