import {
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
} from "@playwright/test";

// Run against a disposable test copy, as the other files here. GitHub itself is
// never called: without a repository the function stops before it.
//
// From 2026-08-21 no GitHub token could be saved, and from 2026-09-16 every
// personal sync ended in "Profile not found": both read columns that a signed-in
// user may not read any more.

const API = process.env.QUERINO_TEST_COPY_API_URL!;
const ANON = process.env.QUERINO_TEST_COPY_ANON_KEY!;
const SERVICE = process.env.QUERINO_TEST_COPY_SERVICE_ROLE_KEY!;
const AUTHOR = process.env.QUERINO_TEST_COPY_AUTHOR_ID!;
const EMAIL = process.env.QUERINO_TEST_COPY_AUTHOR_EMAIL!;
const PASSWORD = process.env.QUERINO_TEST_COPY_AUTHOR_PASSWORD!;
const service = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` };

let api: APIRequestContext;

const forget = () =>
  api.delete(`${API}/rest/v1/user_credentials?user_id=eq.${AUTHOR}`, {
    headers: service,
  });
const savedToken = async () =>
  (
    await api.post(`${API}/rest/v1/rpc/read_user_credential`, {
      headers: service,
      data: { _credential_type: "github_token", _user_id: AUTHOR },
    })
  ).json();

test.beforeAll(async () => {
  api = await playwrightRequest.newContext();
  await forget();
});
test.afterAll(async () => {
  await forget();
  await api.dispose();
});

test("a GitHub token can be saved, replaced and used for a personal sync", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("querino-consent", "essential"),
  );
  await page.goto("/auth?redirect=/settings");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign in with email/i }).click();
  await page.waitForURL("**/settings");

  const token = page.locator("#personalGithubToken");
  const save = page.getByRole("button", { name: "Save GitHub Settings" });
  for (const value of ["invented-first", "invented-second"]) {
    await token.fill(value);
    await save.click();
    await expect.poll(savedToken).toBe(value);
  }
  await page.reload();
  await expect(token).toHaveValue(/^•+$/);

  const login = await api.post(`${API}/auth/v1/token?grant_type=password`, {
    headers: { apikey: ANON },
    data: { email: EMAIL, password: PASSWORD },
  });
  const sync = await api.post(`${API}/functions/v1/github-sync`, {
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${(await login.json()).access_token}`,
    },
    data: { testConnection: true },
  });
  expect((await sync.json()).error).toMatch(/repository not configured/);
});
