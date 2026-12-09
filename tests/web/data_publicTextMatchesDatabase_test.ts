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

const MIGRATIONS = "supabase/migrations";

/** The newest migration that defines `marker`, so a later redefinition counts. */
async function latestDefinition(marker: string): Promise<string> {
  const names: string[] = [];
  for await (const e of Deno.readDir(MIGRATIONS)) {
    if (e.isFile && e.name.endsWith(".sql")) names.push(e.name);
  }
  names.sort();
  for (const name of names.reverse()) {
    const sql = await Deno.readTextFile(`${MIGRATIONS}/${name}`);
    if (sql.includes(marker)) return sql;
  }
  throw new Error(`no migration defines ${marker}`);
}

Deno.test("the SQL and TypeScript public text lists are the same", async () => {
  const sql = await latestDefinition("FUNCTION public.artifact_public_text(");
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
    for (const fn of [
      "refuse_publish_while_suspended",
      "enqueue_moderation_on_publish",
    ]) {
      const sql = await latestDefinition(
        `CREATE OR REPLACE FUNCTION public.${fn}()`,
      );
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
  assert(PUBLIC_TEXT_COLUMNS.workflows.includes("filename"));
  for (const t of ["skills", "prompt_kits", "workflows"]) {
    assert(PUBLIC_TEXT_COLUMNS[t].includes("category"), t);
  }
  for (const t of Object.keys(PUBLIC_TEXT_COLUMNS)) {
    assert(PUBLIC_TEXT_COLUMNS[t].includes("tags"), t);
  }
});

Deno.test("short card-facing columns come before long ones", () => {
  for (const t of Object.keys(PUBLIC_TEXT_COLUMNS)) {
    const cols = PUBLIC_TEXT_COLUMNS[t];
    assertEquals(cols[0], "title", t);
    assert(cols.indexOf("tags") < cols.indexOf("content"), t);
  }
  assert(
    PUBLIC_TEXT_COLUMNS.workflows.indexOf("content") <
      PUBLIC_TEXT_COLUMNS.workflows.indexOf("json"),
  );
  assert(
    PUBLIC_TEXT_COLUMNS.prompts.indexOf("summary") <
      PUBLIC_TEXT_COLUMNS.prompts.indexOf("content"),
  );
});

Deno.test("the worker turns tags and json into text", () => {
  assertEquals(
    publicTextOf("workflows", {
      title: "T",
      content: "",
      json: { nodes: ["evil"] },
      tags: ["a", "b"],
    }),
    'T\n\na b\n\n{"nodes":["evil"]}',
  );
  // A list of objects is serialised, never "[object Object]".
  assertEquals(
    publicTextOf("workflows", { json: [{ notes: "violating text" }] }),
    '{"notes":"violating text"}',
  );
  assertEquals(
    publicTextOf("workflows", { json: [{ a: 1 }, "x"] }),
    '{"a":1} x',
  );
  assertEquals(joinColumnText(["content"], { content: "x" }), "x");
  assertEquals(publicTextOf("unknown", { title: "x" }), "");
});
