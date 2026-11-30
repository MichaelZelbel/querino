// Runs the signed-in routing checks on the isolated copy. See POST-MIGRATION-CHECK.md.
import { readFileSync } from "node:fs";
import sessionStorageKeys from "../src/lib/sessionStorageKeys.json" with { type: "json" };

const { PERSONAL_WORKSPACE, REDIRECT_KEY, WORKSPACE_STORAGE_KEY } =
  sessionStorageKeys;

const copySetup =
  "Run harness/test-copy.sh up and load harness/test-copy.sh env.";

function copyInput(name) {
  const variable = `QUERINO_TEST_COPY_${name}`;
  const value = process.env[variable];
  if (!value?.trim()) throw new Error(`Missing ${variable}. ${copySetup}`);
  return value;
}

function loadCopy() {
  const api = copyInput("API_URL");
  const anonKey = copyInput("ANON_KEY");
  const email = copyInput("READER_EMAIL");
  const password = copyInput("READER_PASSWORD");

  let port;
  try {
    const state = new URL(
      "../harness/.results/test-copy/state.json",
      import.meta.url,
    );
    port = JSON.parse(readFileSync(state, "utf8"))?.ports?.api;
  } catch {
    throw new Error(`Cannot read test-copy state.json. ${copySetup}`);
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid API port in test-copy state.json. ${copySetup}`);
  }
  if (api !== `http://127.0.0.1:${port}`) {
    throw new Error(
      `QUERINO_TEST_COPY_API_URL does not match this checkout's test copy. ${copySetup}`,
    );
  }

  return { api, anonKey, email, password };
}

function previewOrigin() {
  const value = process.env.SHOT_BASE_URL ?? "http://localhost:4173";
  const url = URL.parse(value);
  if (!url || !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(value)) {
    throw new Error("SHOT_BASE_URL must be a loopback HTTP origin.");
  }
  return url.origin;
}

function isRestProbe(request) {
  return (
    request.method() === "GET" &&
    new URL(request.url()).pathname.startsWith("/rest/v1/") &&
    Boolean(request.headers().apikey)
  );
}

async function restrictRequests(ctx, origins, violations, abortProbe = false) {
  let closing = false;

  async function untilClosing(handle, request) {
    try {
      await handle(request);
    } catch (error) {
      if (!closing) throw error;
    }
  }

  async function handleRoute(route) {
    const request = route.request();
    if (abortProbe && isRestProbe(request)) return route.abort();

    if (!origins.includes(new URL(request.url()).origin)) {
      // Decorative assets can be hosted elsewhere. Block them too, but fail on
      // requests that can drive the app or its APIs outside the copy.
      if (!["image", "font", "media"].includes(request.resourceType())) {
        violations.add("Blocked an out-of-copy browser request.");
      }
      return route.abort();
    }

    // Playwright only routes the first request in a redirect chain.
    const response = await route
      .fetch({ maxRedirects: 0, timeout: 15_000 })
      .catch(() => null);
    if (!response) return route.abort();
    try {
      if (response.status() >= 300 && response.status() < 400) {
        violations.add("Blocked a browser redirect.");
        return await route.abort();
      }
      await route.fulfill({ response });
    } finally {
      await response.dispose();
    }
  }

  await ctx.route("**/*", (route) => untilClosing(handleRoute, route));

  // The isolated copy does not run Realtime.
  await ctx.routeWebSocket("**/*", (socket) =>
    untilClosing(async (socket) => {
      violations.add("Blocked a browser WebSocket connection.");
      await socket.close();
    }, socket),
  );

  return async () => {
    closing = true;
    await ctx.close();
  };
}

async function verifyPreview(browser, base, { api, anonKey }) {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const rebuild =
    "Rebuild and restart the preview with the current test-copy exports.";
  const unverified = `Preview configuration could not be verified. ${rebuild}`;
  const violations = new Set();
  const close = await restrictRequests(ctx, [base], violations, true);
  let refusal;
  try {
    const page = await ctx.newPage();
    const [request, response] = await Promise.all([
      page.waitForRequest(isRestProbe, { timeout: 15_000 }),
      page.goto(`${base}/discover`, {
        waitUntil: "domcontentloaded",
        timeout: 15_000,
      }),
    ]).catch(() => {
      throw new Error(unverified);
    });
    if (!response?.ok() || violations.size) {
      throw new Error(unverified);
    }
    if (
      new URL(request.url()).origin !== api ||
      request.headers().apikey !== anonKey
    ) {
      throw new Error(
        `Preview configuration does not match the test-copy API origin and anon key. ${rebuild}`,
      );
    }
  } catch (error) {
    refusal = error;
  }
  try {
    await close();
  } catch (error) {
    const cleanup = `Preview context teardown failed: ${error.message}`;
    throw new Error(refusal ? `${refusal.message}\n${cleanup}` : cleanup);
  }
  if (refusal) throw refusal;
}

