import { expect, test, type APIRequestContext } from "@playwright/test";

// Run against a disposable test copy with harness/test-copy.sh env exported.
// Provision via the local service role. The assertions use visitor REST and the browser.
const kinds = [
  [
    "prompts",
    "prompts",
    101,
    111,
    "summarise-a-meeting-transcript",
    "ask-for-a-second-opinion",
    "Ask for a second opinion",
  ],
  [
    "skills",
    "skills",
    201,
    211,
    "review-a-pull-request-for-risky-changes",
    "check-a-recipe-for-missing-steps",
    "Check a recipe for missing steps",
  ],
  [
    "workflows",
    "workflows",
    301,
    311,
    "weekly-research-digest",
    "morning-inbox-sweep",
    "Morning inbox sweep",
  ],
  [
    "prompt_kits",
    "prompt-kits",
    401,
    411,
    "launch-week-prompt-kit",
    "interview-practice-kit",
    "Interview practice kit",
  ],
] as const;

const fixtureId = (suffix: number) =>
  `0b000000-0000-4000-a000-000000000${suffix}`;
const embedding = JSON.stringify([1, ...Array<number>(1535).fill(0)]);
const teamId = fixtureId(901);

function localUrl(value: string | undefined) {
  const url = new URL(value ?? "");
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1") {
    throw new Error("Run this test only against the loopback test copy");
  }
  return url.origin;
}

async function rest(
  request: APIRequestContext,
  path: string,
  method: "POST" | "PATCH",
  data: Record<string, unknown>,
  asService = false,
) {
  const origin = localUrl(process.env.QUERINO_TEST_COPY_API_URL);
  const key = asService
    ? process.env.QUERINO_TEST_COPY_SERVICE_ROLE_KEY
    : process.env.QUERINO_TEST_COPY_ANON_KEY;
  const response = await request.fetch(`${origin}/rest/v1/${path}`, {
    method,
    data,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      ...(method === "POST" && asService
        ? { Prefer: "resolution=ignore-duplicates" }
        : {}),
    },
  });
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(
    true,
  );
  return response;
}

test.beforeAll(async ({ request, baseURL }) => {
  const app = localUrl(baseURL);
  // Check the actual app's public client points at this copy before using it.
  const script = await request.get(
    `${app}/src/integrations/supabase/client.ts`,
  );
  expect(await script.text()).toContain(
    localUrl(process.env.QUERINO_TEST_COPY_API_URL),
  );
  await rest(
    request,
    "teams",
    "POST",
    {
      id: teamId,
      name: "Similar Items test team",
      owner_id: process.env.QUERINO_TEST_COPY_AUTHOR_ID,
    },
    true,
  );
});

