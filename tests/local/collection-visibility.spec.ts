import type { CollectionItem } from "../../src/types/collection";
import { expect, test, type Page } from "@playwright/test";

const fixtureId = (suffix: number) =>
  `0b000000-0000-4000-a000-${String(suffix).padStart(12, "0")}`;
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
    await expectItemLoadFailure(page);
    expect(attempts).toBe(2);
  });
}

async function expectItemLoadFailure(page: Page) {
  const items = itemRegion(page);
  await expect(items.getByRole("alert")).toHaveText(
    "Failed to load collection items.",
  );
  await expect(items.getByRole("status")).toHaveCount(0);
  await expect(items.getByRole("heading")).toHaveText("All Items");
  await expect(
    page.getByRole("tab", { name: "All", exact: true }),
  ).toBeVisible();
  await expect(items.getByRole("link")).toHaveCount(0);
  await expect(items.getByText("This collection is empty")).toHaveCount(0);
}

async function writeFixture(
  phase: "setup" | "restore",
  method: "POST" | "PATCH" | "DELETE",
  table: string,
  expectedStatus: number,
  options: { id?: string; data?: object },
) {
  const api = loopbackOrigin(process.env.QUERINO_TEST_COPY_API_URL);
  const key = process.env.QUERINO_TEST_COPY_SERVICE_ROLE_KEY;
  if (!key)
    throw new Error("Load the test copy exports before running this test");
  const target = new URL(`/rest/v1/${table}`, api);
  if (options.id) target.searchParams.set("id", `eq.${options.id}`);
  const operation = `Fixture ${phase} ${method} ${table}`;
  // Keep privileged writes outside Playwright's request logging and tracing.
  const response = await fetch(target, {
    method,
    body: JSON.stringify(options.data),
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
  }).catch(() => {
    throw new Error(`${operation} failed in transport`);
  });
  expect(response.status, operation).toBe(expectedStatus);
}

async function withFixtureCleanup(
  run: () => Promise<void>,
  cleanup: () => Promise<void>,
) {
  try {
    await run();
  } catch (error) {
    await cleanup().catch((cleanupError) => {
      console.error("Fixture cleanup also failed", cleanupError);
    });
    throw error;
  }
  await cleanup();
}

test("a collection with no members settles at zero", async ({ page }) => {
  const id = crypto.randomUUID();
  await withFixtureCleanup(
    async () => {
      await writeFixture("setup", "POST", "collections", 201, {
        data: {
          id,
          owner_id: process.env.QUERINO_TEST_COPY_AUTHOR_ID,
          title: "Empty collection",
          is_public: true,
        },
      });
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
    () => writeFixture("restore", "DELETE", "collections", 204, { id }),
  );
});

function sitemapEntries(xml: string) {
  const parsed = new DOMParser().parseFromString(xml, "application/xml");
  const namespace = "http://www.sitemaps.org/schemas/sitemap/0.9";
  const root = parsed.documentElement;
  if (root.localName !== "urlset" || root.namespaceURI !== namespace) {
    throw new Error("Expected a sitemap-standard urlset root");
  }
  const childrenNamed = (parent: Element, name: string) =>
    Array.from(parent.children).filter(
      (child) => child.localName === name && child.namespaceURI === namespace,
    );
  const field = (entry: Element, name: string) => {
    const fields = childrenNamed(entry, name);
    if (fields.length === 1 && fields[0].childElementCount === 0) {
      return fields[0].textContent;
    }
  };
  return childrenNamed(root, "url").map((entry) => ({
    loc: field(entry, "loc"),
    lastmod: field(entry, "lastmod"),
  }));
}

test("catalog evidence requires direct sitemap elements", async ({ page }) => {
  const loc = "https://example.com/collections/example";
  const lastmod = "2026-01-11";
  const locationField = `<loc>${loc}</loc>`;
  const dateField = `<lastmod>${lastmod}</lastmod>`;
  const url = `<url>${locationField}${dateField}</url>`;
  for (const [content, expected] of [
    [url, [{ loc, lastmod }]],
    [`<wrapper>${url}</wrapper>`, []],
    [
      `<url><wrapper>${locationField}</wrapper>${dateField}</url>`,
      [{ loc: undefined, lastmod }],
    ],
    [
      `<url>${locationField}<wrapper>${dateField}</wrapper></url>`,
      [{ loc, lastmod: undefined }],
    ],
  ] as const) {
    const xml = `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${content}</urlset>`;
    expect(await page.evaluate(sitemapEntries, xml)).toEqual(expected);
  }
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
  const entries = await page.evaluate(sitemapEntries, await sitemap.text());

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
}) => {
  const api = loopbackOrigin(process.env.QUERINO_TEST_COPY_API_URL);
  const artifacts = [
    ["prompts", 101, "is_public", "Summarise a meeting transcript"],
    ["skills", 201, "published", publicSkill],
    ["workflows", 301, "published", "Weekly research digest"],
    ["prompt_kits", 401, "published", "Launch week prompt kit"],
  ] as const;
  async function setVisibility(visible: boolean) {
    const writes = await Promise.allSettled(
      artifacts.map(async ([table, suffix, column]) => {
        await writeFixture(visible ? "restore" : "setup", "PATCH", table, 204, {
          id: fixtureId(suffix),
          data: { [column]: visible },
        });
      }),
    );
    const failed = writes.filter((write) => write.status === "rejected");
    if (failed.length) {
      throw new AggregateError(
        failed.map(({ reason }) => reason),
        "Seeded visibility update failed",
      );
    }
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
}) => {
  await withFixtureCleanup(
    async () => {
      await writeFixture("setup", "PATCH", "prompts", 204, {
        id: fixtureId(102),
        data: { slug: "wizard" },
      });
      await page.goto(mixedPath);
      await itemRegion(page)
        .getByRole("link", { name: new RegExp(publicPrompt) })
        .click();
      await expect(detailHeading(page, publicPrompt)).toBeVisible();
    },
    () =>
      writeFixture("restore", "PATCH", "prompts", 204, {
        id: fixtureId(102),
        data: { slug: "explain-a-code-diff-to-a-reviewer" },
      }),
  );
});

