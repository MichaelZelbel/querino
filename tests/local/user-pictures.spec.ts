import {
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
} from "@playwright/test";

// Run against a disposable test copy, as the other files here.
//
// A kit's prose and an item's insights are text its author controls. A picture in
// them was drawn, so the author's own server saw every visitor who opened the page.

const API = process.env.QUERINO_TEST_COPY_API_URL!;
const SERVICE = process.env.QUERINO_TEST_COPY_SERVICE_ROLE_KEY!;
const AUTHOR = process.env.QUERINO_TEST_COPY_AUTHOR_ID!;
const READER = process.env.QUERINO_TEST_COPY_READER_ID!;
const role = `${API}/rest/v1/user_roles?user_id=eq.${READER}`;
const SLUG = "user-pictures-kit";
const PIXEL = "https://strange-server.example/pixel.png";
const headers = {
  apikey: SERVICE,
  Authorization: `Bearer ${SERVICE}`,
  Prefer: "return=representation",
};

let api: APIRequestContext;
let kit: string;

test.beforeAll(async () => {
  api = await playwrightRequest.newContext();
  const res = await api.post(`${API}/rest/v1/prompt_kits`, {
    headers,
    data: {
      title: "Kit with a picture",
      slug: SLUG,
      description: "Invented for this test.",
      content: `Read this first ![logo](${PIXEL}) and go on.\n\n## Prompt: One\n\nSay hello.\n`,
      category: "writing",
      author_id: AUTHOR,
      published: true,
    },
  });
  expect(res.ok(), await res.text()).toBe(true);
  kit = (await res.json())[0].id;
  const insights = await api.post(`${API}/rest/v1/ai_insights`, {
    headers,
    data: {
      item_type: "prompt_kit",
      item_id: kit,
      summary: `A summary ![chart](${PIXEL}?insights)`,
    },
  });
  expect(insights.ok(), await insights.text()).toBe(true);
  // Insights are shown to premium members only.
  const granted = await api.patch(role, {
    headers,
    data: { role: "premium" },
  });
  expect(granted.ok(), await granted.text()).toBe(true);
});

test.afterAll(async () => {
  await api.patch(role, { headers, data: { role: "free" } });
  if (kit) {
    await api.delete(`${API}/rest/v1/ai_insights?item_id=eq.${kit}`, {
      headers,
    });
    await api.delete(`${API}/rest/v1/prompt_kits?id=eq.${kit}`, { headers });
  }
  await api.dispose();
});

test("a picture an author wrote is a link, and no visitor's browser calls its server", async ({
  page,
}) => {
  const called: string[] = [];
  await page.route("https://strange-server.example/**", (route) => {
    called.push(route.request().url());
    return route.abort();
  });
  await page.addInitScript(() =>
    localStorage.setItem("querino-consent", "essential"),
  );
  await page.goto(`/auth?redirect=/prompt-kits/${SLUG}`);
  await page
    .getByLabel("Email")
    .fill(process.env.QUERINO_TEST_COPY_READER_EMAIL!);
  await page
    .getByLabel("Password")
    .fill(process.env.QUERINO_TEST_COPY_READER_PASSWORD!);
  await page.getByRole("button", { name: /sign in with email/i }).click();
  await page.waitForURL(`**/prompt-kits/${SLUG}`);
  const link = page.getByRole("link", { name: "Image: logo" });
  await expect(link).toHaveAttribute("href", PIXEL);
  await expect(link).toHaveAttribute("rel", /nofollow/);
  const chart = page.getByRole("link", { name: "Image: chart" });
  await expect(chart).toBeVisible();
  expect(called).toEqual([]);
});
