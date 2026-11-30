import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  authorDisplayName,
  buildBaselineCases,
  validateBaselineCases,
} from "../../migration/baseline-cases.mjs";

import { publishSeoInventory } from "../baseline/publish-seo-inventory.mjs";

/** @param {string} file */
function readMigration(file) {
  return JSON.parse(
    readFileSync(new URL(`../../migration/${file}`, import.meta.url), "utf8"),
  );
}

test("the committed inventory conforms to the baseline contract", () => {
  const inventory = validateBaselineCases(
    readMigration("screenshot-urls.json"),
  );
  for (const { url, expected } of inventory) {
    if (expected.kind === "capture" && url !== "/__tokens") {
      assert.equal(expected.status, 200, url);
    }
  }
});

test("every required case and its outcome must be present", () => {
  /** @type {import("../../migration/baseline-cases.mjs").Entry[]} */
  const inventory = readMigration("screenshot-urls.json");
  /** @type {{routes: import("../../migration/baseline-cases.mjs").CatalogRoute[]}} */
  const { routes } = readMigration("routes.json");
  const requiredRoutes = new Set();
  for (const [index, entry] of inventory.entries()) {
    if (entry.expected.kind === "capture") continue;
    requiredRoutes.add(entry.route);
    assert.throws(() => validateBaselineCases(inventory.toSpliced(index, 1)));
    const { expected, ...withoutOutcome } = entry;
    assert.throws(() =>
      validateBaselineCases(
        inventory.map((row, i) => (i === index ? withoutOutcome : row)),
      ),
    );
    assert.throws(() =>
      validateBaselineCases(
        inventory.map((row, i) =>
          i === index ? { ...entry, url: null } : row,
        ),
      ),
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

test("regeneration preserves the selected fixtures, deliberate misses and direct entry guards", () => {
  /** @type {import("../../migration/baseline-cases.mjs").Entry[]} */
  const inventory = readMigration("screenshot-urls.json");
  /** @type {[url: string, heading: string][]} */
  const fixtures = [
    [
      "/prompts/summarise-a-meeting-transcript",
      "Summarise a meeting transcript",
    ],
    [
      "/skills/review-a-pull-request-for-risky-changes",
      "Review a pull request for risky changes",
    ],
    ["/workflows/weekly-research-digest", "Weekly research digest"],
    ["/prompt-kits/launch-week-prompt-kit", "Launch week prompt kit"],
    [`/u/${encodeURIComponent(authorDisplayName)}`, authorDisplayName],
    ["/collections/0b000000-0000-4000-a000-000000000501", "Starter collection"],
  ];
  /** @type {[url: string, status: number, heading: string][]} */
  const misses = [
    ["/prompt-kits/baseline-no-public-kit", 404, "Prompt Kit Not Found"],
    ["/u/baseline-no-public-profile", 404, "Creator Not Found"],
    [
      "/collections/00000000-0000-0000-0000-000000000000",
      404,
      "Collection not found",
    ],
    ["/u/baseline-no-public-profile/activity", 200, "User not found"],
    ["/blog/baseline-no-published-post", 200, "Post not found"],
    ["/blog/category/baseline-no-category", 200, "Category not found"],
    ["/blog/tag/baseline-no-tag", 200, "Tag not found"],
    ["/this-route-does-not-exist", 404, "Page not found"],
  ];
  /** @param {string} url */
  const outcome = (url) =>
    inventory.find((entry) => entry.url === url)?.expected;
  for (const [url, heading] of fixtures) {
    assert.deepEqual(outcome(url), { kind: "fixture", heading }, url);
  }
  for (const [url, status, heading] of misses) {
    assert.deepEqual(outcome(url), { kind: "page", status, heading }, url);
  }
  assert.deepEqual(outcome("/library"), {
    kind: "redirect",
    path: "/auth",
    returnTo: "/library",
  });
  const handoff =
    "/Create-From-Menerio?title=Caf%C3%A9&body=one+two%26three&entity_type=skill";
  for (const url of ["/create-from-menerio", handoff]) {
    assert.deepEqual(
      outcome(url),
      {
        kind: "redirect",
        path: "/auth",
        returnPath: "/create-from-menerio",
      },
      url,
    );
  }

  for (const url of [
    "/prompts/conduct-a-project-premortem-and-plan-revision/edit",
    "/library/conduct-a-project-premortem-and-plan-revision/edit",
    "/library/conduct-a-project-premortem-and-plan-revision/versions",
    "/skills/anti-hallucination-reasoning-protocol/edit",
    "/workflows/create-validation-workflow/edit",
    "/prompt-kits/baseline-no-public-kit/edit",
    "/prompts/summarise-a-meeting-transcript/edit",
    "/library/summarise-a-meeting-transcript/edit",
    "/library/summarise-a-meeting-transcript/versions",
    "/skills/review-a-pull-request-for-risky-changes/edit",
    "/workflows/weekly-research-digest/edit",
    "/prompt-kits/launch-week-prompt-kit/edit",
  ]) {
    assert.deepEqual(
      outcome(url),
      {
        kind: "redirect",
        path: "/auth",
        returnTo: url,
      },
      url,
    );
  }
  for (const id of [
    "00000000-0000-0000-0000-000000000000",
    "0b000000-0000-4000-a000-000000000501",
  ]) {
    const url = `/collections/${id}/edit`;
    assert.deepEqual(
      outcome(url),
      {
        kind: "redirect",
        path: "/collections",
        returnTo: null,
      },
      url,
    );
  }
  assert.deepEqual(outcome("/__tokens"), { kind: "capture", status: 404 });
});

test("paired misses keep their historical screenshot keys", () => {
  /** @type {import("../../migration/baseline-cases.mjs").Entry[]} */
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

test("SEO publication replaces both files only for a complete passing capture", (t) => {
  const out = mkdtempSync(join(tmpdir(), "querino-seo-"));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const json = join(out, "seo-inventory.json");
  const md = join(out, "seo-inventory.md");
  writeFileSync(json, "previous JSON\n");
  writeFileSync(md, "previous Markdown\n");
  const captured = [
    {
      route: "/",
      url: "/",
      title: "Example page",
      description: null,
      canonical: null,
      robots: null,
      ogTitle: null,
      ogType: null,
      ogImage: null,
      ogUrl: null,
      twitterCard: null,
      rss: null,
      jsonLdTypes: [],
    },
  ];

  publishSeoInventory(out, captured, 2, false);
  assert.equal(readFileSync(json, "utf8"), "previous JSON\n");
  assert.equal(readFileSync(md, "utf8"), "previous Markdown\n");

  publishSeoInventory(out, captured, 1, true);
  assert.equal(readFileSync(json, "utf8"), "previous JSON\n");
  assert.equal(readFileSync(md, "utf8"), "previous Markdown\n");

  publishSeoInventory(out, captured, 1, false);
  assert.deepEqual(JSON.parse(readFileSync(json, "utf8")), captured);
  assert.match(
    readFileSync(md, "utf8"),
    /Cases captured: 1.*\n[\s\S]*Example page/,
  );
});
