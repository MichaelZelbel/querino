import { expect, test, type Page } from "@playwright/test";

// Run against a disposable test copy (harness/test-copy.sh dev) with its exports
// (eval "$(harness/test-copy.sh env)") and QUERINO_TEST_APP_URL set.
// A signed-out visitor who is sent to sign in must come back to the page they asked for, with its
// query string and fragment, and a cancelled provider sign-in must say so.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("querino-consent", "essential"),
  );
});

const redirectOf = (page: Page) =>
  new URL(page.url()).searchParams.get("redirect");

async function signIn(page: Page, who: "AUTHOR" | "ADMIN") {
  await page
    .getByLabel("Email")
    .fill(process.env[`QUERINO_TEST_COPY_${who}_EMAIL`]!);
  await page
    .getByLabel("Password")
    .fill(process.env[`QUERINO_TEST_COPY_${who}_PASSWORD`]!);
  await page.getByRole("button", { name: /sign in with email/i }).click();
}

test("the Menerio handoff keeps its own address, once", async ({ page }) => {
  await page.goto("/create-from-menerio?title=Hi&body=B");
  await page.waitForURL(/\/auth\?/);
  await page.waitForTimeout(1500); // a second round of nesting would show by now
  expect(redirectOf(page)).toBe("/create-from-menerio?title=Hi&body=B");
  expect(page.url().length).toBeLessThan(200);
  await signIn(page, "AUTHOR");
  await expect(page).toHaveURL(/\/prompts\/new/);
});

test("the Menerio handoff without a query does not nest", async ({ page }) => {
  await page.goto("/create-from-menerio");
  await page.waitForURL(/\/auth\?/);
  await page.waitForTimeout(1500);
  expect(redirectOf(page)).toBe("/create-from-menerio");
});

test("Blog Admin returns to Blog Admin, not to the sign-in page", async ({
  page,
}) => {
  await page.goto("/blog/admin");
  await page.waitForURL(/\/auth\?/);
  expect(redirectOf(page)).toBe("/blog/admin");
  await signIn(page, "ADMIN");
  await expect(page).toHaveURL(/\/blog\/admin$/);
});

test("a bookmarked Library keeps its query and fragment through sign-in", async ({
  page,
}) => {
  await page.goto("/library?q=meeting#prompts");
  await page.waitForURL(/\/auth\?/);
  expect(redirectOf(page)).toBe("/library?q=meeting#prompts");
  await signIn(page, "AUTHOR");
  await expect(page).toHaveURL(/\/library\?q=meeting#prompts$/);
});

test("a cancelled Google sign-in says so and remembers the page", async ({
  page,
}) => {
  await page.goto("/auth");
  await page.evaluate(() =>
    localStorage.setItem(
      "querino_redirect_path",
      JSON.stringify({
        path: "/prompts/summarise-a-meeting-transcript",
        at: Date.now(),
      }),
    ),
  );
  await page.goto("/auth?error=access_denied&error_description=User+cancelled");
  await expect(
    page.getByRole("alert").filter({ hasText: "You cancelled the sign-in" }),
  ).toBeVisible();
  await expect
    .poll(() => redirectOf(page))
    .toBe("/prompts/summarise-a-meeting-transcript");
  await signIn(page, "AUTHOR");
  await expect(page).toHaveURL(/\/prompts\/summarise-a-meeting-transcript/);
});
