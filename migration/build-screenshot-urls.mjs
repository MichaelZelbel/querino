// Turns migration/routes.json into concrete URLs for the isolated test copy.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const missingId = "00000000-0000-0000-0000-000000000000";

// Keep these identities in sync with harness/test-copy/seed.sql and accounts.json.
const FIXTURES = {
  "/prompts/:slug": [
    "summarise-a-meeting-transcript",
    "Summarise a meeting transcript",
  ],
  "/skills/:slug": [
    "review-a-pull-request-for-risky-changes",
    "Review a pull request for risky changes",
  ],
  "/workflows/:slug": ["weekly-research-digest", "Weekly research digest"],
  "/prompt-kits/:slug": ["launch-week-prompt-kit", "Launch week prompt kit"],
  "/u/:username": ["test-author", "test-author"],
  "/collections/:id": [
    "0b000000-0000-4000-a000-000000000501",
    "Starter collection",
  ],
};

const MISSING = {
  "/prompt-kits/:slug": ["baseline-no-public-kit", 404, "Prompt Kit Not Found"],
  "/u/:username": ["baseline-no-public-profile", 404, "Creator Not Found"],
  "/collections/:id": [missingId, 404, "Collection not found"],
  "/u/:username/activity": [
    "baseline-no-public-profile",
    200,
    "User not found",
  ],
  "/blog/:slug": ["baseline-no-published-post", 200, "Post not found"],
  "/blog/category/:slug": ["baseline-no-category", 200, "Category not found"],
  "/blog/tag/:slug": ["baseline-no-tag", 200, "Tag not found"],
};

const GUARD_SAMPLES = {
  "/prompts/:slug/edit": FIXTURES["/prompts/:slug"][0],
  "/library/:slug/edit": FIXTURES["/prompts/:slug"][0],
  "/library/:slug/versions": FIXTURES["/prompts/:slug"][0],
  "/skills/:slug/edit": FIXTURES["/skills/:slug"][0],
  "/workflows/:slug/edit": FIXTURES["/workflows/:slug"][0],
  "/prompt-kits/:slug/edit": FIXTURES["/prompt-kits/:slug"][0],
  "/collections/:id/edit": FIXTURES["/collections/:id"][0],
  "/team/:id/settings": missingId,
  "/team/:id/activity": missingId,
  "/blog/admin/posts/:id/edit": missingId,
};

const GUARD_OUTCOMES = {
  "/dashboard": { kind: "redirect", path: "/auth", returnTo: "/library" },
  "/collections/:id/edit": { kind: "redirect", path: "/collections" },
  "/team/join": {
    kind: "message",
    text: "This invite link is missing its token.",
  },
  "/activity": {
    kind: "message",
    text: "Activity is private to each account. Sign in to see yours.",
  },
};

const { routes } = JSON.parse(
  readFileSync(resolve(here, "routes.json"), "utf8"),
);
const slug = (u) =>
  u === "/" ? "root" : u.replace(/^\//, "").replace(/[^\w.-]+/g, "_");

const entries = [];
for (const r of routes) {
  if (r.catchAll) continue;
  const { path: route, guard } = r;
  const name = slug(route);
  const fixture = FIXTURES[route];
  const missing = MISSING[route];
  const guardSample = GUARD_SAMPLES[route];
  const sampleUrl = (value) =>
    route.replace(/:(\w+)/, encodeURIComponent(value));

  if (fixture) {
    const [value, heading] = fixture;
    entries.push({
      route,
      url: sampleUrl(value),
      data: "fixture",
      guard,
      name,
      expected: { kind: "fixture", heading },
    });
  } else if (!missing) {
    const url = guardSample
      ? sampleUrl(guardSample)
      : r.params.length
        ? null
        : r.path;
    const expected =
      GUARD_OUTCOMES[route] ??
      (guard.startsWith("in-page-")
        ? { kind: "redirect", path: "/auth" }
        : undefined);
    entries.push({
      route,
      url,
      data: !url
        ? "UNMAPPED"
        : !guardSample
          ? "static"
          : guardSample === missingId
            ? "synthetic"
            : "fixture",
      guard,
      name,
      expected,
    });
  }
  if (missing) {
    const [sample, status, heading] = missing;
    entries.push({
      route,
      url: sampleUrl(sample),
      data: "synthetic",
      guard,
      name: fixture ? `${name}_missing` : name,
      expected: { kind: "page", status, heading },
    });
  }
}

// The catch-all and the migration scaffolding are photographed too: a 404 that stops
// being a 404 is a regression, and the token gallery is the whole point of the exercise.
entries.push({
  route: "*",
  url: "/this-route-does-not-exist",
  data: "synthetic",
  guard: "catch-all",
  name: "catch-all-404",
  expected: { kind: "page", status: 404, heading: "Page not found" },
});
entries.push({
  route: "/__tokens",
  url: "/__tokens",
  data: "scaffolding",
  guard: "public",
  name: "__tokens",
});

writeFileSync(
  resolve(here, "screenshot-urls.json"),
  JSON.stringify(entries, null, 2) + "\n",
);

const counts = entries.reduce(
  (a, e) => ((a[e.data] = (a[e.data] ?? 0) + 1), a),
  {},
);
console.log(`urls: ${entries.length}`, JSON.stringify(counts));
const unmapped = entries.filter((e) => !e.url);
if (unmapped.length)
  console.log(`UNMAPPED: ${unmapped.map((e) => e.route).join(", ")}`);
