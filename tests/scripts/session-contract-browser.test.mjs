import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { rmSync } from "node:fs";
import { createServer } from "node:http";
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
      if (
        scenario.brokenRoutes ||
        (scenario.reload500 && settingsLoads === 2)
      ) {
        response.statusCode = 500;
      }
    }
    if (path === "/library") libraryLoads += 1;
    response.setHeader("Content-Type", "text/html");
    response.end(`<!doctype html><main></main><script>
      const broken = ${Boolean(scenario.brokenRoutes)};
      const settingsFault = ${JSON.stringify(scenario.settingsFault ?? "")};
      const foreign = ${JSON.stringify(foreign.origin)};
      const api = ${JSON.stringify(api.origin)};
      const path = ${JSON.stringify(path)};
      const prompt = ${JSON.stringify(promptPath)};
      const sessionKey = "sb-127-auth-token";
      const session = JSON.parse(localStorage.getItem(sessionKey));
      const expectedTokens = ${JSON.stringify(tokenPair)};
      const reader =
        session?.access_token === expectedTokens.access_token &&
        session.refresh_token === expectedTokens.refresh_token &&
        session.expires_at > Date.now() / 1000 &&
        session.user?.id === "reader-id"
          ? session.user.email
          : null;
      const workspaceError = ${JSON.stringify(scenario.workspaceError ?? "")};
      const hardReturn = ${Boolean(scenario.hardReturn)};
      const main = document.querySelector("main");

      function render(path, workspaceHop = false) {
        main.innerHTML = "";
        if (reader && !(broken && path === prompt)) main.innerHTML = '<button aria-label="Account menu">Account</button>';
        if (path === "/settings" && reader) main.innerHTML += "<p>" + reader + "</p>";
        if (path === "/profile/edit") main.innerHTML += '<input placeholder="Your Name">';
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

      document.addEventListener("click", event => {
        const link = event.target.closest("a");
        if (link) {
          const from = location.pathname;
          const destination = new URL(link.href).pathname;
          if (hardReturn && from === "/discover" && destination === "/library") return;
          event.preventDefault();
          if (broken && ["/library", "/profile/edit"].includes(location.pathname)) return;
          if (location.pathname === "/profile/edit" &&
              document.querySelector("input").value &&
              !confirm("Discard the draft?")) return;
          history.pushState(null, "", link.href);
          render(destination, ["/library", "/discover"].includes(from));
        }
        if (event.target.matches('[aria-label="Account menu"]')) {
          main.insertAdjacentHTML("beforeend", "<p>" + reader + "</p>");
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

  const { tmp, runner } = checkout({ apiPort: api.port, browser: true });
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
