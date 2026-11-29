import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repo = new URL("../../", import.meta.url);
const copyEnv = {
  QUERINO_TEST_COPY_API_URL: "http://127.0.0.1:21000",
  QUERINO_TEST_COPY_ANON_KEY: "synthetic-anon-key",
  QUERINO_TEST_COPY_READER_EMAIL: "reader@example.test",
  QUERINO_TEST_COPY_READER_PASSWORD: "synthetic-password",
};

function checkout({ apiPort = 21000, missingState } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), "querino-session-check-"));
  const runner = join(tmp, "migration", "session-contract-check.mjs");
  mkdirSync(join(tmp, "migration"));
  copyFileSync(new URL("migration/session-contract-check.mjs", repo), runner);
  symlinkSync(
    fileURLToPath(new URL("node_modules", repo)),
    join(tmp, "node_modules"),
    "junction",
  );
  if (!missingState) {
    const stateDir = join(tmp, "harness", ".results", "test-copy");
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(
      join(stateDir, "state.json"),
      JSON.stringify({ ports: { api: apiPort } }),
    );
  }
  return { tmp, runner };
}

function assertRefused({ env, apiPort, missingState, diagnostic }) {
  const { tmp, runner } = checkout({ apiPort, missingState });
  try {
    const preload = join(tmp, "no-fetch.cjs");
    writeFileSync(
      preload,
      'globalThis.fetch = () => { console.error("UNEXPECTED FETCH"); process.exit(99); };',
    );
    const result = spawnSync(process.execPath, ["--require", preload, runner], {
      encoding: "utf8",
      timeout: 5000,
      env: { ...process.env, SHOT_BASE_URL: "", ...copyEnv, ...env },
    });
    assert.ifError(result.error);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, diagnostic);
    assert.doesNotMatch(result.stdout + result.stderr, /UNEXPECTED FETCH/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

for (const variable of Object.keys(copyEnv)) {
  test(`rejects missing ${variable} before fetching`, () => {
    assertRefused({
      env: { [variable]: "" },
      diagnostic: new RegExp(
        `Missing ${variable}.*test-copy.sh up.*test-copy.sh env`,
      ),
    });
  });
}

test("rejects missing checkout state before fetching", () => {
  assertRefused({
    missingState: true,
    diagnostic:
      /Cannot read test-copy state\.json.*test-copy.sh up.*test-copy.sh env/,
  });
});

test("rejects a non-integer state port before fetching", () => {
  assertRefused({
    apiPort: "21000",
    diagnostic: /Invalid API port in test-copy state\.json/,
  });
});

for (const api of ["http://127.0.0.1:22000", "https://remote.example.test"]) {
  test(`rejects the foreign API ${api} before fetching`, () => {
    assertRefused({
      env: { QUERINO_TEST_COPY_API_URL: api },
      diagnostic:
        /QUERINO_TEST_COPY_API_URL does not match this checkout's test copy/,
    });
  });
}

for (const base of [
  "",
  "https://example.test",
  "http://user:secret@127.0.0.1",
  "http://127.0.0.1/discover",
  "http://127.0.0.1/?query",
  "http://127.0.0.1/#fragment",
]) {
  test(`rejects invalid preview origin ${JSON.stringify(base)} before fetching`, () => {
    assertRefused({
      env: { SHOT_BASE_URL: base },
      diagnostic: /SHOT_BASE_URL must be a loopback HTTP origin/,
    });
  });
}

const exec = promisify(execFile);
const email = copyEnv.QUERINO_TEST_COPY_READER_EMAIL;
const anonKey = copyEnv.QUERINO_TEST_COPY_ANON_KEY;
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
          access_token: "synthetic-access-token",
          refresh_token: "synthetic-refresh-token",
          expires_in: 3600,
          token_type: "bearer",
          user: { id: "reader-id", email },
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
    if (path === "/settings") {
      settingsLoads += 1;
      if (scenario.brokenRoutes) response.statusCode = 500;
    }
    response.setHeader("Content-Type", "text/html");
    response.end(`<!doctype html><main></main><script>
      const broken = ${Boolean(scenario.brokenRoutes)};
      const settingsFault = ${JSON.stringify(scenario.settingsFault ?? "")};
      const foreign = ${JSON.stringify(foreign.origin)};
      const api = ${JSON.stringify(api.origin)};
      const path = ${JSON.stringify(path)};
      const email = ${JSON.stringify(email)};
      const prompt = ${JSON.stringify(promptPath)};
      const sessionKey = Object.keys(localStorage).find(key => key.endsWith("-auth-token"));
      const session = JSON.parse(localStorage.getItem(sessionKey));
      const reader = session?.expires_at > Date.now() / 1000;
      const main = document.querySelector("main");

      function render(path) {
        main.innerHTML = "";
        if (reader && !(broken && path === prompt)) main.innerHTML = '<button aria-label="Account menu">Account</button>';
        if (path === "/settings" && reader) main.innerHTML += "<p>" + email + "</p>";
        if (path === "/profile/edit") main.innerHTML += '<input placeholder="Your Name">';
        if (path === "/auth") main.innerHTML += '<button role="tab">Sign In</button>';
        if (path !== "/auth") main.innerHTML += '<a href="/discover">Discover</a><a href="/library">Library</a>';
        if (path === "/discover") {
          main.innerHTML += '<a href="' + prompt + '">Seeded prompt</a>';
          fetch(api + "/rest/v1/prompts", {
            headers: { apikey: ${JSON.stringify(scenario.staleKey ? "stale" : anonKey)} }
          }).catch(() => {});
        }
        if (path === prompt) {
          main.innerHTML += '<h1>Summarise a meeting transcript</h1><a href="/u/test-author">Author</a>';
        }
      }

      document.addEventListener("click", event => {
        const link = event.target.closest("a");
        if (link) {
          event.preventDefault();
          if (broken && ["/library", "/profile/edit"].includes(location.pathname)) return;
          if (location.pathname === "/profile/edit" &&
              document.querySelector("input").value &&
              !confirm("You have unsaved changes. Leave without saving?")) return;
          history.pushState(null, "", link.href);
          render(location.pathname);
        }
        if (event.target.matches('[aria-label="Account menu"]')) {
          main.insertAdjacentHTML("beforeend", "<p>" + email + "</p>");
        }
      });

      async function start() {
        if (path === "/settings" && reader) {
          if (settingsFault === "clear") localStorage.removeItem(sessionKey);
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
        if (broken && path === "/auth") {
          history.replaceState(null, "", "/settings");
          render("/settings");
          return;
        }
        render(path);
      }
      start();
    </script>`);
  });

  const { tmp, runner } = checkout({ apiPort: api.port });
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const result = await exec(process.execPath, [runner], {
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
  return { ...result, tokenPosts, foreignRequests, settingsLoads };
}

test("rejects a served stale anon key before a password POST", async (t) => {
  const run = await runBrowser(t, { staleKey: true });
  assert.equal(run.code, 1);
  assert.match(run.stderr, /Preview configuration does not match/);
  assert.equal(run.tokenPosts, 0);
});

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
