import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import sessionStorageKeys from "../../src/lib/sessionStorageKeys.json" with { type: "json" };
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
const promptPath = "/prompts/summarise-a-meeting-transcript";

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
  let libraryLoads = 0;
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
    if (path === "/supabase.js") {
      response.setHeader("Content-Type", "text/javascript");
      response.end(sdk);
      return;
    }
    if (path === "/settings") {
      settingsLoads += 1;
      if (
        scenario.brokenRoutes ||
        (scenario.reload500 && settingsLoads === 2)
      ) {
        response.statusCode = 500;
      }
    }
    if (path === "/library") libraryLoads += 1;
    response.setHeader("Content-Type", "text/html");
    response.end(`<!doctype html><main></main><script src="/supabase.js"></script><script type="module">
      const broken = ${Boolean(scenario.brokenRoutes)};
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
      const workspaceError = ${JSON.stringify(scenario.workspaceError ?? "")};
      const workspaceKey = ${JSON.stringify(sessionStorageKeys.WORKSPACE_STORAGE_KEY)};
      const loseWorkspace = ${Boolean(scenario.loseWorkspace)};
      const confirmClean = ${Boolean(scenario.confirmClean)};
      const cleanEditFault = ${JSON.stringify(scenario.cleanEditFault ?? "")};
      const savedName = "Reader";
      const hardReturn = ${Boolean(scenario.hardReturn)};
      const main = document.querySelector("main");

      function render(path, workspaceHop = false) {
        main.innerHTML = "";
        if (reader && !(broken && path === prompt)) main.innerHTML = '<button aria-label="Account menu">Account</button>';
        if (path === "/settings" && reader) main.innerHTML += "<p>" + reader + "</p>";
        if (path === "/profile/edit") {
          main.innerHTML += '<input placeholder="Your Name" value="' + savedName + '"><span hidden>Unsaved changes</span>';
        }
        if (path === "/auth") main.innerHTML += '<button role="tab">Sign In</button>';
        if (path !== "/auth") main.innerHTML += '<a href="/discover">Discover</a><a href="/library">Library</a>';
        if (workspaceHop && path === workspaceError) {
          main.innerHTML += "<h1>Something went wrong</h1>";
          return;
        }
        if (path === "/library") main.innerHTML += "<h1>My Library</h1>";
        if (path === "/discover") {
          main.innerHTML += '<button role="tab">Prompts</button>';
          main.innerHTML += '<a href="' + prompt + '">Seeded prompt</a>';
          fetch(api + "/rest/v1/prompts", {
            headers: { apikey: ${JSON.stringify(scenario.staleKey ? "stale" : anonKey)} }
          }).catch(() => {});
        }
        if (path === prompt) {
          main.innerHTML += '<h1>Summarise a meeting transcript</h1><a href="/u/test-author">Author</a>';
        }
      }

      main.addEventListener("input", ({ target }) => {
        target.nextElementSibling.hidden = target.value === savedName;
      });

      document.addEventListener("click", event => {
        const link = event.target.closest("a");
        if (link) {
          const from = location.pathname;
          const destination = new URL(link.href).pathname;
          if (hardReturn && from === "/discover" && destination === "/library") return;
          event.preventDefault();
          if (broken && ["/library", "/profile/edit"].includes(location.pathname)) return;
          if (from === "/profile/edit") {
            const dirty = document.querySelector("input").value !== savedName;
            if ((dirty || confirmClean) && !confirm("Discard the draft?")) return;
            if (!dirty && destination === "/discover") {
              if (cleanEditFault === "inert") return;
              if (cleanEditFault === "route error") {
                history.pushState(null, "", link.href);
                main.innerHTML = "<h1>Something went wrong</h1>";
                return;
              }
            }
          }
          if (loseWorkspace && from === "/discover" && destination === "/library") {
            localStorage.removeItem(workspaceKey);
          }
          history.pushState(null, "", link.href);
          render(destination, ["/library", "/discover"].includes(from));
        }
        if (event.target.matches('[aria-label="Account menu"]')) {
          main.insertAdjacentHTML("beforeend", "<p>" + reader + "</p>");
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
        if (path === "/auth" && (reader || broken)) {
          history.replaceState(null, "", "/settings");
          render("/settings");
          return;
        }
        render(path);
      }
      start();
    </script>`);
  });

  const { tmp, runner } = checkout({ apiPort: api.port, browser: true });
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const args = [runner];
  if (scenario.closeFault) {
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
        let faultedContext;
        browser.newContext = async options => {
          if (faultedContext) {
            console.error("Active pages at handoff: " + faultedContext.pages().length);
          }
          const context = await newContext(options);
          if (!faultedContext && (fault === "preflight" || options.storageState)) {
            faultedContext = context;
            if (fault === "page") {
              const newPage = context.newPage.bind(context);
              context.newPage = async () => {
                const page = await newPage();
                page.close = async () => { throw new Error("Synthetic page close failure"); };
                return page;
              };
            }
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
    tokenPosts,
    foreignRequests,
    settingsLoads,
    libraryLoads,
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
});

test("session storage cleared by the page stays absent after reload", async (t) => {
  const run = await runBrowser(t, { settingsFault: "clear" });
  assert.equal(run.code, 1);
  assert.match(run.stdout, /FAIL  the session survives a reload/);
  assert.match(run.stdout, /4\/5 behaviours hold/);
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

test("reports every case when documents, navigation and signed-in rendering are broken", async (t) => {
  const run = await runBrowser(t, { brokenRoutes: true });
  assert.equal(run.code, 1);
  assert.match(run.stdout, /FAIL  the session survives a reload.*HTTP 500/);
  assert.match(run.stdout, /FAIL  the workspace selection outlives navigation/);
  assert.match(
    run.stdout,
    /FAIL  the unsaved-changes blocker stops navigation/,
  );
  assert.match(
    run.stdout,
    /FAIL  the OAuth redirect key is reachable on the auth page/,
  );
  assert.match(run.stdout, /FAIL  a signed-in visitor sees the author byline/);
  assert.match(run.stdout, /0\/5 behaviours hold/);
});

for (const workspaceError of ["/discover", "/library"]) {
  test(`rejects a route error after in-app navigation to ${workspaceError}`, async (t) => {
    const run = await runBrowser(t, { workspaceError });
    assert.equal(run.code, 1);
    assert.match(
      run.stdout,
      /FAIL  the workspace selection outlives navigation/,
    );
    assert.match(run.stdout, /4\/5 behaviours hold/);
  });
}

test("rejects a healthy Library return that replaces the document", async (t) => {
  const run = await runBrowser(t, { hardReturn: true });
  assert.equal(run.code, 1);
  assert.match(
    run.stdout,
    /FAIL  the workspace selection outlives navigation.*Navigation to \/library replaced the document/,
  );
  assert.match(run.stdout, /4\/5 behaviours hold/);
  assert.equal(run.libraryLoads, 2);
});

test("rejects a failed Settings reload with valid Reader markup", async (t) => {
  const run = await runBrowser(t, { reload500: true });
  assert.equal(run.code, 1);
  assert.match(
    run.stdout,
    /FAIL  the session survives a reload.*Settings reload document failed/,
  );
  assert.match(run.stdout, /4\/5 behaviours hold/);
  assert.equal(run.settingsLoads, 2);
});

test("requires clean Edit Profile navigation to work without confirmation", async (t) => {
  const run = await runBrowser(t, { confirmClean: true });
  assert.equal(run.code, 1);
  assert.match(
    run.stdout,
    /FAIL  the unsaved-changes blocker stops navigation.*clean/,
  );
  assert.match(run.stdout, /4\/5 behaviours hold/);
});

for (const reload500 of [false, true]) {
  test(`reports later cases after Settings disposal fails (reload failure: ${reload500})`, async (t) => {
    const run = await runBrowser(t, { closeFault: "settings", reload500 });
    assert.equal(run.code, 1);
    assert.match(
      run.stdout,
      /FAIL  the session survives a reload.*Synthetic request disposal failure/,
    );
    assert.doesNotMatch(run.stdout, /PASS  the session survives a reload/);
    if (reload500)
      assert.match(
        run.stdout,
        /FAIL  the session survives a reload.*Settings reload document failed/,
      );
    assert.equal(run.stdout.match(/^PASS  /gm)?.length, 4);
    assert.match(run.stdout, /4\/5 behaviours hold/);
    assert.deepEqual(
      run.stderr.match(/^Active pages at handoff: \d+$/gm),
      Array(4).fill("Active pages at handoff: 0"),
    );
  });
}

test("stops before the next case when Settings pages cannot be closed", async (t) => {
  const run = await runBrowser(t, { closeFault: "page" });
  assert.equal(run.code, 1);
  assert.match(
    run.stdout,
    /FAIL  the session survives a reload.*Context teardown failed/,
  );
  assert.match(run.stderr, /Case pages are still open/);
  assert.doesNotMatch(run.stderr, /Active pages at handoff/);
  assert.equal(run.libraryLoads, 0);
});

for (const cleanEditFault of ["inert", "route error"]) {
  test(`rejects clean Edit Profile navigation with a ${cleanEditFault} destination`, async (t) => {
    const run = await runBrowser(t, { cleanEditFault });
    assert.equal(run.code, 1);
    assert.match(
      run.stdout,
      /FAIL  the unsaved-changes blocker stops navigation/,
    );
    assert.match(run.stdout, /4\/5 behaviours hold/);
  });
}

test("rejects workspace storage loss even when both destinations render", async (t) => {
  const run = await runBrowser(t, { loseWorkspace: true });
  assert.equal(run.code, 1);
  assert.match(
    run.stdout,
    /FAIL  the workspace selection outlives navigation.*selection was cleared or changed/,
  );
  assert.match(run.stdout, /4\/5 behaviours hold/);
});
