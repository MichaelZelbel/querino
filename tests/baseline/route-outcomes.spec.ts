import { expect, test } from "@playwright/test";
import { openBaselineRoute } from "./routes";

const profileActivity = "/u/baseline-no-public-profile/activity";
const missingUser = "User not found";

function failedLookup() {
  return {
    status: 500,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ message: "Injected lookup failure" }),
  };
}

test("a paused profile retry waits for a successful lookup before reporting absence", async ({
  page,
}) => {
  await page.route("**/rest/v1/profiles?*", async (route) => {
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
      response.url().includes("/rest/v1/profiles?") &&
      response.status() === 500,
  );
  await page.goto(profileActivity);
  await firstFailure;

  // The first retry is due after one second. While offline it must remain pending.
  const miss = page.getByRole("heading", { name: missingUser, exact: true });
  await expect(miss).not.toBeVisible();
  await expect(
    miss.waitFor({ state: "visible", timeout: 1500 }),
  ).rejects.toThrow("Timeout");

  await page.unroute("**/rest/v1/profiles?*");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: true,
    });
    window.dispatchEvent(new Event("online"));
  });
  await expect(miss).toBeVisible();
});

for (const [path, table, heading] of [
  [profileActivity, "profiles", missingUser],
  ["/blog/baseline-no-published-post", "blog_posts", "Post not found"],
  [
    "/blog/category/baseline-no-category",
    "blog_categories",
    "Category not found",
  ],
  ["/blog/tag/baseline-no-tag", "blog_tags", "Tag not found"],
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
