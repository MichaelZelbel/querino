import { expect, test } from "@playwright/test";
import { entries, openBaselineRoute } from "./routes";

const pausableLookups = [
  ["/u/baseline-no-public-profile/activity", "profiles", "User not found"],
  [
    "/blog/category/baseline-no-category",
    "blog_categories",
    "Category not found",
  ],
  ["/blog/tag/baseline-no-tag", "blog_tags", "Tag not found"],
];

function failedLookup() {
  return {
    status: 500,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ message: "Injected lookup failure" }),
  };
}

for (const [path, table, heading] of pausableLookups) {
  test(`a paused ${table} retry waits for a successful lookup before reporting absence`, async ({
    page,
  }) => {
    const lookup = `**/rest/v1/${table}?*`;
    await page.route(lookup, async (route) => {
      await page.evaluate(() => {
        Object.defineProperty(navigator, "onLine", {
          configurable: true,
          value: false,
        });
        window.dispatchEvent(new Event("offline"));
      });
      await route.fulfill(failedLookup());
    });
    const firstFailure = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `/rest/v1/${table}` &&
        response.status() === 500,
    );
    await page.goto(path);
    await firstFailure;

    // The first retry is due after one second. While offline it must remain pending.
    const miss = page.getByRole("heading", { name: heading, exact: true });
    await expect(miss).not.toBeVisible();
    await expect(
      miss.waitFor({ state: "visible", timeout: 1500 }),
    ).rejects.toThrow("Timeout");

    await page.unroute(lookup);
    await page.evaluate(() => {
      Object.defineProperty(navigator, "onLine", {
        configurable: true,
        value: true,
      });
      window.dispatchEvent(new Event("online"));
    });
    await expect(miss).toBeVisible();
  });
}

for (const [path, table, heading] of [
  ...pausableLookups,
  ["/blog/baseline-no-published-post", "blog_posts", "Post not found"],
]) {
  test(`a terminal ${table} lookup failure renders the error boundary`, async ({
    page,
  }) => {
    await page.route(`**/rest/v1/${table}?*`, (route) =>
      route.fulfill(failedLookup()),
    );
    await page.goto(path);
    await expect(
      page.getByRole("heading", {
        name: "Couldn't load this page",
        exact: true,
      }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByRole("heading", { name: heading, exact: true }),
    ).toHaveCount(0);
  });
}

const root = entries.find(({ url }) => url === "/");
if (!root) throw new Error("Missing ordinary root capture");

for (const status of [404, 503]) {
  test(`ordinary capture rejects a visible HTTP ${status} page`, async ({
    page,
  }) => {
    await page.route("**/", (route) =>
      route.fulfill({
        status,
        contentType: "text/html",
        body: "<h1>Could not open this page</h1>",
      }),
    );
    await expect(
      openBaselineRoute(page, root.url, root.expected),
    ).rejects.toThrow("navigation status");
  });
}

test("ordinary capture requires a navigation response", async ({ page }) => {
  await expect(
    openBaselineRoute(page, "about:blank", root.expected),
  ).rejects.toThrow("navigation status");
});

test("the catch-all rejects a visible missing page served with HTTP 200", async ({
  page,
}) => {
  const missing = entries.find(({ route }) => route === "*");
  if (!missing) throw new Error("Missing catch-all case");
  await page.route(`**${missing.url}`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<h1>Page not found</h1>",
    }),
  );
  await expect(
    openBaselineRoute(page, missing.url, missing.expected),
  ).rejects.toThrow("navigation status");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Page not found",
      exact: true,
    }),
  ).toBeVisible();
});

test("the historical tokens capture expects HTTP 404", async ({ page }) => {
  const tokens = entries.find(({ url }) => url === "/__tokens");
  if (!tokens) throw new Error("Missing historical tokens capture");
  await page.route("**/__tokens", (route) =>
    route.fulfill({ status: 404, body: "Not found" }),
  );
  await openBaselineRoute(page, tokens.url, tokens.expected);
});
