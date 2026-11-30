import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  validateBaselineCases,
  type Expected,
} from "../../migration/baseline-cases.mjs";

export const entries = validateBaselineCases(
  JSON.parse(
    readFileSync(
      resolve(process.cwd(), "migration/screenshot-urls.json"),
      "utf8",
    ),
  ),
);

function hasReturnDestination(location: URL, expected: string | null) {
  const destinations = location.searchParams.getAll("redirect");
  return expected === null
    ? destinations.length === 0
    : destinations.length === 1 && destinations[0] === expected;
}

export async function openBaselineRoute(
  page: Page,
  url: string,
  expected: Expected,
) {
  const response = await page.goto(url, { waitUntil: "networkidle" });
  const status = "status" in expected ? expected.status : 200;
  expect(response?.status(), `${url} navigation status`).toBe(status);
  if (expected.kind === "capture") return;

  await expect(page).toHaveURL((location) => {
    if (expected.kind !== "redirect") return location.pathname === url;
    if (location.pathname !== expected.path) return false;
    if (expected.returnTo !== undefined) {
      return hasReturnDestination(location, expected.returnTo);
    }
    if (expected.returnPath !== undefined) {
      const destinations = location.searchParams.getAll("redirect");
      return (
        destinations.length === 1 &&
        destinations[0].split("?")[0] === expected.returnPath
      );
    }
    return true;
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
      if (expected.signIn) {
        const signIn = page
          .getByRole("main")
          .getByRole("link", { name: "Sign in", exact: true });
        await expect(signIn).toBeVisible();
        const href = await signIn.getAttribute("href");
        expect(href, `${url} sign-in link`).toBeTruthy();
        const location = new URL(href ?? "", page.url());
        expect(location.origin).toBe(new URL(page.url()).origin);
        expect(location.pathname).toBe("/auth");
        expect(hasReturnDestination(location, expected.signIn)).toBe(true);
      }
      break;
  }
}
