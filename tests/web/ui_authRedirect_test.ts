import { assertEquals } from "@std/assert";
import { oauthReturnNotice, signInPath } from "@/lib/authRedirect.ts";
import {
  authHref,
  DEFAULT_REDIRECT,
  safeRedirect,
} from "@/components/auth/authRedirectLogic.ts";

Deno.test("an in-app path is kept, with its query string", () => {
  assertEquals(safeRedirect("/library"), "/library");
  assertEquals(safeRedirect("/discover?type=skills"), "/discover?type=skills");
  assertEquals(
    safeRedirect("/team/join?token=abc#x"),
    "/team/join?token=abc#x",
  );
});

Deno.test(
  "anything that could leave the site falls back to the library",
  () => {
    for (const bad of [
      null,
      undefined,
      "",
      "library",
      "//example.com",
      "https://example.com",
      "javascript:alert(1)",
      // A backslash or a tab is read by the browser as a slash or dropped, so
      // each of these is "//example.com" by the time the URL is parsed. Signed
      // in, /auth?redirect=/%5Cexample.com left the person on a broken 404 view
      // under /auth (2026-09-30, live).
      "/\\example.com",
      "/\t/example.com",
      "/\n/example.com",
      "\\\\example.com",
    ]) {
      assertEquals(safeRedirect(bad), DEFAULT_REDIRECT, String(bad));
    }
  },
);

Deno.test("the sign-in page itself is never a target", () => {
  assertEquals(safeRedirect("/auth"), DEFAULT_REDIRECT);
  assertEquals(safeRedirect("/auth?tab=signup"), DEFAULT_REDIRECT);
  assertEquals(safeRedirect("/auth/callback"), DEFAULT_REDIRECT);
});

Deno.test(
  "the header's sign-in links remember the page they were clicked on",
  () => {
    assertEquals(
      authHref("signin", "/prompts/some-prompt", ""),
      "/auth?redirect=%2Fprompts%2Fsome-prompt",
    );
    assertEquals(
      authHref("signup", "/discover", "?type=skills"),
      "/auth?tab=signup&redirect=%2Fdiscover%3Ftype%3Dskills",
    );
    // Home and the sign-in page itself add nothing.
    assertEquals(authHref("signin", "/"), "/auth");
    assertEquals(authHref("signup", "/"), "/auth?tab=signup");
    assertEquals(authHref("signin", "/auth", "?redirect=%2Flibrary"), "/auth");
  },
);

Deno.test("signInPath keeps the query string and fragment of the page", () => {
  assertEquals(
    signInPath("/library?q=meeting#prompts"),
    "/auth?redirect=%2Flibrary%3Fq%3Dmeeting%23prompts",
  );
  assertEquals(
    signInPath("/create-from-menerio?title=Hi&body=B"),
    "/auth?redirect=%2Fcreate-from-menerio%3Ftitle%3DHi%26body%3DB",
  );
});

Deno.test(
  "signInPath never names the sign-in page itself or another site",
  () => {
    assertEquals(signInPath("/auth"), "/auth?redirect=%2Flibrary");
    assertEquals(signInPath("//example.com"), "/auth?redirect=%2Flibrary");
    assertEquals(signInPath(null), "/auth?redirect=%2Flibrary");
  },
);

Deno.test("a cancelled provider sign-in is explained", () => {
  assertEquals(oauthReturnNotice("", ""), null);
  assertEquals(oauthReturnNotice("?redirect=%2Flibrary", ""), null);
  const cancelled = oauthReturnNotice("?error=access_denied", "");
  assertEquals(cancelled?.startsWith("You cancelled the sign-in"), true);
  assertEquals(
    oauthReturnNotice("", "#error=access_denied&error_code=x")?.startsWith(
      "You cancelled",
    ),
    true,
  );
  assertEquals(
    oauthReturnNotice("?error=server_error", "")?.startsWith(
      "The sign-in did not work",
    ),
    true,
  );
});
