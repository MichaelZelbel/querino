import { assertEquals } from "@std/assert";
import {
  artifactDetailLocation,
  artifactDetailPath,
} from "@/lib/artifactListColumns.ts";

Deno.test(
  "detail destinations keep the slug intact and only fall back to ID for a missing slug",
  () => {
    const id = "0b000000-0000-4000-a000-000000000401";
    for (const slug of [null, ""]) {
      assertEquals(
        artifactDetailPath("prompt_kits", { id, slug }),
        `/prompt-kits/${id}`,
      );
    }
    assertEquals(artifactDetailLocation("prompt_kits", { id }), {
      to: "/prompt-kits/$slug",
      params: { slug: id },
    });
    const slug = "interview/é#question?practice";
    assertEquals(artifactDetailLocation("prompt_kits", { id, slug }), {
      to: "/prompt-kits/$slug",
      params: { slug },
    });
    assertEquals(
      artifactDetailPath("prompt_kits", { id, slug }),
      "/prompt-kits/interview%2F%C3%A9%23question%3Fpractice",
    );
  },
);

Deno.test(
  "slug-only destinations leave existing creation and UUID addresses available",
  () => {
    const id = "0b000000-0000-4000-a000-000000000101";
    assertEquals(
      artifactDetailPath("prompts", { id, slug: "wizard" }),
      "/prompts/by-slug/wizard/view",
    );
    assertEquals(
      artifactDetailPath("skills", { id, slug: "wizard" }),
      "/skills/wizard",
    );
    assertEquals(
      artifactDetailPath("workflows", { id, slug: "New" }),
      "/workflows/by-slug/New/view",
    );
    assertEquals(
      artifactDetailPath("prompt_kits", { id, slug: id }),
      `/prompt-kits/by-slug/${id}/view`,
    );
  },
);
