// Compiles content/places/*.json into public/places.json (REQ-1.2).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const dir = "content/places";
const places = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8")));
writeFileSync("public/places.json", JSON.stringify(places));
console.log(`compiled ${places.length} places`);
