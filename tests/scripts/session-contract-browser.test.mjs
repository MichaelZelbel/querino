import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { promisify } from "node:util";
import test from "node:test";
import { checkout, copyEnv } from "./session-contract-fixture.mjs";

const exec = promisify(execFile);
const email = copyEnv.QUERINO_TEST_COPY_READER_EMAIL;
const anonKey = copyEnv.QUERINO_TEST_COPY_ANON_KEY;
const tokenPair = {
  access_token: "synthetic-access-token",
  refresh_token: "synthetic-refresh-token",
};
const reader = { id: "reader-id", email };
const sdkManifest = new URL(
  import.meta.resolve("@supabase/supabase-js/package.json"),
);
const sdk = readFileSync(
  new URL(JSON.parse(readFileSync(sdkManifest, "utf8")).unpkg, sdkManifest),
);
const promptPath = "/prompts/folder-to-memory";

async function serve(t, handler) {
  const server = createServer(handler);
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  return { server, port, origin: `http://127.0.0.1:${port}` };
}

async function runBrowser(t, scenario = {}) {
  let tokenPosts = 0;
  let foreignRequests = 0;
  let settingsLoads = 0;
  let signedInAuthVisits = 0;
  const foreign = await serve(t, (_request, response) => {
    foreignRequests += 1;
    response.end();
  });
  foreign.server.on("upgrade", (_request, socket) => {
    foreignRequests += 1;
    socket.destroy();
  });
  const api = await serve(t, (request, response) => {
    if (
      request.url === "/auth/v1/token?grant_type=password" &&
      request.method === "POST"
    ) {
      tokenPosts += 1;
      if (scenario.tokenRedirect) {
        response.writeHead(307, { Location: foreign.origin }).end();
        return;
      }
      response.setHeader("Content-Type", "application/json");
      response.end(
        JSON.stringify({
          ...tokenPair,
          expires_in: 3600,
          token_type: "bearer",
          user: reader,
        }),
      );
      return;
    }
    if (request.url === "/rest/v1/redirect") {
      response.writeHead(307, { Location: foreign.origin }).end();
      return;
    }
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Headers", "apikey");
    response.end("[]");
  });

  const preview = await serve(t, (request, response) => {
    const path = new URL(request.url, "http://127.0.0.1").pathname;
    if (path === scenario.dropRoute) {
      request.socket.destroy();
      return;
    }
    if (path === "/supabase.js") {
      response.setHeader("Content-Type", "text/javascript");
      response.end(sdk);
      return;
    }
    if (path === "/settings") settingsLoads += 1;
    if (path === "/signed-in-auth") {
      signedInAuthVisits += 1;
      response.end();
      return;
    }
    response.setHeader("Content-Type", "text/html");
    response.end(`<!doctype html><main></main><script src="/supabase.js"></script><script type="module">
      const editOutcome = ${JSON.stringify(scenario.editOutcome ?? "stay")};
      const missingByline = ${Boolean(scenario.missingByline)};
      const settingsFault = ${JSON.stringify(scenario.settingsFault ?? "")};
      const foreign = ${JSON.stringify(foreign.origin)};
      const api = ${JSON.stringify(api.origin)};
      const path = ${JSON.stringify(path)};
      const prompt = ${JSON.stringify(promptPath)};
      const sessionKeys = new Set();
      const client = supabase.createClient(api, ${JSON.stringify(anonKey)}, {
        auth: {
          autoRefreshToken: false,
          detectSessionInUrl: false,
          storage: {
            getItem(key) {
              const value = localStorage.getItem(key);
              if (value !== null) sessionKeys.add(key);
              return value;
            },
            setItem: (key, value) => localStorage.setItem(key, value),
            removeItem: key => localStorage.removeItem(key),
          },
        },
      });
      const { data: { session } } = await client.auth.getSession();
      const identity = ${JSON.stringify(reader)};
      const expectedTokens = ${JSON.stringify(tokenPair)};
      const reader =
        session?.access_token === expectedTokens.access_token &&
        session.refresh_token === expectedTokens.refresh_token &&
        session.expires_at > Date.now() / 1000 &&
        session.user?.id === identity.id && session.user.email === identity.email
          ? session.user.email
          : null;
      const loseWorkspace = ${Boolean(scenario.loseWorkspace)};
      const main = document.querySelector("main");

      function render(path) {
        main.innerHTML = "";
        if (path === "/profile/edit" && reader) {
          main.innerHTML += '<input placeholder="Your Name" value="Reader">';
        }
        main.innerHTML += '<a href="/discover">Discover</a><a href="/library">Library</a>';
        if (path === "/discover") {
          fetch(api + "/rest/v1/prompts", {
            headers: { apikey: ${JSON.stringify(scenario.staleKey ? "stale" : anonKey)} }
          }).catch(() => {});
        }
        if (path === prompt && reader && !missingByline) {
          main.innerHTML += '<h1>Folder To Memory</h1><a href="/u/test-author">Author</a>';
        }
      }

      document.addEventListener("click", event => {
        const link = event.target.closest("a");
        if (!link) return;
        event.preventDefault();
        const from = location.pathname;
        const destination = new URL(link.href).pathname;
        const editing = from === "/profile/edit" &&
          document.querySelector("input")?.value === "migration check, not saved";
        if (editing && editOutcome === "stay") return;
        if (loseWorkspace && from === "/discover" && destination === "/library") {
          localStorage.removeItem("querino_current_workspace");
        }
        history.pushState(null, "", link.href);
        render(destination);
        if (editing && editOutcome === "dialog") {
          main.insertAdjacentHTML("beforeend", '<div role="alertdialog">Discard the draft?</div>');
        }
      });

      async function start() {
        if (path === "/settings" && reader) {
          if (settingsFault === "clear") {
            for (const key of sessionKeys) localStorage.removeItem(key);
          }
          if (settingsFault === "foreign") await fetch(foreign).catch(() => {});
          if (settingsFault === "redirect") await fetch(api + "/rest/v1/redirect").catch(() => {});
          if (settingsFault === "image") {
            await new Promise(resolve => {
              const image = new Image();
              image.onload = image.onerror = resolve;
              image.src = foreign;
            });
          }
          if (settingsFault === "socket") {
            await new Promise(resolve => {
              const socket = new WebSocket(foreign.replace("http:", "ws:"));
              socket.onclose = resolve;
            });
          }
        }
        if (path === "/profile/edit" && !reader) {
          location.replace("/auth?redirect=/profile/edit");
          return;
        }
        if (path === "/settings" && !reader) {
          history.replaceState(null, "", "/auth");
          return;
        }
        if (path === "/auth" && reader) {
          await fetch("/signed-in-auth");
          history.replaceState(null, "", "/settings");
        }
        render(path);
      }
      start();
    </script>`);
  });

  const { tmp, runner } = checkout({ apiPort: api.port, browser: true });
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const args = [runner];
  if (scenario.closeFault || scenario.browserCloseFault) {
    const preload = join(tmp, "close-fault.mjs");
    writeFileSync(
      preload,
      `
      import { chromium } from "@playwright/test";
      const launch = chromium.launch.bind(chromium);
      chromium.launch = async (...args) => {
        const browser = await launch(...args);
        const newContext = browser.newContext.bind(browser);
        const fault = ${JSON.stringify(scenario.closeFault)};
        if (${Boolean(scenario.browserCloseFault)}) {
          const close = browser.close.bind(browser);
          browser.close = async (...args) => {
            await close(...args);
            throw new Error("Synthetic browser close failure");
          };
        }
        let faultedContext;
        browser.newContext = async options => {
          if (faultedContext) {
            console.error("Active pages at handoff: " + faultedContext.pages().length);
          }
          const context = await newContext(options);
          if (!faultedContext && (fault === "preflight" || (fault === "signed-in" && options.storageState))) {
            faultedContext = context;
            const dispose = context.request.dispose.bind(context.request);
            context.request.dispose = async (...args) => {
              await dispose(...args);
              throw new Error("Synthetic request disposal failure");
            };
          }
          return context;
        };
        return browser;
      };
    `,
    );
    args.unshift("--import", preload);
  }
  const result = await exec(process.execPath, args, {
    timeout: 130_000,
    env: {
      ...process.env,
      ...copyEnv,
      QUERINO_TEST_COPY_API_URL: api.origin,
      SHOT_BASE_URL: preview.origin,
    },
  }).then(
    (output) => ({ ...output, code: 0 }),
    (error) => {
      assert.equal(error.signal, null, error.message);
      return error;
    },
  );
  return {
    ...result,
    previewOrigin: preview.origin,
    tokenPosts,
    foreignRequests,
    settingsLoads,
    signedInAuthVisits,
  };
}

