import { expect, test, type Page } from "@playwright/test";

const fixtureId = (suffix: number) =>
  `0b000000-0000-4000-a000-000000000${suffix}`;
const starterPath = `/collections/${fixtureId(501)}`;
const mixedPath = `/collections/${fixtureId(502)}`;
const publicPrompt = "Explain a code diff to a reviewer";
const publicSkill = "Review a pull request for risky changes";
const privatePrompt = "Private draft of a cover note";
const promptPath = "/prompts/explain-a-code-diff-to-a-reviewer";
const skillPath = "/skills/review-a-pull-request-for-risky-changes";

function loopbackOrigin(value: string | undefined) {
  const url = new URL(value ?? "");
  expect(url.protocol).toBe("http:");
  expect(url.hostname).toBe("127.0.0.1");
  return url.origin;
}

function detailHeading(page: Page, name: string) {
  return page.getByRole("heading", { level: 1, name, exact: true });
}

function itemRegion(page: Page) {
  return page.getByRole("region", { name: "Collection items", exact: true });
}

function mixedMembership(api: string) {
  return (url: URL) =>
    url.origin === api &&
    url.pathname === "/rest/v1/collection_items" &&
    url.searchParams.get("collection_id") === `eq.${fixtureId(502)}`;
}

function mixedPromptLookup(api: string) {
  return (url: URL) =>
    url.origin === api &&
    url.pathname === "/rest/v1/prompts" &&
    (url.searchParams.get("id") ?? "").includes(fixtureId(104));
}

async function holdRequest(page: Page, matches: (url: URL) => boolean) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requested = page.waitForRequest((request) =>
    matches(new URL(request.url())),
  );
  // The second stage may never start when a baseline assertion fails.
  void requested.catch(() => {});
  await page.route(
    matches,
    async (route) => {
      await gate;
      await route.continue();
    },
    { times: 1 },
  );
  return { requested, release };
}

async function expectVisitorItems(page: Page) {
  const items = itemRegion(page);
  await expect(
    items.getByRole("heading", { name: "All Items (2)", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "All 2", exact: true }),
  ).toBeVisible();
  await expect(items.getByRole("link")).toHaveCount(2);
  await expect(items.getByRole("link").nth(0)).toHaveAttribute(
    "href",
    promptPath,
  );
  await expect(items.getByRole("link").nth(1)).toHaveAttribute(
    "href",
    skillPath,
  );
  await expect(page.getByText("Unknown item", { exact: true })).toHaveCount(0);
  await expect(page.getByText(privatePrompt, { exact: true })).toHaveCount(0);
}

test.beforeEach(async ({ baseURL }) => {
  loopbackOrigin(baseURL);
  loopbackOrigin(process.env.QUERINO_TEST_COPY_API_URL);
});

test("visitor sees only readable collection items, in membership order", async ({
  page,
}, testInfo) => {
  const api = loopbackOrigin(process.env.QUERINO_TEST_COPY_API_URL);
  const membership = await holdRequest(page, mixedMembership(api));
  const details = await holdRequest(page, mixedPromptLookup(api));

  try {
    await page.goto(mixedPath);
    const items = itemRegion(page);
    for (const [stage, request] of [
      ["membership", membership],
      ["details", details],
    ] as const) {
      await request.requested;
      await expect(detailHeading(page, "Code review set")).toBeVisible();
      await expect(items.getByRole("status")).toHaveText(
        "Loading collection items",
      );
      await expect(items.getByRole("heading")).toHaveText("All Items");
      await expect(
        page.getByRole("tab", { name: "All", exact: true }),
      ).toBeVisible();
      await expect(items.getByRole("link")).toHaveCount(0);
      await expect(items.getByText(/empty|Unknown item/)).toHaveCount(0);
      await items.screenshot({
        path: testInfo.outputPath(`${stage}-held.png`),
      });
      request.release();
    }
  } finally {
    membership.release();
    details.release();
  }

  await expectVisitorItems(page);
  for (const [tab, title] of [
    ["Prompts", publicPrompt],
    ["Skills", publicSkill],
  ]) {
    await page.getByRole("tab", { name: `${tab} 1`, exact: true }).click();
    const items = itemRegion(page);
    await expect(
      items.getByRole("heading", { name: `${tab} (1)`, exact: true }),
    ).toBeVisible();
    await expect(items.getByRole("link")).toHaveCount(1);
    await items.getByRole("link", { name: new RegExp(title) }).click();
    await expect(detailHeading(page, title)).toBeVisible();
    await page.goto(mixedPath);
    await expectVisitorItems(page);
  }
});

