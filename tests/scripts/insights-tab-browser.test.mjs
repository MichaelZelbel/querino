// Run with Chromium and mkfifo available: node --test tests/scripts/insights-tab-browser.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { lstat, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { setTimeout } from "node:timers/promises";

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
  ["PromptKit", "/prompt-kits/fixture/edit"],
];

test("each production Author edit button has the diagnostic marker", async () => {
  for (const [page, href] of controls) {
    const source = await readFile(
      new URL(`../../src/pages/${page}Detail.tsx`, import.meta.url),
      "utf8",
    );
    const route = href.split("/")[1];
    assert.match(
      source,
      new RegExp(
        `<Link to=\\{\`/${route}/[^>]+/edit\`\\}>\\s*<Button\\b[^>]*\\bdata-author-edit=""`,
      ),
      `${page}Detail primary edit button`,
    );
  }
});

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
        ${controls.map(([name, href]) => `<a href="${href}"><button data-author-edit>Update ${name}</button></a>`).join("")}
        <a href="/guides/edit">Edit Kit</a>
        <a href="/library/fixture/edit">Change</a>
        <a href="/hidden/edit" hidden><button data-author-edit>Edit Prompt</button></a>
        <button aria-label="Open AI Insights" hidden>AI</button>`;
  response.end(`<!doctype html><meta name="viewport" content="width=device-width">
    <main><h1>Fixture heading</h1>${content}</main>`);
}

async function fixtureOrigin(t, handler = serveFixture) {
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

function runVerifier(origin, pages, args = []) {
  return spawn(
    "sh",
    [
      "-c",
      'exec "$@" 2>&1',
      "sh",
      process.execPath,
      "--import",
      fixture,
      verifier,
      origin,
      ...args,
    ],
    {
      stdio: ["ignore", "pipe", "ignore"],
      signal: AbortSignal.timeout(45_000),
      env: {
        ...process.env,
        VITE_SUPABASE_URL: origin,
        VITE_SUPABASE_PUBLISHABLE_KEY: "fixture",
        QUERINO_TEST_COPY_AUTHOR_EMAIL: "fixture@example.invalid",
        QUERINO_TEST_COPY_AUTHOR_PASSWORD: "fixture",
        PAGES: pages,
      },
    },
  );
}

async function readOutput(child) {
  let output = "";
  for await (const chunk of child.stdout.setEncoding("utf8")) output += chunk;
  return output;
}

test("a rejected Insights wait records case-owned evidence before FAIL", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "insights-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const screenshot = join(dir, "missing-tab-375-light-4.png");
  execFileSync("mkfifo", [screenshot]);
  let dropped = false;
  const origin = await fixtureOrigin(t, (request, response) => {
    if (request.url === "/drop") dropped = true;
    serveFixture(request, response);
  });

  const child = runVerifier(
    origin,
    "/previous,/stalled,/closed,/missing,/drop",
    ["--shots", dir],
  );
  const closed = once(child, "close");
  // Leave the merged pipe unread until capture is published and the write can block.
  const deadline = Date.now() + 35_000;
  while (
    !(await lstat(screenshot)).isFile() &&
    Date.now() < deadline &&
    child.exitCode === null
  ) {
    await setTimeout(50);
  }
  const published = (await lstat(screenshot)).isFile();
  await setTimeout(500);
  const traversedBeforeDrain = dropped;
  const raw = await readOutput(child);
  const [code, signal] = await closed;
  const payload = "p".repeat(2 * 1024 * 1024);
  assert.ok(
    published,
    "the screenshot must replace the FIFO with a regular PNG",
  );
  assert.equal(
    traversedBeforeDrain,
    false,
    "navigation advanced with the rejection record still backpressured",
  );
  assert.ok(
    raw.includes(payload),
    "the pipe lost part of the browser error record",
  );
  const output = raw.replace(payload, "[backpressure payload]");
  assert.equal(signal, null, output);
  assert.equal(code, 1, output);
  assert.match(
    output,
    /^checked \/previous 375px light after open and close:/m,
  );
  const missing = output.slice(
    output.indexOf("Initial tab wait rejected for /missing"),
    output.indexOf("page.goto:"),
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
  assert.match(missing, /^Failure screenshot .*missing-tab-375-light-4\.png$/m);
  const png = await readFile(screenshot);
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
    ["/stalled", "/closed", "/missing"],
  );
});

test("a rejected wait leaves completed traversal with exit 1", async (t) => {
  const origin = await fixtureOrigin(t);
  const child = runVerifier(origin, "/closed,/previous");
  const closed = once(child, "close");
  const output = await readOutput(child);
  const [code, signal] = await closed;
  assert.equal(signal, null, output);
  assert.match(output, /^checked \/previous 414px dark after open and close:/m);
  assert.equal([...output.matchAll(/^FAIL \/closed /gm)].length, 4, output);
  assert.equal(code, 1, output);
  assert.match(output, /^4 overlap\(s\) in \d+ measurements$/m);
});
