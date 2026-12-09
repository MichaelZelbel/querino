// Which columns are public text is written twice, once per language: in
// public.artifact_public_text() (migration 20261209120000) and in
// supabase/functions/_shared/publicText.ts. The moderation triggers use the
// first and the moderation worker the second, so a column in one list and not
// the other is text that is shown to visitors but never reviewed. This fails
// when they disagree.

import { assert, assertEquals } from "@std/assert";
import {
  joinColumnText,
  PUBLIC_TEXT_COLUMNS,
  publicTextOf,
} from "../../supabase/functions/_shared/publicText.ts";

const MIGRATION =
  "supabase/migrations/20261209120000_every_public_field_is_moderated.sql";

Deno.test("the SQL and TypeScript public text lists are the same", async () => {
  const sql = await Deno.readTextFile(MIGRATION);
  const fromSql: Record<string, string[]> = {};
  for (const m of sql.matchAll(/WHEN '(\w+)' THEN array\[([^\]]*)\]/g)) {
    fromSql[m[1]] = [...m[2].matchAll(/'(\w+)'/g)].map((x) => x[1]);
  }
  assertEquals(
    Object.keys(fromSql).sort(),
    Object.keys(PUBLIC_TEXT_COLUMNS).sort(),
  );
  for (const table of Object.keys(fromSql)) {
    assertEquals(fromSql[table], PUBLIC_TEXT_COLUMNS[table], table);
  }
});

Deno.test(
  "both trigger functions go through the one SQL function",
  async () => {
    const sql = await Deno.readTextFile(MIGRATION);
    for (const fn of [
      "refuse_publish_while_suspended",
      "enqueue_moderation_on_publish",
    ]) {
      const start = sql.indexOf(`FUNCTION public.${fn}()`);
      assert(start >= 0, fn);
      const body = sql.slice(start, sql.indexOf("$fn$;", start));
      assert(
        body.includes("artifact_public_text(TG_TABLE_NAME, to_jsonb(NEW))"),
        fn,
      );
      assert(
        !/NEW\.(title|description|content)\b/.test(body.replace(/--.*$/gm, "")),
        fn,
      );
    }
  },
);

Deno.test("every column a visitor can read is in the list", () => {
  assert(PUBLIC_TEXT_COLUMNS.prompts.includes("summary"));
  assert(PUBLIC_TEXT_COLUMNS.prompts.includes("example_output"));
  assert(PUBLIC_TEXT_COLUMNS.workflows.includes("json"));
  for (const t of Object.keys(PUBLIC_TEXT_COLUMNS)) {
    assert(PUBLIC_TEXT_COLUMNS[t].includes("tags"), t);
  }
});

Deno.test("the worker turns tags and json into text", () => {
  assertEquals(
    publicTextOf("workflows", {
      title: "T",
      content: "",
      json: { nodes: ["evil"] },
      tags: ["a", "b"],
    }),
    'T\n\n{"nodes":["evil"]}\n\na b',
  );
  assertEquals(joinColumnText(["content"], { content: "x" }), "x");
  assertEquals(publicTextOf("unknown", { title: "x" }), "");
});
