import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * @typedef { { kind: "capture", status: number }
 * | { kind: "fixture", heading: string }
 * | { kind: "page", status: number, heading: string }
 * | { kind: "redirect", path: string, returnTo?: string | null, returnPath?: string }
 * | { kind: "message", text: string, signIn?: string } } Expected
 * @typedef {{ route: string, url: string, name: string, data: string, guard: string, expected: Expected }} Entry
 * @typedef {{path: string, guard: string, catchAll: boolean}} CatalogRoute
 */

/** @type {{accounts: {key: string, display_name: unknown}[]}} */
const { accounts } = JSON.parse(
  readFileSync(
    new URL("../harness/test-copy/accounts.json", import.meta.url),
    "utf8",
  ),
);
const author = accounts.find(({ key }) => key === "AUTHOR")?.display_name;
assert(
  typeof author === "string" && author.trim().length > 0,
  "The test copy must have a named AUTHOR profile",
);

export const authorDisplayName = author;

const prompt = "summarise-a-meeting-transcript";
const skill = "review-a-pull-request-for-risky-changes";
const workflow = "weekly-research-digest";
const kit = "launch-week-prompt-kit";
const collection = "0b000000-0000-4000-a000-000000000501";
const missingId = "00000000-0000-0000-0000-000000000000";
const missingProfile = "baseline-no-public-profile";

/** @type {Record<string, [sample: string, heading: string]>} */
const fixtures = {
  "/prompts/:slug": [prompt, "Summarise a meeting transcript"],
  "/skills/:slug": [skill, "Review a pull request for risky changes"],
  "/workflows/:slug": [workflow, "Weekly research digest"],
  "/prompt-kits/:slug": [kit, "Launch week prompt kit"],
  "/u/:username": [authorDisplayName, authorDisplayName],
  "/collections/:id": [collection, "Starter collection"],
};

/** @type {Record<string, [sample: string, status: number, heading: string]>} */
const misses = {
  "/prompt-kits/:slug": ["baseline-no-public-kit", 404, "Prompt Kit Not Found"],
  "/u/:username": [missingProfile, 404, "Creator Not Found"],
  "/collections/:id": [missingId, 404, "Collection not found"],
  "/u/:username/activity": [missingProfile, 200, "User not found"],
  "/blog/:slug": ["baseline-no-published-post", 200, "Post not found"],
  "/blog/category/:slug": ["baseline-no-category", 200, "Category not found"],
  "/blog/tag/:slug": ["baseline-no-tag", 200, "Tag not found"],
};

/** @type {Record<string, [sample: string, data: string]>} */
const guardSamples = {
  "/prompts/:slug/edit": [
    "conduct-a-project-premortem-and-plan-revision",
    "sitemap",
  ],
  "/library/:slug/edit": [
    "conduct-a-project-premortem-and-plan-revision",
    "sitemap",
  ],
  "/library/:slug/versions": [
    "conduct-a-project-premortem-and-plan-revision",
    "sitemap",
  ],
  "/skills/:slug/edit": ["anti-hallucination-reasoning-protocol", "sitemap"],
  "/workflows/:slug/edit": ["create-validation-workflow", "sitemap"],
  "/prompt-kits/:slug/edit": ["baseline-no-public-kit", "synthetic"],
  "/collections/:id/edit": [missingId, "synthetic"],
  "/team/:id/settings": [missingId, "synthetic"],
  "/team/:id/activity": [missingId, "synthetic"],
  "/blog/admin/posts/:id/edit": [missingId, "synthetic"],
};

/** @type {Record<string, string>} */
const fixtureGuardSamples = {
  "/prompts/:slug/edit": prompt,
  "/library/:slug/edit": prompt,
  "/library/:slug/versions": prompt,
  "/skills/:slug/edit": skill,
  "/workflows/:slug/edit": workflow,
  "/prompt-kits/:slug/edit": kit,
  "/collections/:id/edit": collection,
};

const mixedCaseHandoff =
  "/Create-From-Menerio?title=Caf%C3%A9&body=one+two%26three&entity_type=skill";

const returnToRequestedRoute = new Set([
  "/admin",
  "/settings",
  "/library",
  "/collections/new",
  "/profile/edit",
  "/prompt-kits/new",
  "/prompts/new",
  "/prompts/wizard",
  "/skills/new",
  "/workflows/new",
  "/library/:slug/edit",
  "/library/:slug/versions",
  "/prompt-kits/:slug/edit",
  "/prompts/:slug/edit",
  "/skills/:slug/edit",
  "/team/:id/settings",
  "/workflows/:slug/edit",
]);

