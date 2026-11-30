// Run with Chromium installed: node --test tests/scripts/insights-tab-browser.test.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { closeSync, openSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const verifier = fileURLToPath(
  new URL("../../scripts/check-insights-tab-overlap.mjs", import.meta.url),
);
const fixture = fileURLToPath(
  new URL("./fixtures/insights-tab-browser.mjs", import.meta.url),
);

const controls = [
  ["Prompt", "/library/fixture/edit"],
  ["Skill", "/skills/fixture/edit"],
  ["Workflow", "/workflows/fixture/edit"],
  ["Kit", "/prompt-kits/fixture/edit"],
];

function serveFixture(request, response) {
  const { pathname } = new URL(request.url, "http://127.0.0.1");
  if (pathname === "/auth/v1/token") {
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ access_token: "fixture", expires_in: 3600 }));
    return;
  }
  if (pathname === "/drop") {
    request.socket.destroy();
    return;
  }
  response.setHeader("Content-Type", "text/html");
  const content =
    pathname === "/previous"
      ? `<section style="position:absolute;right:0;top:0;height:800px">
           <button style="position:sticky;top:0" aria-label="Open AI Insights"
             onclick="this.setAttribute('aria-label', this.getAttribute('aria-label') === 'Open AI Insights' ? 'Close insights' : 'Open AI Insights')">AI</button>
         </section>`
      : `
        ${controls.map(([name, href]) => `<a href="${href}"><button>Edit ${name}</button></a>`).join("")}
        <a href="/guides/edit">Edit Kit</a>
        <a href="/library/fixture/edit">Change</a>
        <a href="/hidden/edit" hidden><button>Edit Prompt</button></a>
        <button aria-label="Open AI Insights" hidden>AI</button>`;
  response.end(`<!doctype html><meta name="viewport" content="width=device-width">
    <main><h1>Fixture heading</h1>${content}</main>`);
}

test("a rejected Insights wait records case-owned evidence before FAIL", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "insights-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const server = createServer(serveFixture);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const origin = `http://127.0.0.1:${server.address().port}`;
  const logPath = join(dir, "verifier.log");
  const logFd = openSync(logPath, "w");
  const child = spawn(
    process.execPath,
    ["--import", fixture, verifier, origin, "--shots", dir],
    {
      stdio: ["ignore", logFd, logFd],
      signal: AbortSignal.timeout(40_000),
      env: {
        ...process.env,
        VITE_SUPABASE_URL: origin,
        VITE_SUPABASE_PUBLISHABLE_KEY: "fixture",
        QUERINO_TEST_COPY_AUTHOR_EMAIL: "fixture@example.invalid",
        QUERINO_TEST_COPY_AUTHOR_PASSWORD: "fixture",
        PAGES: "/previous,/missing,/stalled,/closed,/drop",
      },
    },
  );
  closeSync(logFd);
  const [code, signal] = await once(child, "close");
  const output = await readFile(logPath, "utf8");
  assert.equal(signal, null, output);
  assert.equal(code, 1, output);
  assert.match(
    output,
    /^checked \/previous 375px light after open and close:/m,
  );
  const missing = output.slice(
    output.indexOf("Initial tab wait rejected for /missing"),
    output.indexOf("Initial tab wait rejected for /stalled"),
  );
  assert.match(missing, /Timeout 15000ms exceeded/);
  assert.match(missing, /name: 'TimeoutError'/);
  assert.match(missing, /waiting for locator.*Open AI Insights/);
  const state = missing.match(/^Page state (\{.*\})$/m);
  assert.ok(state, missing);
  assert.deepEqual(JSON.parse(state[1]), {
    headings: ["Fixture heading"],
    authorEditLinks: controls.map(([, href]) => href),
    tabCount: 1,
    visibleTabCount: 0,
  });
  assert.match(
    missing,
    /^Browser errors .*capture console error.*capture page error/m,
  );
  assert.match(
    missing,
    /^Network request failures .*"method":"GET".*\/capture-request.*net::ERR_FAILED/m,
  );
  assert.doesNotMatch(missing, /previous-case-request/);
  assert.match(missing, /^Failure screenshot .*missing-tab-375-light-2\.png$/m);
  const png = await readFile(join(dir, "missing-tab-375-light-2.png"));
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(png.readUInt32BE(16), 750);
  assert.equal(png.readUInt32BE(20), 1600);
  assert.match(
    missing,
    /Network request failures [^\n]+\nFAIL \/missing 375px light:/,
  );
  assert.match(
    output,
    /Page state unavailable .*snapshot timed out after 5000ms[\s\S]*?FAIL \/stalled 375px light:/,
  );
  assert.match(
    output,
    /Initial tab wait rejected for \/closed .*has been closed[\s\S]*?Failure screenshot .*has been closed[\s\S]*?FAIL \/closed 375px light:[\s\S]*?page\.goto:.*\/drop/,
  );
  assert.deepEqual(
    [...output.matchAll(/^FAIL (\/\w+) 375px light:/gm)].map(
      (match) => match[1],
    ),
    ["/missing", "/stalled", "/closed"],
  );
});
