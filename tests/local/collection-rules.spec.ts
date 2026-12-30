import {
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
} from "@playwright/test";

// Run against a disposable test copy (harness/test-copy.sh dev) with its exports
// (eval "$(harness/test-copy.sh env)") and QUERINO_TEST_APP_URL set.
//
// A public collection may hold items its reader cannot open. Until 2026-12-30 the
// database handed out their ids and counted them, and a collection was the one
// public thing that a suspended account could publish and that nobody reviewed.

const API = process.env.QUERINO_TEST_COPY_API_URL!;
const ANON = process.env.QUERINO_TEST_COPY_ANON_KEY!;
const SERVICE = process.env.QUERINO_TEST_COPY_SERVICE_ROLE_KEY!;
const AUTHOR = process.env.QUERINO_TEST_COPY_AUTHOR_ID!;
const READER = process.env.QUERINO_TEST_COPY_READER_ID!;

// The seeded public collection: a public prompt, a private one, a public skill.
const MIXED = "0b000000-0000-4000-a000-000000000502";
const PRIVATE_PROMPT = "0b000000-0000-4000-a000-000000000104";

let api: APIRequestContext;
const made: string[] = [];

const as = (key: string, token = key) => ({
  apikey: key,
  Authorization: `Bearer ${token}`,
  Prefer: "return=representation",
});

async function session(email: string, password: string): Promise<string> {
  const res = await api.post(`${API}/auth/v1/token?grant_type=password`, {
    headers: { apikey: ANON },
    data: { email, password },
  });
  expect(res.ok()).toBe(true);
  return (await res.json()).access_token;
}
const authorToken = () =>
  session(
    process.env.QUERINO_TEST_COPY_AUTHOR_EMAIL!,
    process.env.QUERINO_TEST_COPY_AUTHOR_PASSWORD!,
  );
const readerToken = () =>
  session(
    process.env.QUERINO_TEST_COPY_READER_EMAIL!,
    process.env.QUERINO_TEST_COPY_READER_PASSWORD!,
  );

async function members(token: string): Promise<string[]> {
  const res = await api.get(
    `${API}/rest/v1/collection_items?collection_id=eq.${MIXED}&select=item_id`,
    { headers: as(ANON, token) },
  );
  expect(res.ok()).toBe(true);
  return (await res.json()).map((r: { item_id: string }) => r.item_id);
}

async function newCollection(token: string, row: Record<string, unknown>) {
  const res = await api.post(`${API}/rest/v1/collections`, {
    headers: as(ANON, token),
    data: row,
  });
  const body = await res.json();
  if (res.ok()) made.push(body[0].id);
  return { status: res.status(), body };
}

async function queueRows(id: string) {
  const res = await api.get(
    `${API}/rest/v1/moderation_review_queue?item_id=eq.${id}&select=item_type,user_id,editor_id,status,content_snapshot`,
    { headers: as(SERVICE) },
  );
  return res.json();
}

test.beforeAll(async () => {
  api = await playwrightRequest.newContext();
});
test.afterAll(async () => {
  await api.delete(
    `${API}/rest/v1/user_suspensions?user_id=eq.${READER}&suspension_reason=eq.collection-rules`,
    { headers: as(SERVICE) },
  );
  for (const id of made) {
    await api.delete(
      `${API}/rest/v1/moderation_review_queue?item_id=eq.${id}`,
      {
        headers: as(SERVICE),
      },
    );
    await api.delete(`${API}/rest/v1/collections?id=eq.${id}`, {
      headers: as(SERVICE),
    });
  }
  await api.dispose();
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("querino-consent", "essential"),
  );
});

test("nobody but the owner gets the id of a private item in a public collection", async () => {
  expect(await members(ANON)).toHaveLength(2);
  expect(await members(ANON)).not.toContain(PRIVATE_PROMPT);
  expect(await members(await readerToken())).not.toContain(PRIVATE_PROMPT);
  const own = await members(await authorToken());
  expect(own).toHaveLength(3);
  expect(own).toContain(PRIVATE_PROMPT);
});

test("a visitor's list and page count only what the page shows", async ({
  page,
}) => {
  await page.goto("/collections", { waitUntil: "networkidle" });
  await expect(
    page.locator(`main a[href='/collections/${MIXED}']`).first(),
  ).toContainText("2 items");

  await page.goto(`/collections/${MIXED}`, { waitUntil: "networkidle" });
  await expect(
    page.getByRole("heading", { name: "All Items (2)" }),
  ).toBeVisible();
  await expect(page.locator("main a[href^='/prompts/']")).toHaveCount(1);
  await expect(page.locator("main a[href^='/skills/']")).toHaveCount(1);
  await expect(page.getByText(/unknown item|no longer available/i)).toHaveCount(
    0,
  );
});

