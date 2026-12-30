import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  CATEGORIES,
  checkArtifactInput,
  LANGUAGES,
  readableDbError,
} from "./mcpArtifactInput.ts";
import promptTypes from "../../../src/types/prompt.ts" with { type: "text" };
import languageList from "../../../src/config/languages.ts" with { type: "text" };

const prompt = {
  title: "Plan",
  description: "Weekly plan",
  content: "Plan my week",
  category: "writing",
};
const error = (r: ReturnType<typeof checkArtifactInput>) =>
  "error" in r ? r.error : null;

Deno.test("an assistant cannot create an item without a title or text", () => {
  for (const kind of ["prompt", "skill", "workflow", "prompt kit"] as const) {
    for (const field of ["title", "content"]) {
      for (const value of ["", "  \n", undefined]) {
        const r = checkArtifactInput(
          kind,
          { ...prompt, [field]: value },
          "create",
        );
        assertEquals(typeof error(r), "string", `${kind} ${field} ${value}`);
      }
    }
    assertEquals(error(checkArtifactInput(kind, prompt, "create")), null);
  }
});

Deno.test(
  "an update cannot empty a title or text, and checks nothing else",
  () => {
    assertEquals(
      typeof error(checkArtifactInput("skill", { title: " " }, "update")),
      "string",
    );
    assertEquals(
      typeof error(checkArtifactInput("skill", { content: "" }, "update")),
      "string",
    );
    assertEquals(checkArtifactInput("prompt", { tags: [] }, "update"), {
      values: { tags: [] },
    });
  },
);

Deno.test("a workflow may be JSON only, but not nothing", () => {
  assertEquals(
    error(
      checkArtifactInput(
        "workflow",
        { title: "W", json: { steps: [1] } },
        "create",
      ),
    ),
    null,
  );
  assertEquals(
    typeof error(
      checkArtifactInput("workflow", { title: "W", json: {} }, "create"),
    ),
    "string",
  );
  assertEquals(
    error(checkArtifactInput("workflow", { content: null }, "update")),
    null,
  );
});

Deno.test("a wrong prompt category is answered with the right ones", () => {
  assertEquals(
    error(
      checkArtifactInput(
        "prompt",
        { ...prompt, category: "Productivity" },
        "create",
      ),
    ),
    "category must be one of writing, coding, business, creative, research, education; nothing was created",
  );
  assertEquals(
    checkArtifactInput("prompt", { category: " Coding " }, "update"),
    { values: { category: "coding" } },
  );
  // Skills, workflows and kits have no fixed list in the database.
  assertEquals(
    checkArtifactInput("skill", { category: "Productivity" }, "update"),
    { values: { category: "Productivity" } },
  );
});

Deno.test(
  "language, tags and the title length follow the website's forms",
  () => {
    assertEquals(checkArtifactInput("skill", { language: "de-DE" }, "update"), {
      values: { language: "de" },
    });
    assertEquals(
      typeof error(
        checkArtifactInput("skill", { language: "klingon" }, "update"),
      ),
      "string",
    );
    assertEquals(
      checkArtifactInput(
        "skill",
        { tags: ["garden", "Garden", " plan ", ""] },
        "update",
      ),
      { values: { tags: ["garden", "plan"] } },
    );
    assertEquals(
      typeof error(
        checkArtifactInput("prompt", { title: "T".repeat(101) }, "update"),
      ),
      "string",
    );
  },
);

Deno.test("the lists are the website's lists", () => {
  const ids = (text: string, key: string) =>
    [...text.matchAll(new RegExp(`\\{ ${key}: "([a-z]+)", label`, "g"))].map(
      (m) => m[1],
    );
  assertEquals(
    ids(promptTypes, "id").filter((c) => c !== "all"),
    [...CATEGORIES],
  );
  assertEquals(ids(languageList, "code"), [...LANGUAGES]);
});

Deno.test("a made-up id is answered in words", () => {
  assertEquals(
    readableDbError('invalid input syntax for type uuid: "abc"'),
    'id must be an item\'s id as list_* and search_* return it (a UUID), not "abc"',
  );
  assertEquals(readableDbError("timeout"), "timeout");
  assertEquals(
    readableDbError(
      'duplicate key value violates unique constraint "profiles_display_name_unique_ci"',
    ),
    "this display name is already taken; nothing was changed",
  );
});
