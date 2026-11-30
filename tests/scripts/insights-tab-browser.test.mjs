// Run on Linux with Chromium and mkfifo: node --test tests/scripts/insights-tab-browser.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import {
  lstat,
  mkdtemp,
  readFile,
  readdir,
  readlink,
  rm,
  symlink,
} from "node:fs/promises";
import { createServer } from "node:http";
import { createConnection, createServer as createSocketServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import ts from "typescript";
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

for (const [page, href] of controls) {
  test(`${page}Detail Author edit button has the diagnostic marker`, async () => {
    const source = await readFile(
      new URL(`../../src/pages/${page}Detail.tsx`, import.meta.url),
      "utf8",
    );
    const route = href.split("/")[1];
    const file = ts.createSourceFile(
      `${page}Detail.tsx`,
      source,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    const markers = [];
    function visit(node) {
      if (
        ts.isJsxElement(node) &&
        node.openingElement.tagName.getText() === "Link"
      ) {
        const destination = node.openingElement.attributes.properties.find(
          (attr) => ts.isJsxAttribute(attr) && attr.name.getText() === "to",
        )?.initializer;
        if (
          destination &&
          ts.isJsxExpression(destination) &&
          destination.expression &&
          ts.isTemplateExpression(destination.expression) &&
          destination.expression.head.text === `/${route}/` &&
          destination.expression.templateSpans.at(-1).literal.text === "/edit"
        ) {
          for (const child of node.children) {
            if (
              ts.isJsxElement(child) &&
              child.openingElement.tagName.getText() === "Button"
            ) {
              markers.push(
                ...child.openingElement.attributes.properties.filter(
                  (attr) =>
                    ts.isJsxAttribute(attr) &&
                    attr.name.getText() === "data-author-edit",
                ),
              );
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(file);
    assert.equal(markers.length, 1, `${page}Detail primary edit button`);
  });
}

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
  const content = ["/previous", "/following"].includes(pathname)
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
    <main><h1>Fixture heading</h1>${content}</main>
    <script>
      if (location.pathname === "/fast-missing") {
        sessionStorage.setItem("earlier-route", "visited");
      }
      if (location.pathname === "/previous") {
        console.error("previous-case-console");
        fetch("/drop?previous-case-request").catch(() => {});
      }
      if (location.pathname === "/following" && sessionStorage.getItem("earlier-route") !== "visited") {
        document.querySelector("[aria-label='Open AI Insights']").hidden = true;
      }
    </script>`);
}

async function fixtureOrigin(t, handler = serveFixture) {
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

function runVerifier(
  origin,
  pages,
  { args = [], stderrFull = false, tempDir, failSave = false } = {},
) {
  return spawn(
    "sh",
    [
      "-c",
      stderrFull ? 'exec "$@" 2>/dev/full' : 'exec "$@" 2>&1',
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
      signal: AbortSignal.timeout(120_000),
      env: {
        ...process.env,
        VITE_SUPABASE_URL: origin,
        VITE_SUPABASE_PUBLISHABLE_KEY: "fixture",
        QUERINO_TEST_COPY_AUTHOR_EMAIL: "fixture@example.invalid",
        QUERINO_TEST_COPY_AUTHOR_PASSWORD: "fixture",
        PAGES: pages,
        INSIGHTS_FAIL_SAVE: failSave ? "1" : "",
        ...(tempDir === undefined
          ? {}
          : { INSIGHTS_SCREENSHOT_TMPDIR: tempDir }),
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
  const screenshot = join(dir, "missing-tab-375-light-2.png");
  execFileSync("mkfifo", [screenshot]);
  let dropped = false;
  const origin = await fixtureOrigin(t, (request, response) => {
    if (request.url === "/drop") dropped = true;
    serveFixture(request, response);
  });

  const child = runVerifier(origin, "/previous,/missing,/drop", {
    args: ["--shots", dir],
  });
  const closed = once(child, "close");
  // Leave the merged pipe unread until capture is published and the write can block.
  async function hasCapture() {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const files = await readdir(join(dir, entry.name), {
        withFileTypes: true,
      });
      if (files.some((file) => file.isFile() && file.name.endsWith(".png")))
        return true;
    }
    return false;
  }
  const deadline = Date.now() + 90_000;
  while (
    !(await hasCapture()) &&
    Date.now() < deadline &&
    child.exitCode === null
  ) {
    await setTimeout(50);
  }
  const published = await hasCapture();
  await setTimeout(500);
  const traversedBeforeDrain = dropped;
  const raw = await readOutput(child);
  const [code, signal] = await closed;
  const payload = "p".repeat(2 * 1024 * 1024);
  assert.ok(
    published,
    `the screenshot must be saved alongside the FIFO\n${raw.replace(payload, "[backpressure payload]")}`,
  );
  assert.ok(dropped, "the next route must run after the record drains");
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
  assert.match(missing, /Timeout 100ms exceeded/);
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
  assert.doesNotMatch(missing, /previous-case-(console|request)/);
  const [pngPath] = await assertScreenshots(missing, 1);
  assert.equal(dirname(dirname(pngPath)), dir);
  assert.ok((await lstat(screenshot)).isFIFO());
  assert.match(
    missing,
    /Network request failures [^\n]+\nFAIL \/missing 375px light:/,
  );
  assert.match(output, /page\.goto:.*\/drop/);
  assert.equal(
    [...output.matchAll(/^FAIL \/missing 375px light:/gm)].length,
    1,
  );
});

test("a stalled page reports the snapshot timeout before FAIL", async (t) => {
  const origin = await fixtureOrigin(t);
  const tempDir = await mkdtemp(join(tmpdir(), "insights-stall-"));
  t.after(() => rm(tempDir, { recursive: true, force: true }));
  const child = runVerifier(origin, "/stalled", { tempDir });
  const closed = once(child, "close");
  const output = await readOutput(child);
  assert.deepEqual(await closed, [1, null], output);
  assert.match(
    output,
    /Page state unavailable .*snapshot timed out after 5000ms[\s\S]*?FAIL \/stalled 375px light:/,
  );
});

test("a closed page reports the wait and capture errors before FAIL", async (t) => {
  const origin = await fixtureOrigin(t);
  const child = runVerifier(origin, "/closed");
  const closed = once(child, "close");
  const output = await readOutput(child);
  const [code, signal] = await closed;
  assert.equal(signal, null, output);
  assert.match(
    output,
    /Initial tab wait rejected for \/closed .*has been closed[\s\S]*?Failure screenshot .*has been closed[\s\S]*?FAIL \/closed 375px light:/,
  );
  assert.equal([...output.matchAll(/^FAIL \/closed /gm)].length, 4, output);
  assert.equal(code, 1, output);
  assert.match(output, /^4 overlap\(s\) in \d+ measurements$/m);
});

async function assertScreenshots(output, count) {
  const captures = [
    ...output.matchAll(
      /^Failure screenshot ([^\n]+\.png)\n(?:[^\n]*\n)*?^FAIL ([^\n]+)$/gm,
    ),
  ];
  assert.equal(captures.length, count, output);
  for (const [, path, failure] of captures) {
    const png = await readFile(path);
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(png.readUInt32BE(16), failure.includes("414px") ? 828 : 750);
    assert.equal(png.readUInt32BE(20), 1600);
  }
  return captures.map(([, path]) => path);
}

test("failure captures preserve existing screenshot entries", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "i-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const [directoryLink, fileLink, danglingLink, socketPath] = [
    "375-light",
    "414-light",
    "375-dark",
    "414-dark",
  ].map((variant) => join(dir, `missing-tab-${variant}-1.png`));
  await symlink(dir, directoryLink);
  await symlink(verifier, fileLink);
  await symlink(join(dir, "absent"), danglingLink);
  const listener = createSocketServer((connection) => connection.end());
  listener.listen(socketPath);
  await once(listener, "listening");
  t.after(() => new Promise((resolve) => listener.close(resolve)));
  const origin = await fixtureOrigin(t);
  const captures = new Set();
  for (let run = 0; run < 2; run++) {
    const child = runVerifier(origin, "/fast-missing", {
      args: ["--shots", dir],
    });
    const closed = once(child, "close");
    const output = await readOutput(child);
    assert.deepEqual(await closed, [1, null], output);
    for (const path of await assertScreenshots(output, 4)) {
      assert.equal(dirname(dirname(path)), dir);
      captures.add(path);
    }
  }
  assert.equal(captures.size, 8);
  for (const path of captures) {
    assert.equal(
      (await readFile(path)).subarray(0, 8).toString("hex"),
      "89504e470d0a1a0a",
    );
  }
  assert.equal(await readlink(directoryLink), dir);
  assert.equal(await readlink(fileLink), verifier);
  assert.equal(await readlink(danglingLink), join(dir, "absent"));
  const client = createConnection(socketPath);
  await once(client, "close");
});

for (const [label, destination, error, failSave] of [
  ["a file", verifier, "EEXIST", false],
  ["an empty argument", "", "ENOENT", false],
  ["a double failure", null, "EFBIG", true],
]) {
  test(`${label} reports the primary screenshot save error before FAIL`, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "insights-save-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const origin = await fixtureOrigin(t);
    const child = runVerifier(origin, "/fast-missing", {
      args: ["--shots", destination ?? dir],
      failSave,
    });
    const closed = once(child, "close");
    const output = await readOutput(child);
    assert.deepEqual(await closed, [1, null], output);
    const records = [
      ...output.matchAll(
        /^Failure screenshot ([^\n]+)\n[\s\S]*?^Browser errors [^\n]*\nNetwork request failures [^\n]*\nFAIL \/fast-missing /gm,
      ),
    ];
    assert.equal(records.length, 4, output);
    for (const [, screenshot] of records)
      assert.match(screenshot, new RegExp(error));
  });
}

test("live fallback PNGs and case traversal survive a failed stderr sink", async (t) => {
  const tempDir = await mkdtemp(join(tmpdir(), "insights-fallback-test-"));
  t.after(() => rm(tempDir, { recursive: true, force: true }));
  const origin = await fixtureOrigin(t);
  const child = runVerifier(origin, "/fast-missing,/following", {
    stderrFull: true,
    tempDir,
  });
  const closed = once(child, "close");
  const output = await readOutput(child);
  assert.deepEqual(await closed, [1, null], output);
  const records = [
    ...output.matchAll(
      /^Initial tab wait rejected for \/fast-missing [\s\S]*?^FAIL \/fast-missing [^\n]+/gm,
    ),
  ];
  assert.equal(records.length, 4, output);
  for (const [record] of records) {
    assert.match(record, /Timeout 100ms exceeded/);
    assert.match(record, /name: 'TimeoutError'/);
    assert.match(record, /waiting for locator.*Open AI Insights/);
    const state = record.match(/^Page state (\{.*\})$/m);
    assert.ok(state, record);
    assert.deepEqual(JSON.parse(state[1]), {
      headings: ["Fixture heading"],
      authorEditLinks: controls.map(([, href]) => href),
      tabCount: 1,
      visibleTabCount: 0,
    });
    assert.match(
      record,
      /^Browser errors .*capture console error.*capture page error/m,
    );
    assert.match(
      record,
      /^Network request failures .*"method":"GET".*\/capture-request.*net::ERR_FAILED/m,
    );
  }
  assert.match(
    output,
    /^checked \/following 414px dark after open and close:/m,
  );
  assert.match(output, /^4 overlap\(s\) in 16 measurements$/m);
  for (const path of await assertScreenshots(output, 4)) {
    assert.equal(dirname(dirname(path)), tempDir);
  }
});
