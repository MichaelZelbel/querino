import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { checkout, copyEnv } from "./session-contract-fixture.mjs";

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