/** @type {Record<string, Expected>} */
const otherGuards = {
  // Main reaches sign-in from these routes, but rewrites the return query
  // again while the source component is still mounted.
  "/create-from-menerio": {
    kind: "redirect",
    path: "/auth",
    returnPath: "/create-from-menerio",
  },
  "/blog/admin": { kind: "redirect", path: "/auth" },
  "/blog/admin/categories": { kind: "redirect", path: "/auth" },
  "/blog/admin/media": { kind: "redirect", path: "/auth" },
  "/blog/admin/tags": { kind: "redirect", path: "/auth" },
  "/blog/admin/posts": { kind: "redirect", path: "/auth" },
  "/blog/admin/posts/new": { kind: "redirect", path: "/auth" },
  "/blog/admin/posts/:id/edit": { kind: "redirect", path: "/auth" },
  "/dashboard": { kind: "redirect", path: "/auth", returnTo: "/library" },
  "/team/:id/activity": { kind: "redirect", path: "/auth", returnTo: null },
  "/collections/:id/edit": {
    kind: "redirect",
    path: "/collections",
    returnTo: null,
  },
  "/team/join": {
    kind: "message",
    text: "This invite link is missing its token.",
  },
  "/activity": {
    kind: "message",
    text: "Activity is private to each account. Sign in to see yours.",
    signIn: "/activity",
  },
};

/** @param {string} route @param {string} [sample] */
function sampleUrl(route, sample) {
  return route.replace(/:\w+/g, () => {
    assert(sample, `Missing sample for ${route}`);
    return encodeURIComponent(sample);
  });
}

/** @param {string} route @param {string} url @param {string} guard @returns {Expected} */
function expectedOutcome(route, url, guard) {
  if (otherGuards[route]) return otherGuards[route];
  if (returnToRequestedRoute.has(route)) {
    return { kind: "redirect", path: "/auth", returnTo: url };
  }
  assert.equal(guard, "public", `Missing guard outcome for ${route}`);
  return { kind: "capture", status: 200 };
}

/** @param {CatalogRoute[]} routes @returns {Entry[]} */
export function buildBaselineCases(routes) {
  const requiredRoutes = [
    ...Object.keys(fixtures),
    ...Object.keys(misses),
    ...returnToRequestedRoute,
    ...Object.keys(otherGuards),
  ];
  const paths = new Set(
    routes.filter((route) => !route.catchAll).map(({ path }) => path),
  );
  for (const route of requiredRoutes) {
    assert(paths.has(route), `Missing required baseline route ${route}`);
  }
  assert.equal(
    routes.filter(({ catchAll }) => catchAll).length,
    1,
    "Expected one catalog catch-all",
  );

  /** @type {Entry[]} */
  const entries = [];
  for (const { path: route, guard, catchAll } of routes) {
    if (catchAll) continue;
    const name =
      route === "/" ? "root" : route.slice(1).replace(/[^\w.-]+/g, "_");
    const fixture = fixtures[route];
    const miss = misses[route];

    if (fixture) {
      const [sample, heading] = fixture;
      entries.push({
        route,
        url: sampleUrl(route, sample),
        data: "fixture",
        guard,
        name: miss ? `${name}_fixture` : name,
        expected: { kind: "fixture", heading },
      });
    }
    if (miss) {
      const [sample, status, heading] = miss;
      entries.push({
        route,
        url: sampleUrl(route, sample),
        data: "synthetic",
        guard,
        name,
        expected: { kind: "page", status, heading },
      });
    }
    if (fixture || miss) continue;

    const [sample, data] = guardSamples[route] ?? [undefined, "static"];
    const url = sampleUrl(route, sample);
    entries.push({
      route,
      url,
      guard,
      name,
      data,
      expected: expectedOutcome(route, url, guard),
    });

    const guardFixture = fixtureGuardSamples[route];
    if (guardFixture) {
      const fixtureUrl = sampleUrl(route, guardFixture);
      entries.push({
        route,
        url: fixtureUrl,
        guard,
        name: `${name}_fixture`,
        data: "fixture",
        expected: expectedOutcome(route, fixtureUrl, guard),
      });
    }
    if (route === "/create-from-menerio") {
      entries.push({
        route,
        url: mixedCaseHandoff,
        guard,
        name: `${name}_mixed_case`,
        data: "synthetic",
        expected: expectedOutcome(route, mixedCaseHandoff, guard),
      });
    }
  }

  entries.push(
    {
      route: "*",
      url: "/this-route-does-not-exist",
      data: "synthetic",
      guard: "catch-all",
      name: "catch-all-404",
      expected: { kind: "page", status: 404, heading: "Page not found" },
    },
    {
      route: "/__tokens",
      url: "/__tokens",
      data: "scaffolding",
      guard: "public",
      name: "__tokens",
      expected: { kind: "capture", status: 404 },
    },
  );

  assert.equal(
    new Set(entries.map(({ name }) => name)).size,
    entries.length,
    "Duplicate baseline case name",
  );
  return entries;
}

export function catalogBaselineCases() {
  const { routes } = JSON.parse(
    readFileSync(new URL("./routes.json", import.meta.url), "utf8"),
  );
  return buildBaselineCases(routes);
}

/** @param {unknown} inventory */
export function validateBaselineCases(inventory) {
  const expected = catalogBaselineCases();
  assert.deepStrictEqual(
    inventory,
    expected,
    "Baseline inventory differs from the required cases. Run node migration/build-screenshot-urls.mjs",
  );
  return expected;
}
