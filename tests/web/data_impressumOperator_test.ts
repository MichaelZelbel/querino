// The Impressum must name the real operator and must not cite repealed laws
// or the EU dispute platform, which closed on 20 July 2025.

import { assert, assertEquals } from "@std/assert";
import { OPERATOR } from "@/lib/operator.ts";

const source = await Deno.readTextFile("src/pages/Impressum.tsx");

Deno.test("operator facts are the registered ones", () => {
  assertEquals(OPERATOR.name, "Zelbel Limited");
  assertEquals(OPERATOR.director, "Michael Zelbel");
  assertEquals(OPERATOR.companyNumber, "05981833");
});

Deno.test("Impressum renders the director and the company number", () => {
  assert(source.includes("OPERATOR.director"));
  assert(source.includes("OPERATOR.companyNumber"));
  assert(source.includes("§ 5 DDG"));
  assert(source.includes("§ 18 (2) MStV"));
});

Deno.test(
  "Impressum no longer cites TMG, RStV or the closed EU platform",
  () => {
    assert(!/TMG/.test(source));
    assert(!/RStV/.test(source));
    assert(!source.includes("ec.europa.eu"));
    assert(!source.includes("Ltd"));
  },
);

Deno.test("no operator page still says Zelbel Ltd", async () => {
  for (const p of ["Privacy", "Terms", "Cookies"]) {
    const text = await Deno.readTextFile(`src/pages/${p}.tsx`);
    assert(!/Zelbel Ltd/.test(text), p);
    assert(text.includes("OPERATOR.name"), p);
  }
});