test("while a collection's items load, the page claims no number", async ({
  page,
}) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/rest/v1/collection_items*", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`/collections/${MIXED}`);
  const heading = page.getByRole("heading", { name: /^All Items/ });
  await expect(heading).toBeVisible();
  await expect(heading).toHaveText("All Items");
  release();
  await expect(heading).toHaveText("All Items (2)");
});

test("a new public collection is filed for the content review", async () => {
  const token = await authorToken();
  const hidden = await newCollection(token, {
    owner_id: AUTHOR,
    title: "Kept to myself",
    is_public: false,
  });
  expect(hidden.status).toBe(201);
  expect(await queueRows(hidden.body[0].id)).toEqual([]);

  const shown = await newCollection(token, {
    owner_id: AUTHOR,
    title: "Shown to everyone",
    description: "First text",
    is_public: true,
  });
  expect(shown.status).toBe(201);
  const id = shown.body[0].id;
  expect(await queueRows(id)).toEqual([
    {
      item_type: "collection",
      user_id: AUTHOR,
      editor_id: AUTHOR,
      status: "pending",
      content_snapshot: "Shown to everyone\n\nFirst text",
    },
  ]);

  // A changed text is reviewed again, and the waiting row is reused.
  await api.patch(`${API}/rest/v1/collections?id=eq.${id}`, {
    headers: as(ANON, token),
    data: { description: "Second text" },
  });
  const rows = await queueRows(id);
  expect(rows).toHaveLength(1);
  expect(rows[0].content_snapshot).toBe("Shown to everyone\n\nSecond text");
});

test("a suspended account cannot publish a collection, and is told why", async ({
  page,
}) => {
  const token = await readerToken();
  const mine = await newCollection(token, {
    owner_id: READER,
    title: "Reader's own list",
    is_public: false,
  });
  expect(mine.status).toBe(201);
  const id = mine.body[0].id;

  const suspended = await api.post(`${API}/rest/v1/user_suspensions`, {
    headers: {
      ...as(SERVICE),
      Prefer: "resolution=merge-duplicates,return=representation",
    },
    data: {
      user_id: READER,
      suspended: true,
      suspended_at: new Date().toISOString(),
      suspension_reason: "collection-rules",
    },
  });
  expect(suspended.ok()).toBe(true);

  const refused = await newCollection(token, {
    owner_id: READER,
    title: "Public anyway",
    is_public: true,
  });
  expect(refused.status).toBe(403);
  expect(refused.body.message).toContain("suspended");

  // Private work goes on, and the page says why publishing does not.
  const renamed = await api.patch(`${API}/rest/v1/collections?id=eq.${id}`, {
    headers: as(ANON, token),
    data: { title: "Reader's renamed list" },
  });
  expect(renamed.ok()).toBe(true);

  await page.goto("/auth");
  await page
    .getByLabel("Email")
    .fill(process.env.QUERINO_TEST_COPY_READER_EMAIL!);
  await page
    .getByLabel("Password")
    .fill(process.env.QUERINO_TEST_COPY_READER_PASSWORD!);
  await page.getByRole("button", { name: /sign in with email/i }).click();
  await page.waitForURL(/\/library/);
  await page.goto(`/collections/${id}/edit`, { waitUntil: "networkidle" });
  await page.getByRole("switch").first().click();
  await page.getByRole("button", { name: /^save/i }).first().click();
  await expect(
    page.getByText(/This account is suspended and cannot publish/),
  ).toBeVisible();
});

// Needs an AI that flags one known word and nothing else; the test copy's own
// model decides for itself.
test("a collection that breaks the guidelines is taken down, a fine one stays", async () => {
  const word = process.env.QUERINO_TEST_FLAGGED_WORD;
  test.skip(!word, "QUERINO_TEST_FLAGGED_WORD is not set");
  const token = await authorToken();
  const ids: string[] = [];
  for (const title of [`List with ${word}`, "List of kind things"]) {
    const made = await newCollection(token, {
      owner_id: AUTHOR,
      title,
      is_public: true,
    });
    expect(made.status).toBe(201);
    ids.push(made.body[0].id);
  }
  const tick = await api.post(`${API}/functions/v1/ai-moderate-content`, {
    headers: as(SERVICE),
    data: {},
    timeout: 60_000,
  });
  expect(tick.ok()).toBe(true);
  const res = await api.get(
    `${API}/rest/v1/collections?id=in.(${ids.join(",")})&select=id,is_public`,
    { headers: as(SERVICE) },
  );
  const shown = Object.fromEntries(
    (await res.json()).map((r: { id: string; is_public: boolean }) => [
      r.id,
      r.is_public,
    ]),
  );
  expect(shown).toEqual({ [ids[0]]: false, [ids[1]]: true });
});
