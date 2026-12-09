import { assert, assertEquals, assertStringIncludes } from "@std/assert";
import { buildRssXml, escapeXml, rssItems } from "@/lib/rssFeed.ts";
import { buildSitemapXml, sitemapPath } from "@/lib/sitemapXml.ts";
import { artifactDetailPath } from "@/lib/artifactListColumns.ts";

const ORIGIN = "https://querino.ai";
const NOW = new Date("2026-12-09T12:00:00Z");

// What XML 1.0 forbids in a document: every control character but tab, line
// feed and carriage return, lone surrogates and U+FFFE/U+FFFF.

/* eslint-disable no-control-regex */
const FORBIDDEN =
  /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u;
/* eslint-enable no-control-regex */

Deno.test(
  "escapeXml removes what XML 1.0 forbids and escapes the markup",
  () => {
    const dirty =
      "a\u0001b\u0008c\u000Bd\u000Ce\u001Ff\uFFFEg\uD800h<&>\"'\ttab\n";
    const clean = escapeXml(dirty);
    assertEquals(FORBIDDEN.test(clean), false);
    assertEquals(clean, "abcdefgh&lt;&amp;&gt;&quot;&apos;\ttab\n");
    // Real text, emoji included, survives.
    assertEquals(escapeXml("Grüße 日本語 🚀"), "Grüße 日本語 🚀");
  },
);

Deno.test(
  "a control character in a title cannot make the feed unparseable",
  () => {
    const items = rssItems(ORIGIN, {
      prompts: [
        {
          title: "Bad\u000Btitle\u0001",
          slug: "bad-title",
          summary: "ok\u0008",
          is_public: true,
          team_id: null,
          published_at: "2026-12-08T10:00:00Z",
          author: { display_name: "Ada\u0002" },
        },
      ],
    });
    assertEquals(items.length, 1);
    const xml = buildRssXml(ORIGIN, items, NOW);
    assertEquals(FORBIDDEN.test(xml), false);
    assertStringIncludes(xml, "<title>Badtitle</title>");
  },
);

Deno.test(
  "an item whose slug is a reserved word links to its own page, not to a tool",
  () => {
    const row = (title: string, slug: string) => ({
      title,
      slug,
      summary: "s",
      is_public: true,
      published: true,
      team_id: null,
      published_at: "2026-12-08T10:00:00Z",
      author: { display_name: "Ada" },
    });
    const uuidSlug = "0b000000-0000-4000-a000-000000000501";
    const items = rssItems(ORIGIN, {
      prompts: [
        row("Wizard", "wizard"),
        row("New", "new"),
        row("Id", uuidSlug),
      ],
      skills: [row("Wizard skill", "wizard")],
    });
    const links = items.map((i) => i.link).sort();
    assertEquals(links, [
      `${ORIGIN}/prompts/by-slug/${uuidSlug}/view`,
      `${ORIGIN}/prompts/by-slug/new/view`,
      `${ORIGIN}/prompts/by-slug/wizard/view`,
      // Only prompts have a wizard tool.
      `${ORIGIN}/skills/wizard`,
    ]);
  },
);

Deno.test(
  "sitemap slugs are encoded and cannot carry a control character into the XML",
  () => {
    const path = sitemapPath("skills", {
      slug: "café &\u000B<x>",
      updated_at: null,
    });
    assertEquals(path, "/skills/caf%C3%A9%20%26%0B%3Cx%3E");
    const xml = buildSitemapXml(
      ORIGIN,
      [],
      {
        skills: [{ slug: "a\u0001b", updated_at: "2026-12-01T00:00:00Z" }],
        prompts: [{ slug: "wizard", updated_at: "2026-12-01T00:00:00Z" }],
      },
      NOW,
    );
    assertEquals(FORBIDDEN.test(xml), false);
    assertStringIncludes(xml, `<loc>${ORIGIN}/skills/a%01b</loc>`);
    assertStringIncludes(
      xml,
      `<loc>${ORIGIN}/prompts/by-slug/wizard/view</loc>`,
    );
  },
);

Deno.test(
  "artifactDetailPath is what lists, edit redirects and feeds all use",
  () => {
    assertEquals(
      artifactDetailPath("prompts", { slug: "Wizard", id: "x" }),
      "/prompts/by-slug/Wizard/view",
    );
    assert(
      artifactDetailPath("prompt_kits", { slug: "a b", id: "x" }) ===
        "/prompt-kits/a%20b",
    );
  },
);
