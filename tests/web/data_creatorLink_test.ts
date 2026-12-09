import { assertEquals } from "@std/assert";
import {
  CREATOR_LINK_LABEL_ERROR,
  CREATOR_LINK_LABEL_MAX,
  CREATOR_LINK_STATUSES,
  CREATOR_LINK_URL_ERROR,
  CREATOR_LINK_URL_MAX,
  creatorLinkDomain,
  creatorLinkLabelLength,
  creatorLinkNeedsWrite,
  creatorLinkPrefill,
  ITEM_TYPE_OF_TABLE,
  normalizeCreatorLinkUrl,
  USER_LINK_REL,
  validateCreatorLink,
} from "@/lib/creatorLink.ts";

Deno.test("a name of 40 characters passes and one of 41 does not", () => {
  const url = "https://creator.example";
  assertEquals(validateCreatorLink({ url, label: "x".repeat(40) }), {
    ok: true,
    value: { url: "https://creator.example/", label: "x".repeat(40) },
  });
  assertEquals(validateCreatorLink({ url, label: "x".repeat(41) }), {
    ok: false,
    errors: { label: CREATOR_LINK_LABEL_ERROR },
  });
});

Deno.test("an empty address is no link, whatever the name says", () => {
  assertEquals(validateCreatorLink({ url: "  ", label: "My book" }), {
    ok: true,
    value: null,
  });
});

Deno.test("a bare address gets https://", () => {
  assertEquals(
    normalizeCreatorLinkUrl("example.com/x"),
    "https://example.com/x",
  );
  assertEquals(
    normalizeCreatorLinkUrl("example.com:8080/x"),
    "https://example.com:8080/x",
  );
});

Deno.test("only a public web address is accepted", () => {
  for (const bad of [
    "javascript:alert(1)",
    "ftp://x.org",
    "https://user:pw@evil.com",
    "localhost",
    "data:text/html,hi",
  ]) {
    assertEquals(normalizeCreatorLinkUrl(bad), null, bad);
  }
  assertEquals(validateCreatorLink({ url: "javascript:alert(1)", label: "" }), {
    ok: false,
    errors: { url: CREATOR_LINK_URL_ERROR },
  });
});

Deno.test(
  "the domain shown is the host of the stored address, not the name",
  () => {
    assertEquals(
      creatorLinkDomain("https://www.Example.org/path?q"),
      "example.org",
    );
    const link = { label: "google.com", url: "https://shop.example.net/buy" };
    assertEquals(creatorLinkDomain(link.url), "shop.example.net");
    // A look-alike host stays in its xn-- form.
    assertEquals(creatorLinkDomain("https://аpple.com/"), "xn--pple-43d.com");
  },
);

Deno.test(
  "the prefill takes the profile website only when it is usable",
  () => {
    assertEquals(creatorLinkPrefill("mysite.dev"), {
      url: "https://mysite.dev/",
      label: "",
    });
    assertEquals(creatorLinkPrefill(null), { url: "", label: "" });
    assertEquals(creatorLinkPrefill("not a site"), { url: "", label: "" });
  },
);

Deno.test(
  "a name counts emoji as one character each, as the database does",
  () => {
    const url = "https://creator.example";
    const label = "🚀".repeat(40);
    assertEquals(creatorLinkLabelLength(label), 40);
    assertEquals(validateCreatorLink({ url, label }).ok, true);
    assertEquals(validateCreatorLink({ url, label: label + "🚀" }).ok, false);
  },
);

Deno.test("a link a user wrote passes no ranking, opener or referrer", () => {
  assertEquals(
    new Set(USER_LINK_REL.split(" ")),
    new Set(["ugc", "nofollow", "noopener", "noreferrer"]),
  );
});

Deno.test(
  "the form's limits and lists are the ones the table enforces",
  async () => {
    const sql = await Deno.readTextFile(
      "supabase/migrations/20261119120000_a_creator_can_link_their_project.sql",
    );
    const inList = (column: string) =>
      new Set(
        sql
          .match(new RegExp(`${column} IN \\(([^)]*)\\)`))![1]
          .split(",")
          .map((v) => v.trim().replace(/^'|'$/g, "")),
      );
    const maxOf = (column: string) =>
      Number(sql.match(new RegExp(`char_length\\(${column}\\) <= (\\d+)`))![1]);
    assertEquals(
      inList("item_type"),
      new Set(Object.values(ITEM_TYPE_OF_TABLE)),
    );
    assertEquals(inList("status"), new Set(CREATOR_LINK_STATUSES));
    assertEquals(maxOf("label"), CREATOR_LINK_LABEL_MAX);
    assertEquals(maxOf("url"), CREATOR_LINK_URL_MAX);
  },
);

Deno.test(
  "publishing writes the link only when the box differs from the link that was loaded",
  () => {
    const stored = { url: "https://mine.example/", label: "My tool" };
    // Nothing changed: nothing is written, so a stored link is not sent back to review.
    assertEquals(creatorLinkNeedsWrite(stored, { ...stored }), false);
    // Changed address or name: written.
    assertEquals(
      creatorLinkNeedsWrite(stored, { ...stored, url: "https://new.example/" }),
      true,
    );
    assertEquals(
      creatorLinkNeedsWrite(stored, { ...stored, label: "Other" }),
      true,
    );
    // A loaded link and a deliberately emptied box: removed.
    assertEquals(creatorLinkNeedsWrite(stored, null), true);
    // No link stored (the read succeeded): a new link is written, an empty box is not.
    assertEquals(creatorLinkNeedsWrite(null, stored), true);
    assertEquals(creatorLinkNeedsWrite(null, null), false);
  },
);
