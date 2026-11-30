import { writeFileSync } from "node:fs";
import { catalogBaselineCases } from "./baseline-cases.mjs";

const entries = catalogBaselineCases();
writeFileSync(
  new URL("./screenshot-urls.json", import.meta.url),
  JSON.stringify(entries, null, 2) + "\n",
);

console.log(`urls: ${entries.length}`);
