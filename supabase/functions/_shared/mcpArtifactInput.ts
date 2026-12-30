// What an assistant may save as a prompt, skill, workflow or prompt kit: the
// same rules the website's forms have. mcp-lite does not check a call against
// the tool's inputSchema, so until 2026-12-30 an assistant could create (and
// publish) an item without a title or text, a wrong prompt category came back
// as raw database text that did not name the right ones, and a prompt title
// over 100 characters could be saved here but not in the form afterwards.

export type ArtifactKind = "prompt" | "skill" | "workflow" | "prompt kit";

/** The website's categories (src/types/prompt.ts). Prompts accept no others. */
export const CATEGORIES = [
  "writing",
  "coding",
  "business",
  "creative",
  "research",
  "education",
] as const;

/** The website's languages (src/config/languages.ts). */
export const LANGUAGES = [
  "en",
  "de",
  "es",
  "fr",
  "pt",
  "it",
  "nl",
  "pl",
  "tr",
  "ru",
  "ar",
  "ja",
  "ko",
  "zh",
  "hi",
] as const;

const PROMPT_TITLE_MAX = 100;

const isBlank = (v: unknown) => typeof v !== "string" || v.trim() === "";

/** Trimmed, without empty ones and without the same tag in two spellings. */
function cleanTags(tags: unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const tag = String(raw ?? "").trim();
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    out.push(tag);
  }
  return out;
}

/**
 * The input as it may be saved, or the sentence that says what is wrong.
 * On "update" only the fields that were given are checked.
 */
export function checkArtifactInput(
  kind: ArtifactKind,
  input: Record<string, unknown>,
  mode: "create" | "update",
): { values: Record<string, unknown> } | { error: string } {
  const values = { ...input };
  const given = (key: string) => mode === "create" || values[key] !== undefined;
  const nothing = mode === "create" ? "created" : "changed";

  if (given("title")) {
    if (isBlank(values.title)) {
      return { error: `title must not be empty; nothing was ${nothing}` };
    }
    values.title = (values.title as string).trim();
    if (
      kind === "prompt" &&
      (values.title as string).length > PROMPT_TITLE_MAX
    ) {
      return {
        error: `title must be at most ${PROMPT_TITLE_MAX} characters; nothing was ${nothing}`,
      };
    }
  }

  // A workflow may be a JSON file without text, and its text may be cleared
  // with null. Everything else is its text.
  const jsonOnly =
    kind === "workflow" &&
    values.content == null &&
    (mode === "update" ||
      (typeof values.json === "object" &&
        values.json !== null &&
        Object.keys(values.json).length > 0));
  if (given("content") && !jsonOnly && isBlank(values.content)) {
    return {
      error: `${kind === "workflow" ? "a workflow needs content or json" : "content must not be empty"}; nothing was ${nothing}`,
    };
  }

  if (
    kind === "prompt" &&
    given("description") &&
    isBlank(values.description)
  ) {
    return { error: `description must not be empty; nothing was ${nothing}` };
  }

  if (typeof values.category === "string") {
    const known = values.category.trim().toLowerCase();
    if ((CATEGORIES as readonly string[]).includes(known)) {
      values.category = known;
    } else if (kind === "prompt") {
      return {
        error: `category must be one of ${CATEGORIES.join(", ")}; nothing was ${nothing}`,
      };
    }
  } else if (kind === "prompt" && given("category")) {
    return {
      error: `category must be one of ${CATEGORIES.join(", ")}; nothing was ${nothing}`,
    };
  }

  if (values.language != null) {
    const code = String(values.language).trim().toLowerCase().split(/[-_]/)[0];
    if (!(LANGUAGES as readonly string[]).includes(code)) {
      return {
        error: `language must be one of ${LANGUAGES.join(", ")}; nothing was ${nothing}`,
      };
    }
    values.language = code;
  }

  if (Array.isArray(values.tags)) values.tags = cleanTags(values.tags);
  return { values };
}

/** Two database messages a caller meets, said so that it can act on them. */
export function readableDbError(message: string): string {
  if (message.includes("profiles_display_name_unique_ci")) {
    return "this display name is already taken; nothing was changed";
  }
  const m = message.match(/^invalid input syntax for type uuid: "(.*)"$/);
  return m
    ? `id must be an item's id as list_* and search_* return it (a UUID), not "${m[1]}"`
    : message;
}
