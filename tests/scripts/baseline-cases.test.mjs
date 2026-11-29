import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildBaselineCases,
  validateBaselineCases,
} from "../../migration/baseline-cases.mjs";

function readMigration(file) {
  return JSON.parse(
    readFileSync(new URL(`../../migration/${file}`, import.meta.url), "utf8"),
  );
}

test("the committed inventory conforms to the baseline contract", () => {
  validateBaselineCases(readMigration("screenshot-urls.json"));
});

test("every required case and its outcome must be present", () => {
  const inventory = readMigration("screenshot-urls.json");
  const { routes } = readMigration("routes.json");
  const requiredRoutes = new Set();
  for (const [index, entry] of inventory.entries()) {
    if (entry.expected.kind === "capture") continue;
    requiredRoutes.add(entry.route);
    assert.throws(() => validateBaselineCases(inventory.toSpliced(index, 1)));
    const { expected, ...withoutOutcome } = entry;
    assert.throws(() =>
      validateBaselineCases(inventory.with(index, withoutOutcome)),
    );
    assert.throws(() =>
      validateBaselineCases(inventory.with(index, { ...entry, url: null })),
    );
  }
  for (const route of requiredRoutes) {
    assert.throws(() =>
      buildBaselineCases(
        routes.filter(({ path, catchAll }) =>
          route === "*" ? !catchAll : path !== route,
        ),
      ),
    );
  }
});

test("an alternate seeded prompt cannot replace the selected fixture", () => {
  const inventory = readMigration("screenshot-urls.json");
  const index = inventory.findIndex(({ route }) => route === "/prompts/:slug");
  const alternate = {
    ...inventory[index],
    url: "/prompts/explain-a-code-diff-to-a-reviewer",
    expected: { kind: "fixture", heading: "Explain a code diff to a reviewer" },
  };
  assert.throws(() => validateBaselineCases(inventory.with(index, alternate)));
});

test("paired misses keep their historical screenshot keys", () => {
  const inventory = readMigration("screenshot-urls.json");
  for (const name of ["collections_id", "prompt-kits_slug", "u_username"]) {
    assert.equal(
      inventory.find((entry) => entry.name === name)?.expected.kind,
      "page",
    );
    assert.equal(
      inventory.find((entry) => entry.name === `${name}_fixture`)?.expected
        .kind,
      "fixture",
    );
  }
});
