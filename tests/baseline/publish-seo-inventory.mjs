import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * @typedef {Object} Captured
 * @property {string} route
 * @property {string} url
 * @property {string} title
 * @property {string | null} description
 * @property {string | null} canonical
 * @property {string | null} robots
 * @property {string | null} ogTitle
 * @property {string | null} ogType
 * @property {string | null} ogImage
 * @property {string | null} ogUrl
 * @property {string | null} twitterCard
 * @property {string | null} rss
 * @property {string[]} jsonLdTypes
 */

/**
 * @param {string} out
 * @param {Captured[]} captured
 * @param {number} expectedCount
 * @param {boolean} failed
 */
export function publishSeoInventory(out, captured, expectedCount, failed) {
  if (failed || captured.length !== expectedCount) return;

  captured = [...captured].sort((a, b) => a.route.localeCompare(b.route));
  writeFileSync(
    resolve(out, "seo-inventory.json"),
    JSON.stringify(captured, null, 2) + "\n",
  );

  const withTitle = captured.filter((c) => c.title && c.title !== "Querino");
  const withCanonical = captured.filter((c) => c.canonical);
  const withJsonLd = captured.filter((c) => c.jsonLdTypes.length);

  const lines = [
    "# Browser captures of page metadata",
    "",
    "Captured from the running production build after browser navigation and client updates.",
    "Some route patterns have separate fixture and deliberate-miss captures.",
    "",
    `Cases captured: ${captured.length}. With their own title: ${withTitle.length}.`,
    `With a canonical URL: ${withCanonical.length}. With structured data: ${withJsonLd.length}.`,
    "",
    "See READINESS.md §4 for the isolated-copy setup and the full single-worker comparison.",
    "",
  ];
  for (const c of captured) {
    lines.push(`## \`${c.route}\``);
    lines.push("");
    lines.push(`- captured at: \`${c.url}\``);
    lines.push(`- title: ${c.title ? `\`${c.title}\`` : "(none)"}`);
    lines.push(
      `- description: ${c.description ? `\`${c.description}\`` : "(none)"}`,
    );
    lines.push(`- canonical: ${c.canonical ? `\`${c.canonical}\`` : "(none)"}`);
    if (c.robots) lines.push(`- robots: \`${c.robots}\``);
    lines.push(
      `- og: type \`${c.ogType ?? "-"}\`, image ${c.ogImage ? `\`${c.ogImage}\`` : "(none)"}, url ${c.ogUrl ? `\`${c.ogUrl}\`` : "(none)"}`,
    );
    lines.push(
      `- twitter card: ${c.twitterCard ? `\`${c.twitterCard}\`` : "(none)"}`,
    );
    if (c.rss) lines.push(`- rss link: \`${c.rss}\``);
    lines.push(
      `- structured data: ${c.jsonLdTypes.length ? c.jsonLdTypes.map((t) => `\`${t}\``).join(", ") : "(none)"}`,
    );
    lines.push("");
  }
  writeFileSync(resolve(out, "seo-inventory.md"), lines.join("\n"));
}
