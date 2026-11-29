import { expect, test } from "@playwright/test";
import { openBaselineRoute } from "./routes";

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

test("capture-only navigation requires an HTTP response below 500", async ({
  page,
}) => {
  const capture = { kind: "capture" } as const;
  await page.route("**/__tokens", (route) =>
    route.fulfill({ status: 404, body: "Not found" }),
  );
  await openBaselineRoute(page, "/__tokens", capture);
  await page.route("**/", (route) =>
    route.fulfill({ status: 503, body: "Service unavailable" }),
  );
  await expect(openBaselineRoute(page, "/", capture)).rejects.toThrow(
    "navigation status",
  );
  await expect(openBaselineRoute(page, "about:blank", capture)).rejects.toThrow(
    "navigation response",
  );
});