test("owner retains the private collection member until sign-out", async ({
  page,
}) => {
  const api = loopbackOrigin(process.env.QUERINO_TEST_COPY_API_URL);
  // Keep the seeded credentials on the configured local copy even if the app was built against another backend.
  await page.route(
    (url) => url.pathname.includes("/auth/v1/"),
    (route) =>
      new URL(route.request().url()).origin === api
        ? route.continue()
        : route.abort(),
  );
  await page.goto("/auth");
  await page
    .getByLabel("Email", { exact: true })
    .fill(process.env.QUERINO_TEST_COPY_AUTHOR_EMAIL!);
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.QUERINO_TEST_COPY_AUTHOR_PASSWORD!);
  await page.getByRole("button", { name: "Sign In with Email" }).click();
  await expect(page).not.toHaveURL(/\/auth(?:[/?#]|$)/);

  await page.goto(mixedPath);
  const items = itemRegion(page);
  await expect(
    items.getByRole("heading", { name: "All Items (3)", exact: true }),
  ).toBeVisible();
  await expect(items.getByRole("link")).toHaveCount(3);
  await expect(items.getByText(privatePrompt, { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await expect(page.getByText(privatePrompt, { exact: true })).toBeVisible();

  await page.goto(mixedPath);
  await expect(items.getByText(privatePrompt, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign Out", exact: true }).click();
  await expect(page).toHaveURL(
    `${loopbackOrigin(process.env.QUERINO_TEST_APP_URL)}/`,
  );
  await page.goBack();
  await expectVisitorItems(page);
});

for (const [stage, match] of [
  ["membership read", mixedMembership],
  ["artifact lookup", mixedPromptLookup],
] as const) {
  test(`a failed ${stage} leaves visitor totals unavailable`, async ({
    page,
  }) => {
    const api = loopbackOrigin(process.env.QUERINO_TEST_COPY_API_URL);
    let attempts = 0;
    await page.route(match(api), async (route) => {
      attempts++;
      await route.fulfill({
        status: 500,
        headers: { "access-control-allow-origin": "*" },
        json: { message: "Collection request failed" },
      });
    });
    await page.goto(mixedPath);
    const items = itemRegion(page);
    await expect(items.getByRole("alert")).toHaveText(
      "Failed to load collection items.",
    );
    expect(attempts).toBe(2);
    await expect(items.getByRole("status")).toHaveCount(0);
    await expect(items.getByRole("heading")).toHaveText("All Items");
    await expect(
      page.getByRole("tab", { name: "All", exact: true }),
    ).toBeVisible();
    await expect(items.getByRole("link")).toHaveCount(0);
    await expect(items.getByText("This collection is empty")).toHaveCount(0);
  });
}

function fixtureHeaders() {
  const key = process.env.QUERINO_TEST_COPY_SERVICE_ROLE_KEY;
  if (!key)
    throw new Error("Load the test copy exports before running this test");
  return { apikey: key, Authorization: `Bearer ${key}` };
}

async function withFixtureCleanup(
  run: () => Promise<void>,
  cleanup: () => Promise<void>,
) {
  let passed = false;
  try {
    await run();
    passed = true;
  } finally {
    try {
      await cleanup();
    } catch (error) {
      if (passed) throw error;
      console.error("Fixture cleanup also failed", error);
    }
  }
}

test("a collection with no members settles at zero", async ({
  page,
  request,
}) => {
  const api = loopbackOrigin(process.env.QUERINO_TEST_COPY_API_URL);
  const headers = fixtureHeaders();
  const collections = `${api}/rest/v1/collections`;
  const id = crypto.randomUUID();
  const setup = await request.post(collections, {
    headers,
    data: {
      id,
      owner_id: process.env.QUERINO_TEST_COPY_AUTHOR_ID,
      title: "Empty collection",
      is_public: true,
    },
  });
  expect(setup.status()).toBe(201);
  await withFixtureCleanup(
    async () => {
      await page.goto(`/collections/${id}`);
      const items = itemRegion(page);
      await expect(items.getByText("This collection is empty")).toBeVisible();
      await expect(
        items.getByRole("heading", { name: "All Items (0)", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("tab", { name: "All 0", exact: true }),
      ).toBeVisible();
    },
    async () => {
      const cleanup = await request.delete(`${collections}?id=eq.${id}`, {
        headers,
      });
      expect(cleanup.status()).toBe(204);
    },
  );
});

test("seeded public catalog listing and sitemap destinations open", async ({
  page,
  baseURL,
}) => {
  const origin = loopbackOrigin(baseURL);
  const kits = [
    ["Launch week prompt kit", "/prompt-kits/launch-week-prompt-kit"],
    ["Interview practice kit", "/prompt-kits/interview-practice-kit"],
  ] as const;
  const collections = [
    ["Starter collection", starterPath],
    ["Code review set", mixedPath],
  ] as const;

  for (const [listing, entries] of [
    ["/prompt-kits", kits],
    ["/discover", kits],
    ["/collections", collections],
  ] as const) {
    for (const [title, path] of entries) {
      await page.goto(listing);
      if (listing === "/discover") {
        await page
          .getByRole("tab", { name: "Prompt Kits", exact: true })
          .click();
      }
      const link = page
        .getByRole("main")
        .locator(`a[href="${path}"]`)
        .filter({ hasText: title });
      await expect(link).toBeVisible();
      await link.click();
      await expect(page).toHaveURL(`${origin}${path}`);
      await expect(detailHeading(page, title)).toBeVisible();
      console.log(`${listing} → ${path}: ${title}`);
    }
  }

  const sitemap = await page.request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  const entries = await page.evaluate(
    (xml) => {
      const parsed = new DOMParser().parseFromString(xml, "application/xml");
      const namespace = "http://www.sitemaps.org/schemas/sitemap/0.9";
      const root = parsed.documentElement;
      if (root.localName !== "urlset" || root.namespaceURI !== namespace) {
        throw new Error("Expected a sitemap-standard urlset root");
      }
      return Array.from(
        root.getElementsByTagNameNS(namespace, "url"),
        (entry) => ({
          loc: entry.getElementsByTagNameNS(namespace, "loc")[0]?.textContent,
          lastmod: entry.getElementsByTagNameNS(namespace, "lastmod")[0]
            ?.textContent,
        }),
      );
    },
    await sitemap.text(),
  );

  for (const [title, path] of [...kits, ...collections]) {
    const [entry] = entries.filter(({ loc }) => loc === `${origin}${path}`);
    expect(entry, `Sitemap entry for ${path}`).toBeDefined();
    if (path.startsWith("/collections/")) {
      expect(entry.lastmod).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    const response = await page.goto(entry.loc!);
    expect(response?.status()).toBe(200);
    expect(response?.request().redirectedFrom()).toBeNull();
    await expect(detailHeading(page, title)).toBeVisible();
    console.log(
      `sitemap → ${path}: HTTP 200, ${title}, lastmod ${entry.lastmod}`,
    );
    if (path === starterPath) {
      await expect(
        page.getByRole("heading", { name: "All Items (4)", exact: true }),
      ).toBeVisible();
      for (const name of [
        "Summarise a meeting transcript",
        publicSkill,
        "Weekly research digest",
        kits[0][0],
      ]) {
        await expect(
          page.getByRole("main").getByRole("link", { name: new RegExp(name) }),
        ).toBeVisible();
      }
    }
  }
});

test("returning visitors recheck visibility across all collection item kinds", async ({
  page,
  request,
}) => {
  const api = loopbackOrigin(process.env.QUERINO_TEST_COPY_API_URL);
  const headers = fixtureHeaders();
  const artifacts = [
    ["prompts", 101, "is_public", "Summarise a meeting transcript"],
    ["skills", 201, "published", publicSkill],
    ["workflows", 301, "published", "Weekly research digest"],
    ["prompt_kits", 401, "published", "Launch week prompt kit"],
  ] as const;
  async function setVisibility(visible: boolean) {
    const responses = await Promise.all(
      artifacts.map(([table, suffix, column]) =>
        request.patch(`${api}/rest/v1/${table}?id=eq.${fixtureId(suffix)}`, {
          headers,
          data: { [column]: visible },
        }),
      ),
    );
    for (const response of responses) expect(response.status()).toBe(204);
  }

  await withFixtureCleanup(
    async () => {
      await page.goto(starterPath);
      const items = itemRegion(page);
      await expect(items.getByRole("heading")).toHaveText("All Items (4)");
      for (const [, , , title] of artifacts) {
        await expect(
          items.getByRole("link", { name: new RegExp(title) }),
        ).toBeVisible();
      }
      await page.getByRole("button", { name: "Back to Collections" }).click();
      await setVisibility(false);
      const membership = await holdRequest(
        page,
        (url) =>
          url.origin === api &&
          url.pathname === "/rest/v1/collection_items" &&
          url.searchParams.get("collection_id") === `eq.${fixtureId(501)}`,
      );
      try {
        await page.getByRole("link", { name: /Starter collection/ }).click();
        await membership.requested;
        await expect(items.getByRole("status")).toHaveText(
          "Loading collection items",
        );
        await expect(items.getByRole("heading")).toHaveText("All Items");
        await expect(items.getByRole("link")).toHaveCount(0);
      } finally {
        membership.release();
      }
      await expect(items.getByRole("heading")).toHaveText("All Items (0)");
      await expect(items.getByRole("link")).toHaveCount(0);
      for (const [, , , title] of artifacts) {
        await expect(items.getByText(title, { exact: true })).toHaveCount(0);
      }
    },
    () => setVisibility(true),
  );
});

test("a visitor can open a prompt whose slug is a reserved route", async ({
  page,
  request,
}) => {
  const api = loopbackOrigin(process.env.QUERINO_TEST_COPY_API_URL);
  const headers = fixtureHeaders();
  async function setSlug(slug: string) {
    const response = await request.patch(
      `${api}/rest/v1/prompts?id=eq.${fixtureId(102)}`,
      { headers, data: { slug } },
    );
    expect(response.status()).toBe(204);
  }

  await withFixtureCleanup(
    async () => {
      await setSlug("wizard");
      await page.goto(mixedPath);
      await itemRegion(page)
        .getByRole("link", { name: new RegExp(publicPrompt) })
        .click();
      await expect(detailHeading(page, publicPrompt)).toBeVisible();
    },
    () => setSlug("explain-a-code-diff-to-a-reviewer"),
  );
});

test("visitor totals include members beyond the first page and detail batch", async ({
  page,
}) => {
  const api = loopbackOrigin(process.env.QUERINO_TEST_COPY_API_URL);
  const kinds = [
    [
      "prompt",
      "prompts",
      101,
      "Summarise a meeting transcript",
      "/prompts/summarise-a-meeting-transcript",
    ],
    ["skill", "skills", 201, publicSkill, skillPath],
    [
      "workflow",
      "workflows",
      301,
      "Weekly research digest",
      "/workflows/weekly-research-digest",
    ],
    [
      "prompt_kit",
      "prompt_kits",
      401,
      "Launch week prompt kit",
      "/prompt-kits/launch-week-prompt-kit",
    ],
  ] as const;
  const member = (item_type: string, item_id: string, sort_order: number) => ({
    id: crypto.randomUUID(),
    collection_id: fixtureId(501),
    item_type,
    item_id,
    sort_order,
  });
  const hidden = Array.from({ length: 1000 }, (_, index) =>
    member(kinds[index % kinds.length][0], crypto.randomUUID(), index),
  );
  const rows = [
    ...hidden,
    member("claw", crypto.randomUUID(), hidden.length),
    ...kinds.map(([kind, , suffix], index) =>
      member(kind, fixtureId(suffix), hidden.length + index + 1),
    ),
  ];
  const headers = { "access-control-allow-origin": "*" };
  await page.route(
    (url) =>
      url.origin === api &&
      url.pathname === "/rest/v1/collection_items" &&
      url.searchParams.get("collection_id") === `eq.${fixtureId(501)}`,
    async (route) => {
      const params = new URL(route.request().url()).searchParams;
      const offset = Number(params.get("offset") ?? 0);
      const limit = Number(params.get("limit") ?? 1000);
      await route.fulfill({
        headers,
        json: rows.slice(offset, offset + Math.min(limit, 1000)),
      });
    },
  );
  for (const [, table, suffix] of kinds) {
    await page.route(
      (url) =>
        url.origin === api &&
        url.pathname === `/rest/v1/${table}` &&
        (url.searchParams.get("id") ?? "").startsWith("in."),
      async (route) => {
        const ids = new URL(route.request().url()).searchParams.get("id")!;
        if (ids.split(",").length > 100) {
          await route.fulfill({
            status: 414,
            headers,
            json: { message: "URI too long" },
          });
        } else if (ids.includes(fixtureId(suffix))) {
          await route.continue();
        } else {
          await route.fulfill({ headers, json: [] });
        }
      },
    );
  }
  await page.goto(starterPath);
  const items = itemRegion(page);
  await expect(items.getByRole("heading")).toHaveText("All Items (4)");
  await expect(items.getByRole("link")).toHaveCount(kinds.length);
  for (const [index, [, , , title, path]] of kinds.entries()) {
    const link = items.getByRole("link").nth(index);
    await expect(link).toContainText(title);
    await expect(link).toHaveAttribute("href", path);
  }
});