async function signIn({ api, anonKey, email, password }) {
  const { createClient } = await import("@supabase/supabase-js");
  const storage = new Map();
  const endpoint = `${api}/auth/v1/token?grant_type=password`;
  let status;
  const client = createClient(api, anonKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storage: {
        getItem: (key) => storage.get(key) ?? null,
        setItem: (key, value) => {
          storage.set(key, value);
        },
        removeItem: (key) => {
          storage.delete(key);
        },
      },
    },
    global: {
      fetch: async (url, init) => {
        if (url !== endpoint || init?.method !== "POST") {
          throw new Error("Unexpected test-copy sign-in request.");
        }
        const response = await fetch(endpoint, {
          ...init,
          redirect: "error",
          signal: AbortSignal.timeout(15_000),
        });
        status = response.status;
        return response;
      },
    },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error || !storage.size) {
    throw new Error(
      status === undefined
        ? "Test-copy sign-in request failed or was redirected."
        : `Test-copy sign-in did not produce a session (HTTP ${status}).`,
    );
  }
  return Array.from(storage, ([name, value]) => ({ name, value }));
}

const timeout = 20_000;

async function open(page, url) {
  const response = await page.goto(url, {
    waitUntil: "load",
    timeout,
  });
  if (!response?.ok()) {
    throw new Error(
      `${new URL(url).pathname} document failed (HTTP ${response?.status() ?? "unknown"}).`,
    );
  }
}

async function followLink(page, base, path) {
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  await page.locator(`a[href="${path}"]:visible`).first().click({ timeout });
  await page.waitForURL(base + path, { timeout });
  if ((await page.evaluate(() => performance.timeOrigin)) !== timeOrigin) {
    throw new Error(`Navigation to ${path} replaced the document.`);
  }
}

