// Compiles content/places/*.json into public/places.json (REQ-45, REQ-47).
// Only places with status "published" are compiled. Pass --include-drafts (the
// dev server does) to see draft places on the globe while building. The
// compiled records keep every field so the place overlay needs no extra fetch.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const includeDrafts = process.argv.includes("--include-drafts");
const dir = "content/places";
const places = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => {
    try {
      return JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
    } catch (e) {
      console.error(`Cannot parse ${dir}/${f}: ${e.message}`);
      process.exit(1);
    }
  })
  .filter((p) => includeDrafts || p.status === "published");

writeFileSync("public/places.json", JSON.stringify(places));
console.log(`compiled ${places.length} place(s)${includeDrafts ? " (drafts included)" : " (published only)"}`);