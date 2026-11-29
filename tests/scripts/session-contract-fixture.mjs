import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = new URL("../../", import.meta.url);
export const copyEnv = {
  QUERINO_TEST_COPY_API_URL: "http://127.0.0.1:21000",
  QUERINO_TEST_COPY_ANON_KEY: "synthetic-anon-key",
  QUERINO_TEST_COPY_READER_EMAIL: "reader@example.test",
  QUERINO_TEST_COPY_READER_PASSWORD: "synthetic-password",
};

export function checkout({ apiPort = 21000, missingState, browser } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), "querino-session-check-"));
  const runner = join(tmp, "migration", "session-contract-check.mjs");
  mkdirSync(join(tmp, "migration"));
  copyFileSync(new URL("migration/session-contract-check.mjs", repo), runner);
  const storageKeys = "src/lib/sessionStorageKeys.json";
  mkdirSync(join(tmp, "src", "lib"), { recursive: true });
  copyFileSync(new URL(storageKeys, repo), join(tmp, storageKeys));
  if (browser) {
    symlinkSync(
      fileURLToPath(new URL("node_modules", repo)),
      join(tmp, "node_modules"),
      "junction",
    );
  }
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