test("rejects a served stale anon key before a password POST", async (t) => {
  const run = await runBrowser(t, { staleKey: true });
  assert.equal(run.code, 1);
  assert.match(run.stderr, /Preview configuration does not match/);
  assert.equal(run.tokenPosts, 0);
});

for (const staleKey of [false, true]) {
  test(`refuses sign-in after preview teardown fails (stale key: ${staleKey})`, async (t) => {
    const run = await runBrowser(t, { staleKey, closeFault: "preflight" });
    assert.equal(run.code, 1);
    if (staleKey) {
      assert.match(
        run.stderr,
        /Preview configuration does not match.*Rebuild and restart the preview.*\nPreview context teardown failed/,
      );
    }
    assert.match(
      run.stderr,
      /Preview context teardown failed: Synthetic request disposal failure/,
    );
    assert.equal(run.tokenPosts, 0);
  });
}

test("refuses a password POST redirect without reaching the second listener", async (t) => {
  const run = await runBrowser(t, { tokenRedirect: true });
  assert.equal(run.code, 1);
  assert.match(run.stderr, /sign-in request failed or was redirected/);
  assert.equal(run.tokenPosts, 1);
  assert.equal(run.foreignRequests, 0);
});

test("uses SDK-normalized storage and blocks a foreign image without failing the checks", async (t) => {
  const run = await runBrowser(t, { settingsFault: "image" });
  assert.equal(run.foreignRequests, 0);
  assert.equal(run.code, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /5\/5 behaviours hold/);
  assert.equal(run.tokenPosts, 1);
  assert.equal(run.signedInAuthVisits, 1);
});

