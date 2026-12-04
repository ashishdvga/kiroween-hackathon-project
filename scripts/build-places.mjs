// Compiles content/places/*.json into public/places.json (REQ-45, REQ-47, ASM-3).
// Reads files, delegates parsing/filtering/projection to scripts/lib/compilePlaces.mjs.
// No network calls. `--include-drafts` (used by predev) promotes drafts to
// "published" before compiling so they show on the local globe.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { CompileError, compilePlaces } from "./lib/compilePlaces.mjs";

const includeDrafts = process.argv.includes("--include-drafts");
const dir = "content/places";

// Plain names, not `{ withFileTypes: true }`: on this filesystem (OneDrive-
// synced NTFS), the returned Dirent objects' isFile()/isDirectory() bits are
// unreliable and can report nearly every entry as "not a file" even though
// readdirSync's own name list is complete and correct - this silently
// compiled 0 (or 3, whichever files happened to pass) places into
// public/places.json instead of the real ~99 published ones. A plain name
// list plus the ".json" suffix check (same approach already used by
// scripts/validate-places.mjs, which never hit this bug) avoids Dirent
// entirely.
const sources = readdirSync(dir)
  .filter((name) => name.endsWith(".json") && !name.startsWith("_"))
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