async function checkBehaviours(newContext, base, email, expect) {
  let passed = 0;
  let count = 0;
  async function followDiscover(page) {
    await followLink(page, base, "/discover");
    await expect(
      page.getByRole("tab", { name: "Prompts", exact: true }),
    ).toBeVisible({ timeout });
  }

  async function check(name, run, signedIn = true) {
    count += 1;
    const { context, close } = await newContext(signedIn);
    const failures = [];
    let pagesStillOpen = false;
    try {
      await run(await context.newPage());
    } catch (error) {
      failures.push(error.message.split("\n")[0]);
    }
    try {
      await close();
    } catch (error) {
      failures.push(`Context teardown failed: ${error.message.split("\n")[0]}`);
      // Context disposal can fail before Playwright closes its pages.
      await Promise.allSettled(context.pages().map((page) => page.close()));
      pagesStillOpen = context.pages().length > 0;
    }
    if (failures.length) {
      console.log(`FAIL  ${name}  (${failures.join("; ")})`);
    } else {
      passed += 1;
      console.log(`PASS  ${name}`);
    }
    if (pagesStillOpen) {
      throw new Error(
        "Case pages are still open. Stopping before the next case.",
      );
    }
  }

  await check("the session survives a reload", async (page) => {
    await open(page, base + "/settings");
    const reader = page.getByText(email, { exact: true });
    await expect(reader).toBeVisible({ timeout });
    await expect(page).toHaveURL(base + "/settings", { timeout });
    const response = await page.reload({
      waitUntil: "load",
      timeout,
    });
    if (!response?.ok()) throw new Error("Settings reload document failed.");
    await expect(reader).toBeVisible({ timeout });
    await expect(page).toHaveURL(base + "/settings", { timeout });
  });

  await check("the workspace selection outlives navigation", async (page) => {
    await open(page, base + "/library");
    await expect(
      page.getByRole("button", { name: "Account menu" }),
    ).toBeVisible({ timeout });
    const libraryHeading = page.getByRole("heading", {
      level: 1,
      name: "My Library",
      exact: true,
    });
    await expect(libraryHeading).toBeVisible({ timeout });
    await page.evaluate(({ key, value }) => localStorage.setItem(key, value), {
      key: WORKSPACE_STORAGE_KEY,
      value: PERSONAL_WORKSPACE,
    });
    await followDiscover(page);
    await followLink(page, base, "/library");
    await expect(libraryHeading).toBeVisible({ timeout });
    if (
      (await page.evaluate(
        (key) => localStorage.getItem(key),
        WORKSPACE_STORAGE_KEY,
      )) !== PERSONAL_WORKSPACE
    ) {
      throw new Error(
        "The personal workspace selection was cleared or changed.",
      );
    }
  });

  await check("the unsaved-changes blocker stops navigation", async (page) => {
    const editUrl = base + "/profile/edit";
    const field = page.getByPlaceholder(/Your Name/i).first();
    await open(page, editUrl);
    await expect(field).toBeVisible({ timeout });
    let cleanDialog = false;
    async function dismissCleanDialog(dialog) {
      cleanDialog = true;
      await dialog.dismiss();
    }
    page.on("dialog", dismissCleanDialog);
    try {
      await followDiscover(page);
    } catch (error) {
      if (!cleanDialog) throw error;
    } finally {
      page.off("dialog", dismissCleanDialog);
    }
    if (cleanDialog) throw new Error("The clean profile form opened a dialog.");

    await open(page, editUrl);
    await field.fill("migration check, not saved", { timeout });
    await expect(
      page.getByText("Unsaved changes", { exact: true }),
    ).toBeVisible({ timeout });
    const confirmation = page
      .waitForEvent("dialog", { timeout })
      .then(async (dialog) => {
        const matched = dialog.type() === "confirm";
        await dialog.dismiss();
        return matched;
      });
    const [matched] = await Promise.all([
      confirmation,
      page.locator('a[href="/discover"]:visible').first().click({ timeout }),
    ]);
    if (!matched)
      throw new Error("The unsaved-changes confirmation did not open.");
    await expect(page).toHaveURL(editUrl, { timeout });
  });

  await check(
    "the OAuth redirect key is reachable on the auth page",
    async (page) => {
      const url = base + "/auth?redirect=/settings";
      await open(page, url);
      await expect(page.getByRole("tab", { name: "Sign In" })).toBeVisible({
        timeout,
      });
      await expect(page).toHaveURL(url, { timeout });
      await page.evaluate((key) => {
        localStorage.setItem(key, "/settings");
        try {
          if (localStorage.getItem(key) !== "/settings") {
            throw new Error("Auth page could not read the redirect key.");
          }
        } finally {
          localStorage.removeItem(key);
        }
      }, REDIRECT_KEY);
    },
    false,
  );

  await check("a signed-in visitor sees the author byline", async (page) => {
    await open(page, base + "/discover");
    await expect(
      page.getByRole("button", { name: "Account menu" }),
    ).toBeVisible({ timeout });
    await followLink(page, base, "/prompts/summarise-a-meeting-transcript");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Summarise a meeting transcript",
        exact: true,
      }),
    ).toBeVisible({ timeout });
    await expect(
      page
        .locator('a[href="/u/test-author"]')
        .getByText("Author", { exact: true }),
    ).toBeVisible({ timeout });
    await page.getByRole("button", { name: "Account menu" }).click({ timeout });
    await expect(page.getByText(email, { exact: true })).toBeVisible({
      timeout,
    });
  });

  console.log(`\n${passed}/${count} behaviours hold.`);
  return passed === count;
}

try {
  const copy = loadCopy();
  const base = previewOrigin();
  const { chromium, expect } = await import("@playwright/test");
  const browser = await chromium.launch();
  try {
    await verifyPreview(browser, base, copy);
    const localStorage = await signIn(copy);
    const violations = new Set();
    async function newContext(signedIn) {
      const context = await browser.newContext({
        serviceWorkers: "block",
        viewport: { width: 1440, height: 900 },
        storageState: signedIn
          ? { cookies: [], origins: [{ origin: base, localStorage }] }
          : undefined,
      });
      const close = await restrictRequests(
        context,
        [base, copy.api],
        violations,
      );
      return { context, close };
    }
    const passed = await checkBehaviours(newContext, base, copy.email, expect);
    for (const violation of violations) console.error(violation);
    process.exitCode = passed && !violations.size ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