test("session storage cleared by the page stays absent after reload", async (t) => {
  const run = await runBrowser(t, { settingsFault: "clear" });
  assert.equal(run.code, 1);
  assert.match(run.stdout, /FAIL  the session survives a reload/);
  assert.match(run.stdout, /before=\/settings after=\/auth/);
  assert.equal(run.settingsLoads, 2);
  assert.equal(run.tokenPosts, 1);
});

for (const [settingsFault, diagnostic] of [
  ["foreign", /Blocked an out-of-copy browser request/],
  ["redirect", /Blocked a browser redirect/],
  ["socket", /Blocked a browser WebSocket connection/],
]) {
  test(`fails visibly when the signed-in browser attempts ${settingsFault}`, async (t) => {
    const run = await runBrowser(t, { settingsFault });
    assert.equal(run.code, 1);
    assert.match(run.stderr, diagnostic);
    assert.match(run.stdout, /5\/5 behaviours hold/);
    assert.equal(run.tokenPosts, 1);
    assert.equal(run.foreignRequests, 0);
  });
}

function assertNavigationFailure(run, route, authOutcome, refusals = 0) {
  const failure = run.stderr.match(
    /^(WebSocket callback: [^\r\n]+)\r?\npage\.goto: net::[A-Z_]+ at (\S+)\r?$/m,
  );
  assert.ok(failure, run.stderr);
  const [, diagnostics, failedUrl] = failure;
  const callback = refusals ? "ran" : "not reached";
  assert.equal(
    diagnostics,
    `WebSocket callback: ${callback}; WebSocket refusals: ${refusals}; auth navigation: ${authOutcome}`,
    run.stderr,
  );
  assert.equal(failedUrl, new URL(route, run.previewOrigin).href);
}

