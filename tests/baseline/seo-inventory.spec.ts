import { expect, test } from "@playwright/test";
import { resolve } from "node:path";
import { formatPageTitle } from "../../src/lib/seo";
import { entries, openBaselineRoute } from "./routes";

import {
  publishSeoInventory,
  type Captured,
} from "./publish-seo-inventory.mjs";

// See migration/READINESS.md §4 for the isolated-copy capture procedure.
const captured: Captured[] = [];

let failed = false;

test.afterEach(() => {
  if (test.info().status !== "passed") failed = true;
});

for (const entry of entries) {
  test(`seo ${entry.name}`, async ({ page }) => {
    await openBaselineRoute(page, entry.url, entry.expected);
    // Allow client-side head updates to settle before taking the inventory.
    await page.waitForTimeout(400);

    // Read the whole head in one evaluate. A Playwright locator waits for an element
    // to appear, so asking it for a meta tag that a page legitimately does not have
    // costs a full timeout each; there are eleven of them per route.
    const head = await page.evaluate(() => {
      const attr = (sel: string, a = "content") =>
        document.querySelector(sel)?.getAttribute(a) ?? null;
      const jsonLdTypes: string[] = [];
      document
        .querySelectorAll('script[type="application/ld+json"]')
        .forEach((el) => {
          try {
            const parsed = JSON.parse(el.textContent ?? "");
            for (const o of [parsed].flat())
              jsonLdTypes.push(String(o["@type"] ?? "unknown"));
          } catch {
            jsonLdTypes.push("unparseable");
          }
        });
      return {
        title: document.title,
        description: attr('meta[name="description"]'),
        canonical: attr('link[rel="canonical"]', "href"),
        robots: attr('meta[name="robots"]'),
        ogTitle: attr('meta[property="og:title"]'),
        ogType: attr('meta[property="og:type"]'),
        ogImage: attr('meta[property="og:image"]'),
        ogUrl: attr('meta[property="og:url"]'),
        twitterCard: attr('meta[name="twitter:card"]'),
        rss: attr('link[type="application/rss+xml"]', "href"),
        jsonLdTypes,
      };
    });

    if (entry.expected.kind === "fixture") {
      expect(head.title, `${entry.url} document title`).toBe(
        formatPageTitle(entry.expected.heading),
      );
      expect(
        head.canonical && new URL(head.canonical).pathname,
        `${entry.url} canonical path`,
      ).toBe(entry.url);
    }

    captured.push({ route: entry.route, url: entry.url, ...head });
  });
}

test.afterAll(() => {
  // Playwright discards a worker after a failure. Neither its partial capture
  // nor the replacement worker's remaining cases can publish the full inventory.
  publishSeoInventory(
    resolve(process.cwd(), "migration"),
    captured,
    entries.length,
    failed,
  );
});
