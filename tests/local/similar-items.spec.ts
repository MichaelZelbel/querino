import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Locator,
  type Page,
} from "@playwright/test";
import type { TimeoutProbeReport } from "./similar-items-probe-reporter";
import { Constants, type Tables } from "../../src/integrations/supabase/types";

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

function fetchRest(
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
  if (!key) throw new Error("Export the test copy credentials first");
  return request.fetch(`${origin}/rest/v1/${path}`, {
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
}

async function rest(...args: Parameters<typeof fetchRest>) {
  const [, path, method] = args;
  const response = await fetchRest(...args);
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(
    true,
  );
  return response;
}

type EditableArtifact = Exclude<(typeof kinds)[number][0], "prompts">;
type SlugRow = Pick<Tables<EditableArtifact>, "id" | "slug">;
type RoleRow = Pick<Tables<"user_roles">, "id" | "role">;
type ChangeFixtureField = (
  ...change:
    | [
        table: EditableArtifact,
        filter: string,
        field: "slug",
        value: SlugRow["slug"],
      ]
    | [
        table: "user_roles",
        filter: string,
        field: "role",
        value: RoleRow["role"],
      ]
) => Promise<void>;
type FixtureRest = (
  path: string,
  method: "GET" | "PATCH",
  data?: Record<string, unknown>,
) => Promise<Pick<APIResponse, "ok" | "status" | "json">>;

function isRole(value: unknown): value is RoleRow["role"] {
  return Constants.public.Enums.app_role.some((role) => role === value);
}

function fixtureRow(
  rows: unknown,
  field: "slug" | "role",
  path: string,
): SlugRow | RoleRow {
  if (Array.isArray(rows) && rows.length === 1) {
    const row: unknown = rows[0];
    if (
      row &&
      typeof row === "object" &&
      "id" in row &&
      typeof row.id === "string"
    ) {
      if (
        field === "slug" &&
        "slug" in row &&
        (row.slug === null || typeof row.slug === "string")
      ) {
        return { id: row.id, slug: row.slug };
      }
      if (field === "role" && "role" in row && isRole(row.role)) {
        return { id: row.id, role: row.role };
      }
    }
  }
  throw new Error(`Expected one fixture row with id and ${field} at ${path}`);
}

const memberTest = test.extend<{
  fixtureRest: FixtureRest;
  changeFixtureField: ChangeFixtureField;
}>({
  fixtureRest: async ({ request }, provide) => {
    await provide((path, method, data) =>
      fetchRest(request, path, method, data, true),
    );
  },
  changeFixtureField: async ({ fixtureRest }, provide) => {
    const restores: Array<() => Promise<void>> = [];
    const indeterminate: Error[] = [];
    let acceptingChanges = true;

    const send: FixtureRest = async (path, method, data) => {
      let response: Awaited<ReturnType<FixtureRest>>;
      try {
        response = await fixtureRest(path, method, data);
      } catch {
        // Playwright transport errors can include the service key in request headers.
        throw new Error(`${method} ${path}: no response`);
      }
      if (!response.ok()) {
        throw new Error(`${method} ${path}: HTTP ${response.status()}`);
      }
      return response;
    };

    await provide(async (table, filter, field, value) => {
      if (!acceptingChanges) {
        throw new Error("Fixture changes are closed for teardown");
      }

      const read = async (rowFilter: string) => {
        const path = `${table}?${rowFilter}&select=id,${field}`;
        const response = await send(path, "GET");
        return fixtureRow(await response.json(), field, path);
      };
      let restore: (() => Promise<void>) | undefined;
      const write = (async () => {
        const original = await read(filter);
        const rowFilter = `id=eq.${original.id}`;
        const path = `${table}?${rowFilter}`;
        const patch = (value: SlugRow["slug"] | RoleRow["role"]) =>
          send(path, "PATCH", { [field]: value });

        restore = async () => {
          await patch("slug" in original ? original.slug : original.role);
          expect(await read(rowFilter), `restored ${path}`).toEqual(original);
        };
        try {
          await patch(value);
        } catch (cause) {
          const error = new Error(
            `Indeterminate fixture write to ${path}. Discard this test copy.`,
            { cause },
          );
          indeterminate.push(error);
          throw error;
        }
      })();

      restores.push(async () => {
        await Promise.allSettled([write]);
        await restore?.();
      });
      await write;
    });

    // The test body can resume during teardown after Playwright times it out.
    acceptingChanges = false;
    const results = await Promise.allSettled(
      restores.map((restore) => restore()),
    );
    const failures = [
      ...indeterminate,
      ...results.flatMap((result) =>
        result.status === "rejected" ? [result.reason] : [],
      ),
    ];
    if (failures.length) {
      throw new AggregateError(failures, failures.map(String).join("\n"));
    }
  },
});

function signal() {
  let resolve!: () => void;
  const promise = new Promise<void>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

const timeoutProbe = "fixture timeout probe";
const scenarios = [
  "pending write",
  "disconnected write",
  "acknowledged no-op restore",
] as const;
type ProbeScenario = (typeof scenarios)[number];
const probeSelector = process.env.QUERINO_SIMILAR_ITEMS_TIMEOUT_PROBE;
const selectedProbe = scenarios.find((scenario) => scenario === probeSelector);
if (probeSelector && !selectedProbe) {
  throw new Error(
    `Invalid QUERINO_SIMILAR_ITEMS_TIMEOUT_PROBE: ${probeSelector}`,
  );
}

const kitId = fixtureId(401);
const kitPath = `prompt_kits?id=eq.${kitId}`;

type RunningProbe = {
  runner: ReturnType<typeof spawn>;
  closed: Promise<unknown[]>;
  report: () => Promise<TimeoutProbeReport>;
};

async function waitForProbeClose(closed: RunningProbe["closed"]) {
  let deadline: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    deadline = setTimeout(
      () =>
        reject(new Error("Nested Playwright runner did not close within 2s")),
      2000,
    );
  });
  try {
    return await Promise.race([closed, timeout]);
  } finally {
    clearTimeout(deadline!);
  }
}

async function stopTimeoutProbe({ runner, closed }: RunningProbe) {
  try {
    if (runner.exitCode === null && runner.signalCode === null) {
      // This browserless probe's Playwright worker exits on IPC disconnect.
      runner.kill("SIGKILL");
    }
    await waitForProbeClose(closed);
  } catch (error) {
    // A failed cancellation check must still clean up its own runner.
    if (runner.exitCode === null && runner.signalCode === null) {
      runner.kill("SIGKILL");
      await waitForProbeClose(closed);
    }
    throw error;
  }
}

const probeTest = test.extend<{
  startTimeoutProbe: (
    scenario: ProbeScenario,
    holdForTeardown?: boolean,
  ) => RunningProbe;
}>({
  // eslint-disable-next-line no-empty-pattern -- Playwright requires a destructured fixture list.
  startTimeoutProbe: async ({}, provide, info) => {
    let running: RunningProbe | undefined;

    try {
      await provide((scenario, holdForTeardown = false) => {
        const cli = createRequire(import.meta.url).resolve(
          "@playwright/test/cli",
        );
        const config = fileURLToPath(
          new URL("../../playwright.local.config.ts", import.meta.url),
        );
        const reporter = fileURLToPath(
          new URL("./similar-items-probe-reporter.ts", import.meta.url),
        );
        const reportPath = info.outputPath("timeout-probe.json");
        const runner = spawn(
          process.execPath,
          [
            cli,
            "test",
            "--config",
            config,
            "similar-items.spec.ts",
            "--grep",
            `${timeoutProbe}$`,
            `--reporter=${reporter}`,
            "--retries=0",
            "--global-timeout=30000",
            "--output",
            info.outputPath("timeout-probe"),
          ],
          {
            env: {
              ...process.env,
              QUERINO_SIMILAR_ITEMS_TIMEOUT_PROBE: scenario,
              QUERINO_SIMILAR_ITEMS_PROBE_REPORT: reportPath,
            },
            stdio: holdForTeardown
              ? ["pipe", "ignore", "pipe", "ipc"]
              : ["ignore", "ignore", "pipe"],
          },
        );
        const runnerClosed = once(runner, "close");
        // Handle a launch error even if the body is interrupted before awaiting it.
        void runnerClosed.catch(() => {});
        let stderr = "";
        runner.stderr.setEncoding("utf8").on("data", (chunk: string) => {
          stderr += chunk;
        });
        running = {
          runner,
          closed: runnerClosed,
          report: async () => {
            const [status] = await runnerClosed;
            expect(status, stderr).toBe(1);
            return JSON.parse(await readFile(reportPath, "utf8"));
          },
        };
        return running;
      });
    } finally {
      if (running?.runner.pid) await stopTimeoutProbe(running);
    }
  },
});

if (!selectedProbe) {
  probeTest.describe("fixture teardown: cancellation", () => {
    let probe: RunningProbe;
    let closeResult: unknown[] | undefined;

    probeTest("reaps the live nested runner", async ({ startTimeoutProbe }) => {
      probe = startTimeoutProbe("pending write", true);
      probe.runner.once("close", (code, signal) => {
        closeResult = [code, signal];
      });
      const [message] = await once(probe.runner, "message", {
        signal: AbortSignal.timeout(10000),
      });
      expect(message).toBe("probe awaiting teardown");
      expect(probe.runner.exitCode).toBeNull();
      expect(probe.runner.signalCode).toBeNull();
    });

    probeTest.afterAll(() => {
      expect(closeResult).toEqual([null, "SIGKILL"]);
      expect(() => process.kill(probe.runner.pid!, 0)).toThrow(
        expect.objectContaining({ code: "ESRCH" }),
      );
    });
  });
}

for (const scenario of scenarios) {
  if (!selectedProbe) {
    probeTest(
      `fixture teardown: ${scenario}`,
      async ({ startTimeoutProbe }) => {
        const report = await startTimeoutProbe(scenario).report();
        expect(report.errors).toEqual([]);
        expect(report.results).toHaveLength(1);
        const [result] = report.results;
        expect(result.status).toBe("timedOut");
        const [timeout, ...errors] = result.errors;
        expect(stripVTControlCharacters(timeout)).toBe(
          "Test timeout of 1ms exceeded.",
        );

        if (scenario === "pending write") {
          expect(errors).toEqual([]);
        } else {
          const message =
            scenario === "disconnected write"
              ? `Error: Indeterminate fixture write to ${kitPath}. Discard this test copy.`
              : `Error: restored ${kitPath}`;
          expect(errors, errors.join("\n")).toHaveLength(2);
          const [aggregate, cause] = errors;
          expect(stripVTControlCharacters(cause).split("\n", 1)[0]).toBe(
            message,
          );
          expect(aggregate).toBe(`AggregateError: ${cause}`);
          expect(errors.join("\n")).not.toContain("test-secret");
        }
      },
    );
    continue;
  }

  if (selectedProbe !== scenario) continue;
  memberTest.describe(() => {
    const authorId = fixtureId(900);
    const roleId = fixtureId(902);
    const original = {
      [roleId]: { id: roleId, role: "free" },
      [kitId]: { id: kitId, slug: null },
    };
    const rows = new Map(Object.entries(original));
    const dispatched = signal();
    const release = signal();
    const tearingDown = signal();
    const events: string[] = [];
    let lateChanges: PromiseSettledResult<void>[];
    const editableKinds = kinds.filter((kind) => kind[0] !== "prompts");

    memberTest.use({
      fixtureRest: async ({ request }, provide) => {
        await provide(async (path, method, data) => {
          events.push(`${method} ${path}`);
          const id = path.startsWith(`user_roles?user_id=eq.${authorId}&`)
            ? roleId
            : path.split("id=eq.")[1]?.split("&")[0];
          const row = rows.get(id);
          if (!row) throw new Error(`Unexpected fixture request: ${path}`);
          if (method === "PATCH") {
            if (data?.slug === "by-slug") {
              dispatched.resolve();
              await release.promise;
              events.push("original PATCH settled");
              if (scenario === "disconnected write")
                throw new Error("socket closed, apikey=test-secret");
            }
            if (
              scenario !== "acknowledged no-op restore" ||
              data?.slug !== null
            ) {
              rows.set(id, { ...row, ...data });
            }
            if (data?.role === "free") tearingDown.resolve();
          }
          return { ok: () => true, status: () => 200, json: async () => [row] };
        });
      },
    });

    memberTest(timeoutProbe, async ({ changeFixtureField }, info) => {
      const changeRole = () =>
        changeFixtureField(
          "user_roles",
          `user_id=eq.${authorId}`,
          "role",
          "premium",
        );
      await changeRole();
      const write = changeFixtureField(
        "prompt_kits",
        `id=eq.${kitId}`,
        "slug",
        "by-slug",
      ).catch(() => {});
      await dispatched.promise;
      info.setTimeout(1);
      await tearingDown.promise;
      lateChanges = await Promise.allSettled([
        changeRole(),
        ...editableKinds.map(([table, , source]) =>
          changeFixtureField(
            table,
            `id=eq.${fixtureId(source)}`,
            "slug",
            "late",
          ),
        ),
      ]);
      release.resolve();
      await write;
    });

    memberTest.afterAll(() => {
      const expectedEvents = [
        `GET user_roles?user_id=eq.${authorId}&select=id,role`,
        `PATCH user_roles?id=eq.${roleId}`,
        `GET prompt_kits?id=eq.${kitId}&select=id,slug`,
        `PATCH prompt_kits?id=eq.${kitId}`,
        `PATCH user_roles?id=eq.${roleId}`,
        `GET user_roles?id=eq.${roleId}&select=id,role`,
        "original PATCH settled",
        `PATCH prompt_kits?id=eq.${kitId}`,
        `GET prompt_kits?id=eq.${kitId}&select=id,slug`,
      ];
      expect(events).toEqual(expectedEvents);
      expect(lateChanges).toHaveLength(1 + editableKinds.length);
      for (const change of lateChanges) {
        expect(change).toEqual({
          status: "rejected",
          reason: new Error("Fixture changes are closed for teardown"),
        });
      }
      expect(Object.fromEntries(rows)).toEqual(
        scenario === "acknowledged no-op restore"
          ? { ...original, [kitId]: { id: kitId, slug: "by-slug" } }
          : original,
      );
    });
  });
}

memberTest.describe("fixture snapshot", () => {
  memberTest.use({
    fixtureRest: async ({ request }, provide) => {
      await provide(async (path, method) => {
        expect(method).toBe("GET");
        const id = path.split("id=eq.")[1].split("&")[0];
        return {
          ok: () => true,
          status: () => 200,
          json: async () => [{ id }],
        };
      });
    },
  });

  memberTest(
    "rejects a missing projected field before writing",
    async ({ changeFixtureField }) => {
      await expect(
        changeFixtureField(
          "user_roles",
          `id=eq.${fixtureId(902)}`,
          "role",
          "premium",
        ),
      ).rejects.toThrow("Expected one fixture row with id and role");
      for (const [table, , source] of kinds) {
        if (table === "prompts") continue;
        await expect(
          changeFixtureField(
            table,
            `id=eq.${fixtureId(source)}`,
            "slug",
            "by-slug",
          ),
        ).rejects.toThrow("Expected one fixture row with id and slug");
      }
    },
  );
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
  const { promise: held, resolve: release } = signal();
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

test.describe(() => {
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
        const response = await rest(
          request,
          `rpc/get_similar_${table}`,
          "POST",
          {
            target_id: id,
            match_limit: 6,
          },
        );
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
            await expect(
              page.getByLabel("Title *", { exact: true }),
            ).toHaveValue(sourceTitle);
            console.log(
              `${kind}: owner Edit link opened the editor with "${sourceTitle}"`,
            );
          });
        }
      }
    });
  }
});
