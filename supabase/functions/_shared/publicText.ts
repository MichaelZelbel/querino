// Which columns of an artifact are text that visitors can read, and so text
// that moderation has to read.
//
// WHY THIS IS ONE LIST (9 December 2026)
//
// The moderation trigger and the worker each kept their own idea of the
// public text: title, description and content. But a Discover card shows a
// prompt's `summary`, a workflow with no content shows its `json`, and every
// type shows its tags. An author could publish clean text, pass the review,
// and then rewrite any of those fields with anything, unreviewed; a suspended
// account could still rewrite them on a public item.
//
// The database holds the same list in public.artifact_public_text() (migration
// 20261209120000). tests/web/data_publicTextMatchesDatabase_test.ts fails when
// the two disagree, so a new public column is added in both places or the
// build is red.

// The order matters: the classifier reads a limited number of slices from the
// start of the joined text (_shared/moderationQueue.ts), so the short columns
// a card or a detail header shows come first and the long, free-form ones
// (content, json) last. Otherwise enough harmless content could push a
// violating summary past the part that is read.

/** Table name, as the database function receives it (TG_TABLE_NAME). */
export const PUBLIC_TEXT_COLUMNS: Record<string, string[]> = {
  prompts: [
    "title",
    "summary",
    "description",
    "tags",
    "category",
    "example_output",
    "content",
  ],
  skills: ["title", "description", "tags", "category", "content"],
  prompt_kits: ["title", "description", "tags", "category", "content"],
  workflows: [
    "title",
    "description",
    "tags",
    "filename",
    "category",
    "content",
    "json",
  ],
};

/** One column's value as text: arrays joined by a space, json as JSON. */
function columnText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value
      .map((v) => (typeof v === "string" ? v : JSON.stringify(v)))
      .join(" ");
  }
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/**
 * The text of the given columns of one row, in order, empty ones left out,
 * separated by a blank line. The worker classifies this.
 */
export function joinColumnText(
  columns: string[],
  row: Record<string, unknown>,
): string {
  return columns
    .map((c) => columnText(row[c]))
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join("\n\n");
}

/** The text a visitor can read for one row of an artifact table. */
export function publicTextOf(
  table: string,
  row: Record<string, unknown>,
): string {
  return joinColumnText(PUBLIC_TEXT_COLUMNS[table] ?? [], row);
}