for (const [
  table,
  kind,
  source,
  match,
  sourceSlug,
  matchSlug,
  title,
] of kinds) {
  test(`${kind}: exact RPC slug, first response, card click and visibility`, async ({
    page,
    request,
  }, testInfo) => {
    const sourceId = fixtureId(source);
    const matchId = fixtureId(match);
    const sourcePath = `/${kind}/${sourceSlug}`;
    const publicColumn = table === "prompts" ? "is_public" : "published";
    const patch = (id: string, data: Record<string, unknown>) =>
      rest(request, `${table}?id=eq.${id}`, "PATCH", data, true);
    const similar = async (id: string) => {
      const response = await rest(request, `rpc/get_similar_${table}`, "POST", {
        target_id: id,
        match_limit: 6,
      });
      expect(response.status()).toBe(200);
      return response.json();
    };

    await patch(sourceId, { embedding });
    await patch(matchId, { embedding });
    const delimiterSlug = "related/é#question?practice";
    const slugless = table === "prompt_kits" ? null : "";
    const cases: Array<[string | null, string]> = [
      [matchSlug, `/${kind}/${matchSlug}`],
      [delimiterSlug, `/${kind}/related%2F%C3%A9%23question%3Fpractice`],
      ["new", `/${kind}/by-slug/new`],
      [sourceId, `/${kind}/by-slug/${sourceId}`],
      [slugless, `/${kind}/${matchId}`],
    ];
    if (table === "prompts") cases.push(["wizard", "/prompts/by-slug/wizard"]);

    try {
      const legacy = await page.request.get(`/${kind}/${sourceId}`, {
        maxRedirects: 0,
      });
      expect(legacy.status()).toBe(301);
      expect(legacy.headers().location).toBe(sourcePath);
      for (const [slug, path] of cases) {
        await test.step(`slug ${JSON.stringify(slug)} → ${path}`, async () => {
          await patch(matchId, { slug });
          expect(await similar(sourceId)).toContainEqual(
            expect.objectContaining({ id: matchId, slug, team_id: null }),
          );

          await page.goto(sourcePath);
          const card = page.getByRole("link", { name: new RegExp(title) });
          await expect(card).toHaveAttribute("href", path);
          const direct = await page.request.get(path, { maxRedirects: 0 });
          expect(direct.status()).toBe(200);
          expect(await direct.text()).toContain(title);
          await card.click();
          await expect(page).toHaveURL(new URL(path, page.url()).href);
          await expect(
            page.getByRole("heading", { level: 1, name: title, exact: true }),
          ).toBeVisible();
          if (
            table === "prompt_kits" &&
            (slug === matchSlug || slug === null)
          ) {
            await page.screenshot({
              path: testInfo.outputPath(slug ? "kit-slug.png" : "kit-id.png"),
            });
          }
          console.log(
            `${kind}: ${JSON.stringify(slug)} → ${path} HTTP 200, correct heading`,
          );
        });
      }

      for (const state of [
        { [publicColumn]: false, team_id: null },
        { [publicColumn]: true, team_id: teamId },
      ]) {
        await patch(matchId, { slug: "new", ...state });
        expect(await similar(sourceId)).not.toContainEqual(
          expect.objectContaining({ id: matchId }),
        );
        expect(await similar(matchId)).toEqual([]);
        // Published team rows can be readable through existing detail RLS, but
        // still never belong in Similar Items. Verify nonpublic team rows too.
        if (state.team_id) await patch(matchId, { [publicColumn]: false });
        const hidden = await page.request.get(`/${kind}/by-slug/new`, {
          maxRedirects: 0,
        });
        expect(hidden.status()).toBe(404);
        const recommendations = page.waitForResponse(
          (response) =>
            response.url().includes(`/rest/v1/rpc/get_similar_${table}`) &&
            response.ok(),
        );
        await page.goto(sourcePath);
        await recommendations;
        await expect(
          page.getByRole("link", { name: new RegExp(title) }),
        ).toHaveCount(0);
        console.log(
          `${kind}: ${state.team_id ? "team" : "private"} match excluded and slug-only route returned 404`,
        );
      }
    } finally {
      await patch(matchId, {
        slug: matchSlug,
        [publicColumn]: true,
        team_id: null,
      });
    }
  });
}

for (const account of ["AUTHOR", "READER"]) {
  test(`a signed-in ${account === "AUTHOR" ? "premium" : "free"} member sees all four sections`, async ({
    page,
    request,
  }) => {
    const role = account === "AUTHOR" ? "premium" : "free";
    if (role === "premium") {
      await rest(
        request,
        `user_roles?user_id=eq.${process.env.QUERINO_TEST_COPY_AUTHOR_ID}`,
        "PATCH",
        { role },
        true,
      );
    }

    await page.goto("/auth");
    await page
      .getByLabel("Email", { exact: true })
      .fill(process.env[`QUERINO_TEST_COPY_${account}_EMAIL`]!);
    await page
      .getByLabel("Password", { exact: true })
      .fill(process.env[`QUERINO_TEST_COPY_${account}_PASSWORD`]!);
    const signedIn = page.waitForResponse(
      (response) =>
        response.url().includes("/auth/v1/token?grant_type=password") &&
        response.ok(),
    );
    await page.getByRole("button", { name: "Sign In with Email" }).click();
    const { access_token: token } = await (await signedIn).json();
    await expect(page).not.toHaveURL(/\/auth(?:[/?#]|$)/);

    for (const [
      table,
      kind,
      source,
      match,
      sourceSlug,
      matchSlug,
      title,
    ] of kinds) {
      await rest(
        request,
        `${table}?id=in.(${fixtureId(source)},${fixtureId(match)})`,
        "PATCH",
        { embedding },
        true,
      );
      const recommendations = page.waitForResponse(
        (response) =>
          response.url().includes(`/rest/v1/rpc/get_similar_${table}`) &&
          response.ok(),
      );
      await page.goto(`/${kind}/${sourceSlug}`);
      const headers = await (await recommendations).request().allHeaders();
      expect(headers.authorization === `Bearer ${token}`).toBe(true);
      await expect(
        page.getByRole("link", { name: new RegExp(title) }),
      ).toHaveAttribute("href", `/${kind}/${matchSlug}`);
      console.log(`${kind}: signed-in ${role} member sees the matching card`);
    }
  });
}
