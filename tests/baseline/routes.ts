import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

type Expected =
  | { kind: "fixture"; heading: string }
  | { kind: "page"; status: number; heading: string }
  | { kind: "redirect"; path: string; returnTo?: string }
  | { kind: "message"; text: string };

type Entry = {
  route: string;
  url: string | null;
  name: string;
  expected?: Expected;
};

export const entries: Entry[] = JSON.parse(
  readFileSync(
    resolve(process.cwd(), "migration/screenshot-urls.json"),
    "utf8",
  ),
);

export async function openBaselineRoute(
  page: Page,
  url: string,
  expected: Expected | undefined,
) {
  const response = await page.goto(url, { waitUntil: "networkidle" });
  if (!expected) return;

  const status = expected.kind === "page" ? expected.status : 200;
  expect(response?.status(), `${url} navigation status`).toBe(status);

  await expect(page).toHaveURL((location) => {
    if (expected.kind !== "redirect") return location.pathname === url;
    return (
      location.pathname === expected.path &&
      (expected.returnTo === undefined ||
        location.searchParams.get("redirect") === expected.returnTo)
    );
  });

  switch (expected.kind) {
    case "fixture":
    case "page":
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: expected.heading,
          exact: true,
        }),
      ).toBeVisible();
      break;
    case "redirect":
      if (expected.path === "/auth") {
        await expect(
          page.getByRole("heading", {
            level: 1,
            name: "Welcome back to Querino",
            exact: true,
          }),
        ).toBeVisible();
      }
      break;
    case "message":
      await expect(
        page.getByText(expected.text, { exact: true }),
      ).toBeVisible();
      break;
  }
}