const paginationScenarios = [
  "stable",
  "delete",
  "reorder",
  "unread row UUID moves behind the cursor",
  "read row UUID moves ahead of the cursor",
  "later kind after the boundary",
  "reused membership UUID",
  "two unset positions",
  "failed continuation",
] as const;
for (const scenario of paginationScenarios) {
  test(`visitor membership pagination: ${scenario}`, ({ page }) =>
    checkVisitorPagination(page, scenario));
}

async function checkVisitorPagination(
  page: Page,
  scenario: (typeof paginationScenarios)[number],
) {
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
  const member = (
    identity: number,
    item_type: CollectionItem["item_type"],
    item_id: string,
    sort_order: number | null,
  ) => ({
    id: fixtureId(10000 + identity),
    collection_id: fixtureId(501),
    item_type,
    item_id,
    sort_order,
    created_at: null,
  });
  const hidden = Array.from({ length: 996 }, (_, index) =>
    member(
      index,
      kinds[index % 3][0],
      fixtureId(2000 + index).replace(/^0b/, "0a"),
      index,
    ),
  );
  const twoUnset = scenario === "two unset positions";
  const prompt = member(twoUnset ? 12000 : 997, "prompt", fixtureId(101), null);
  const skill = member(999, "skill", fixtureId(201), 999);
  const workflow = member(1000, "workflow", fixtureId(301), 999);
  const kit = member(998, "prompt_kit", fixtureId(401), twoUnset ? null : 1001);
  // The only readable kit must be beyond the first detail batch.
  const hiddenKits = Array.from({ length: 101 }, (_, index) =>
    member(2000 + index, "prompt_kit", fixtureId(4000 + index), index),
  );
  // Shift the 1000th tuple from workflow to skill for the later-kind branch.
  const extraPrompts = Array.from(
    { length: scenario === "later kind after the boundary" ? 400 : 0 },
    (_, index) =>
      member(2200 + index, "prompt", fixtureId(5000 + index), index),
  );
  const rows = [
    ...hidden,
    ...hiddenKits,
    ...extraPrompts,
    prompt,
    skill,
    workflow,
    kit,
    member(1001, "skill", fixtureId(2000), 1002),
    ...Array.from({ length: 101 }, (_, index) =>
      member(1002 + index, "workflow", fixtureId(3000 + index), index),
    ),
  ];
  const headers = { "access-control-allow-origin": "*" };
  let continuations = 0;
  await page.route(
    (url) =>
      url.origin === api &&
      url.pathname === "/rest/v1/collection_items" &&
      url.searchParams.get("collection_id") === `eq.${fixtureId(501)}`,
    async (route) => {
      const params = new URL(route.request().url()).searchParams;
      const offset = Number(params.get("offset") ?? 0);
      const limit = Number(params.get("limit") ?? 1000);
      const cursor = params.get("id")?.replace(/^gt\./, "");
      const seek = params.get("or");
      const continuation = !!cursor || !!seek || offset > 0;
      if (continuation) continuations++;
      if (continuation && scenario === "failed continuation") {
        await route.fulfill({
          status: 500,
          headers,
          json: { message: "Page failed" },
        });
        return;
      }
      const current =
        continuation && scenario === "delete" ? rows.slice(1) : rows;
      const boundary = seek?.match(
        /^\(item_type\.gt\.([a-z_]+),and\(item_type\.eq\.([a-z_]+),item_id\.gt\.([a-f0-9-]+)\)\)$/,
      );
      if (seek) expect(boundary).not.toBeNull();
      const pageRows = current
        .map((row) => {
          if (!continuation) return row;
          if (row === workflow && scenario === "reused membership UUID")
            return { ...row, id: skill.id };
          if (row === workflow && scenario === "reorder")
            return { ...row, sort_order: -1 };
          if (
            row === workflow &&
            scenario === "unread row UUID moves behind the cursor"
          ) {
            return { ...row, id: fixtureId(9999) };
          }
          if (
            row === skill &&
            (scenario === "read row UUID moves ahead of the cursor" ||
              scenario === "reused membership UUID")
          ) {
            return { ...row, id: fixtureId(12000) };
          }
          return row;
        })
        .filter((row) => {
          if (boundary) {
            const [, laterType, sameType, itemId] = boundary;
            return (
              row.item_type > laterType ||
              (row.item_type === sameType && row.item_id > itemId)
            );
          }
          return !cursor || row.id > cursor;
        });
      const order = params.get("order")?.split(",") ?? [];
      const compareText = (a: string, b: string) =>
        a < b ? -1 : a > b ? 1 : 0;
      pageRows.sort((a, b) => {
        for (const column of order) {
          switch (column) {
            case "id.asc":
              return compareText(a.id, b.id);
            case "item_type.asc": {
              const type = compareText(a.item_type, b.item_type);
              if (type) return type;
              break;
            }
            case "item_id.asc":
              return compareText(a.item_id, b.item_id);
            case "sort_order.asc": {
              const position =
                (a.sort_order ?? Infinity) - (b.sort_order ?? Infinity);
              if (position) return position;
              break;
            }
          }
        }
        // Without a unique ordering key, the server may return ties in a new order.
        return continuation ? compareText(a.id, b.id) : compareText(b.id, a.id);
      });
      await route.fulfill({
        headers,
        json: pageRows.slice(offset, offset + Math.min(limit, 1000)),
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
  if (scenario === "failed continuation") {
    await expectItemLoadFailure(page);
    expect(continuations).toBe(2);
    return;
  }
  const items = itemRegion(page);
  await expect(items.getByRole("heading")).toHaveText("All Items (4)");
  expect(continuations).toBe(1);
  const expected =
    scenario === "reorder" ||
    scenario === "unread row UUID moves behind the cursor"
      ? [kinds[2], kinds[1], kinds[3], kinds[0]]
      : [kinds[1], kinds[2], kinds[3], kinds[0]];
  const links = items.getByRole("link");
  await expect(links).toHaveCount(expected.length);
  for (const [index, [, , , title, path]] of expected.entries()) {
    await expect(links.nth(index)).toContainText(title);
    await expect(links.nth(index)).toHaveAttribute("href", path);
  }
  if (scenario === "reused membership UUID") {
    await page.getByRole("tab", { name: "Workflows 1", exact: true }).click();
    await expect(items.getByRole("heading")).toHaveText("Workflows (1)");
    await expect(links).toHaveCount(1);
    await expect(links).toHaveAttribute("href", kinds[2][4]);
  }
}