for (const [label, settingsFault, failTeardown] of [
  ["with WebSocket refusals", "socket"],
  ["without WebSocket refusals"],
  ["when both teardown steps fail", "socket", true],
]) {
  test(`reports an auth navigation failure ${label}`, async (t) => {
    const run = await runBrowser(t, {
      settingsFault,
      dropRoute: "/auth",
      closeFault: failTeardown ? "signed-in" : undefined,
      browserCloseFault: failTeardown,
    });
    assert.equal(run.code, 1, run.stdout + run.stderr);
    assertNavigationFailure(
      run,
      "/auth?redirect=/settings",
      "rejected",
      settingsFault ? 2 : 0,
    );
    if (settingsFault) {
      assert.match(run.stderr, /^Blocked a browser WebSocket connection\.$/m);
    } else {
      assert.doesNotMatch(run.stderr, /Blocked a browser WebSocket connection/);
    }
    if (failTeardown) {
      assert.match(
        run.stderr,
        /Signed-in context teardown failed: Synthetic request disposal failure/,
      );
      assert.match(
        run.stderr,
        /Browser teardown failed: Synthetic browser close failure/,
      );
    }
    assert.equal(run.tokenPosts, 1);
    assert.equal(run.foreignRequests, 0);
  });
}

for (const [dropRoute, authOutcome] of [
  ["/settings", "not reached"],
  [promptPath, "completed"],
]) {
  test(`reports auth navigation as ${authOutcome} after ${dropRoute} fails`, async (t) => {
    const run = await runBrowser(t, { dropRoute });
    assert.equal(run.code, 1, run.stdout + run.stderr);
    assertNavigationFailure(run, dropRoute, authOutcome);
    assert.equal(run.tokenPosts, 1);
    assert.equal(run.foreignRequests, 0);
  });
}

for (const [owner, scenario, diagnostic] of [
  [
    "signed-in context",
    { closeFault: "signed-in" },
    /Signed-in context teardown failed: Synthetic request disposal failure/,
  ],
  [
    "browser",
    { browserCloseFault: true },
    /Browser teardown failed: Synthetic browser close failure/,
  ],
]) {
  test(`fails when only ${owner} teardown rejects`, async (t) => {
    const run = await runBrowser(t, scenario);
    assert.match(run.stdout, /5\/5 behaviours hold/);
    assert.match(run.stderr, diagnostic);
    assert.equal(run.code, 1, run.stdout + run.stderr);
  });
}

for (const editOutcome of ["dialog", "leave"]) {
  test(`the original Edit Profile predicate handles ${editOutcome}`, async (t) => {
    const run = await runBrowser(t, { editOutcome });
    const asked = editOutcome === "dialog";
    assert.equal(run.code, asked ? 0 : 1, run.stdout + run.stderr);
    assert.match(
      run.stdout,
      new RegExp(
        `${asked ? "PASS" : "FAIL"}  the unsaved-changes blocker stops navigation.*url=/discover dialog=${asked}`,
      ),
    );
  });
}

test("rejects loss of the workspace storage value", async (t) => {
  const run = await runBrowser(t, { loseWorkspace: true });
  assert.equal(run.code, 1);
  assert.match(
    run.stdout,
    /FAIL  the workspace selection outlives navigation.*querino_current_workspace=null/,
  );
  assert.match(run.stdout, /4\/5 behaviours hold/);
});

test("requires the byline on the original direct prompt visit", async (t) => {
  const run = await runBrowser(t, { missingByline: true });
  assert.equal(run.code, 1);
  assert.match(
    run.stdout,
    /FAIL  a signed-in visitor sees the author byline.*no byline/,
  );
  assert.match(run.stdout, /4\/5 behaviours hold/);
});
