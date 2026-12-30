import { createFileRoute, redirect } from "@tanstack/react-router";

// Legacy URL: permanent redirect to /library, replace so it never lands in history.
export const Route = createFileRoute("/dashboard")({
  beforeLoad: () => {
    // The old address leads to a page that needs an account: tell search engines to leave it out.
    throw redirect({
      to: "/library",
      replace: true,
      statusCode: 301,
      headers: { "X-Robots-Tag": "noindex, nofollow" },
    });
  },
});
