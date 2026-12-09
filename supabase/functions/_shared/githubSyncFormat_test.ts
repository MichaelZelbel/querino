// The worker and the manual sync must agree on paths and bodies, and this is
// the file both import, so the shapes it promises are pinned here.

import {
  assertEquals,
  assertStringIncludes,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  buildPath,
  contentsApiPath,
  generateMarkdown,
  managedFolders,
  normalizeBaseFolder,
} from "./githubSyncFormat.ts";

const ID = "0123abcd-9999-4000-8000-000000000000";

Deno.test("buildPath is slug plus short id inside the type folder", () => {
  assertEquals(
    buildPath("", "prompt", { slug: "hello-world", id: ID }),
    "prompts/hello-world-0123abcd.md",
  );
  assertEquals(
    buildPath("/notes/ai/", "prompt_kit", { slug: "kit", id: ID }),
    "notes/ai/prompt-kits/kit-0123abcd.md",
  );
});

Deno.test("buildPath falls back to the id when there is no slug", () => {
  assertEquals(
    buildPath(null, "skill", { slug: null, id: ID }),
    `skills/${ID}-0123abcd.md`,
  );
});

Deno.test("managedFolders lists the four folders the sync owns", () => {
  assertEquals(managedFolders(""), [
    "prompts/",
    "skills/",
    "workflows/",
    "prompt-kits/",
  ]);
  assertEquals(managedFolders("/base/"), [
    "base/prompts/",
    "base/skills/",
    "base/workflows/",
    "base/prompt-kits/",
  ]);
  assertEquals(normalizeBaseFolder(undefined), "");
});

Deno.test("every managed path starts with one of the managed folders", () => {
  const folders = managedFolders("x");
  for (const type of ["prompt", "skill", "workflow", "prompt_kit"] as const) {
    const path = buildPath("x", type, { slug: "s", id: ID });
    assertEquals(
      folders.some((f) => path.startsWith(f)),
      true,
      path,
    );
  }
});

Deno.test("generateMarkdown carries the content and escapes quotes", () => {
  const md = generateMarkdown("workflow", {
    id: ID,
    title: 'Say "hi"',
    description: "d",
    content: "step one",
    tags: ["a", "b"],
    published: true,
  });
  assertStringIncludes(md, 'title: "Say \\"hi\\""');
  assertStringIncludes(md, 'tags: ["a", "b"]');
  assertStringIncludes(md, "published: true");
  assertStringIncludes(md, "## Workflow\n\nstep one");
});

Deno.test("generateMarkdown escapes a backslash inside a tag", () => {
  const md = generateMarkdown("prompt", {
    id: ID,
    title: "t",
    content: "c",
    tags: ["ends-with\\", 'has "quote"'],
  });
  // Both the backslash and the quote are escaped, so the closing quote of
  // the first item is still a closing quote.
  assertStringIncludes(md, 'tags: ["ends-with\\\\", "has \\"quote\\""]');
});

Deno.test("buildPath never trusts a slug that is not plain words", () => {
  const bad = [
    "../../../../../../repos/o/r/collaborators/mallory?x=",
    "a/b",
    "..",
    "a\\b",
    "a\u0000b",
    "a\nb",
    "",
    ".",
    "a".repeat(201),
  ];
  for (const slug of bad) {
    assertEquals(
      buildPath("", "prompt", { slug, id: ID }),
      `prompts/${ID}-0123abcd.md`,
      slug,
    );
  }
});

Deno.test(
  "buildPath keeps ordinary and non-Latin slugs exactly as before",
  () => {
    assertEquals(
      buildPath("", "prompt", { slug: "my-prompt-2", id: ID }),
      "prompts/my-prompt-2-0123abcd.md",
    );
    assertEquals(
      buildPath("", "prompt", { slug: "привет-мир", id: ID }),
      "prompts/привет-мир-0123abcd.md",
    );
  },
);

Deno.test("buildPath keeps slugs generated from ordinary titles", () => {
  for (const slug of [
    "don’t-panic-—-a-guide",
    "star-⭐-prompt",
    "café-résumé",
    "नमस्ते-दुनिया",
    "สวัสดี-ชาวโลก",
    "a?x=1",
    "a b",
  ]) {
    assertEquals(
      buildPath("", "prompt", { slug, id: ID }),
      `prompts/${slug}-0123abcd.md`,
      slug,
    );
  }
});

Deno.test("normalizeBaseFolder drops empty, dot and dot-dot segments", () => {
  assertEquals(normalizeBaseFolder("../../x//y/./z"), "x/y/z");
  assertEquals(normalizeBaseFolder(".."), "");
  assertEquals(normalizeBaseFolder("notes/ai"), "notes/ai");
});

Deno.test("contentsApiPath encodes each segment and refuses traversal", () => {
  assertEquals(
    contentsApiPath("prompts/привет-0123abcd.md"),
    "prompts/%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82-0123abcd.md",
  );
  assertEquals(contentsApiPath("a b/c?d.md"), "a%20b/c%3Fd.md");
  for (const p of ["a/../b", "./a", "a//b", "/a", "a/", ".."]) {
    let threw = false;
    try {
      contentsApiPath(p);
    } catch {
      threw = true;
    }
    assertEquals(threw, true, p);
  }
});
