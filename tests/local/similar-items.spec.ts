import {
  expect,
  test,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";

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
  method: "GET" | "POST" | "PATCH",
  data: Record<string, unknown> | undefined,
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

type ChangeFixtureField = (
  table: "skills" | "workflows" | "prompt_kits" | "user_roles",
  filter: string,
  field: "slug" | "role",
  value: string,
) => Promise<void>;

const memberTest = test.extend<{ changeFixtureField: ChangeFixtureField }>({
  changeFixtureField: async ({ request }, provide) => {
    const restores: Array<() => Promise<void>> = [];
    await provide(async (table, filter, field, value) => {
      const read = async (rowFilter: string) => {
        const response = await rest(
          request,
          `${table}?${rowFilter}&select=id,${field}`,
          "GET",
          undefined,
          true,
        );
        return response.json();
      };
      let restore: (() => Promise<void>) | undefined;
      const write = (async () => {
        const original: Array<{ id: string } & Record<string, string | null>> =
          await read(filter);
        expect(original, `fixture ${table}?${filter}`).toHaveLength(1);
        const rowFilter = `id=eq.${original[0].id}`;
        const patch = (value: string | null) =>
          rest(
            request,
            `${table}?${rowFilter}`,
            "PATCH",
            { [field]: value },
            true,
          );

        restore = async () => {
          await patch(original[0][field]);
          expect(
            await read(rowFilter),
            `restored ${table}?${rowFilter}`,
          ).toEqual(original);
        };
        await patch(value);
      })();

      restores.push(async () => {
        // The test may time out during the snapshot read or the mutation.
        await Promise.allSettled([write]);
        await restore?.();
      });
      await write;
    });

    // Fixture teardown has its own timeout budget and runs before request disposal.
    const results = await Promise.allSettled(
      restores.map((restore) => restore()),
    );
    const failures = results.filter((result) => result.status === "rejected");
    if (failures.length) {
      throw new AggregateError(
        failures.map((failure) => failure.reason),
        failures.map((failure) => String(failure.reason)).join("\n"),
      );
    }
  },
});

async function clickAndObserveTransition(
  page: Page,
  card: Locator,
  table: string,
  slug: string,
  path: string,
  title: string,
  pendingScreenshot?: string,
) {
  const destinationQuery = (url: URL) =>
    url.pathname === `/rest/v1/${table}` &&
    url.searchParams.get("slug") === `eq.${slug}`;
  let release: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(destinationQuery, async (route) => {
    await held;
    await route.continue();
  });

  // Observe every rendered state from the URL change through arrival. Hold
  // the real request so even a fast local database cannot hide a stale page.
  const samples = await page.evaluateHandle(
    ({ path, title }) => {
      const headings: string[] = [];
      function sample() {
        if (location.pathname === path) {
          const heading =
            document.querySelector("main h1")?.textContent?.trim() ?? "";
          headings.push(heading);
          if (heading === title) return;
        }
        requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
      return headings;
    },
    { path, title },
  );

  try {
    await Promise.all([
      page.waitForRequest((request) =>
        destinationQuery(new URL(request.url())),
      ),
      card.click(),
    ]);
    await expect(page).toHaveURL(new URL(path, page.url()).href);
    await expect
      .poll(() => samples.evaluate((frames) => frames.length))
      .toBeGreaterThanOrEqual(8);
    if (pendingScreenshot) await page.screenshot({ path: pendingScreenshot });
    release();
    await expect
      .poll(() => samples.evaluate((frames) => frames.at(-1)))
      .toBe(title);
    const headings = await samples.jsonValue();
    expect([...new Set(headings.slice(0, -1))]).toEqual([""]);
    console.log(
      `${table}: ${headings.length - 1} destination frames without a heading, then "${title}"`,
    );
  } finally {
    release();
    await page.unroute(destinationQuery);
    await samples.dispose();
  }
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
      ["new", `/${kind}/by-slug/new/view`],
      [sourceId, `/${kind}/by-slug/${sourceId}/view`],
      [slugless, `/${kind}/${matchId}`],
    ];
    if (table === "prompts")
      cases.push(["wizard", "/prompts/by-slug/wizard/view"]);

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
          if (slug === "new") {
            const oldAddress = await page.request.get(`/${kind}/${matchId}`, {
              maxRedirects: 0,
            });
            expect(oldAddress.status()).toBe(301);
            expect(oldAddress.headers().location).toBe(path);
          }
          if (
            slug === matchSlug ||
            (table === "prompt_kits" && slug === "new")
          ) {
            await clickAndObserveTransition(
              page,
              card,
              table,
              slug,
              path,
              title,
              table === "prompt_kits" && slug === matchSlug
                ? testInfo.outputPath("kit-pending.png")
                : undefined,
            );
          } else {
            await card.click();
          }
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
        const hidden = await page.request.get(`/${kind}/by-slug/new/view`, {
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
  const role = account === "AUTHOR" ? "premium" : "free";
  const name = `a signed-in ${role} member sees all four sections`;
  memberTest(name, async ({ page, request, changeFixtureField }) => {
    if (role === "premium") {
      await changeFixtureField(
        "user_roles",
        `user_id=eq.${process.env.QUERINO_TEST_COPY_AUTHOR_ID}`,
        "role",
        role,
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

      if (account === "AUTHOR" && table !== "prompts") {
        await test.step(`${kind}: owner can edit an item with slug by-slug`, async () => {
          await changeFixtureField(
            table,
            `id=eq.${fixtureId(source)}`,
            "slug",
            "by-slug",
          );
          await page.goto(`/${kind}/by-slug`);
          const sourceTitle = await page
            .getByRole("heading", { level: 1 })
            .innerText();
          const edit = page.getByRole("link", {
            name: /^Edit (Prompt|Skill|Workflow|Kit)$/,
          });
          await expect(edit).toHaveAttribute("href", `/${kind}/by-slug/edit`);
          await edit.click();
          await expect(page).toHaveURL(
            new URL(`/${kind}/by-slug/edit`, page.url()).href,
          );
          await expect(page.getByLabel("Title *", { exact: true })).toHaveValue(
            sourceTitle,
          );
          console.log(
            `${kind}: owner Edit link opened the editor with "${sourceTitle}"`,
          );
        });
      }
    }
  });
}
