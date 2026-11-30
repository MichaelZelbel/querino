import { expect, test } from "@playwright/test";
import { entries, openBaselineRoute } from "./routes";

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
