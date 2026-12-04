// Compiles content/places/*.json into public/places.json (REQ-45, REQ-47, ASM-3).
// Reads files, delegates parsing/filtering/projection to scripts/lib/compilePlaces.mjs.
// No network calls. `--include-drafts` (used by predev) promotes drafts to
// "published" before compiling so they show on the local globe.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { CompileError, compilePlaces } from "./lib/compilePlaces.mjs";

const includeDrafts = process.argv.includes("--include-drafts");
const dir = "content/places";

const sources = readdirSync(dir, { withFileTypes: true })
  .filter((e) => e.isFile() && e.name.endsWith(".json") && !e.name.startsWith("_"))
  .map((e) => e.name)
  .sort()
  .map((file) => {
    const text = readFileSync(`${dir}/${file}`, "utf8");
    if (!includeDrafts) return { file, text };
    try {
      const data = JSON.parse(text);
      if (data && typeof data === "object" && !Array.isArray(data) && data.status === "draft") {
        return { file, text: JSON.stringify({ ...data, status: "published" }) };
      }
    } catch {
      // Invalid JSON: compilePlaces reports it.
    }
    return { file, text };
  });

try {
  const { json, published, skipped } = compilePlaces(sources);
  writeFileSync("public/places.json", json);
  console.log(`compiled ${published} places, skipped ${skipped} drafts`);
} catch (e) {
  if (e instanceof CompileError) {
    console.error(`${dir}/${e.file}: ${e.detail}`);
    process.exit(1);
  }
  throw e;
}
