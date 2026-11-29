import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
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

function assertRefused({ env, apiPort = 21000, missingState, diagnostic }) {
  const tmp = mkdtempSync(join(tmpdir(), "querino-session-check-"));
  try {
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
