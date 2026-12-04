// Installs erebos-kiro-data-kit.zip at the repo root (REQ-201.1, 201.2, 201.6).
// Never overwrites, never modifies the zip. Zero dependencies: reads the zip
// central directory by hand and inflates with node:zlib.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ZIP_NAME = "erebos-kiro-data-kit.zip";
const ZIP_PATH = path.join(ROOT, ZIP_NAME);

// Guard files the kit installs (requirements.md, "Guard files").
const GUARD_FILES = [
  "content/_guard/blocklist.json",
  "content/_guard/approved.json",
  "scripts/validate-places.mjs",
  "scripts/protect-guardrails.mjs",
  ".kiro/hooks/protect-guardrails.json",
  ".kiro/hooks/validate-place.json",
  ".kiro/steering/place-data.md",
  ".kiro/steering/research-places.md",
  ".github/workflows/validate-places.yml",
  ".github/CODEOWNERS",
];

// The kit does not ship these. An entry at one of these paths is a conflict.
const FORBIDDEN = new Set([".gitignore", "package.json"]);

function fail(message) {
  console.error(`install-kit: ${message}`);
  process.exit(1);
}

function readEntries(buf) {
  // Find End Of Central Directory record (scan backwards).
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) fail(`${ZIP_NAME} is not a valid zip (no end-of-central-directory record).`);

  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) fail(`${ZIP_NAME} has a corrupt central directory.`);
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    entries.push({ name, flags, method, compSize, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function extract(buf, entry) {
  if (entry.flags & 1) fail(`entry "${entry.name}" is encrypted; not supported.`);
  const o = entry.localOffset;
  if (buf.readUInt32LE(o) !== 0x04034b50) fail(`entry "${entry.name}" has a corrupt local header.`);
  const start = o + 30 + buf.readUInt16LE(o + 26) + buf.readUInt16LE(o + 28);
  const raw = buf.subarray(start, start + entry.compSize);
  if (entry.method === 0) return Buffer.from(raw);
  if (entry.method === 8) return zlib.inflateRawSync(raw);
  return fail(`entry "${entry.name}" uses unsupported compression method ${entry.method}.`);
}

function targetFor(name) {
  const normalized = path.posix.normalize(name.replace(/\\/g, "/"));
  if (normalized.startsWith("../") || normalized === ".." || path.posix.isAbsolute(normalized)) {
    fail(`entry "${name}" points outside the repo root.`);
  }
  return { rel: normalized, abs: path.join(ROOT, ...normalized.split("/")) };
}

function main() {
  if (!fs.existsSync(ZIP_PATH)) {
    const present = GUARD_FILES.filter((f) => fs.existsSync(path.join(ROOT, f)));
    if (present.length === GUARD_FILES.length) {
      console.log(`install-kit: ${ZIP_NAME} not found, but the kit appears already installed. Guard files found:`);
      for (const f of present) console.log(`  ok  ${f}`);
      process.exit(0);
    }
    const missing = GUARD_FILES.filter((f) => !present.includes(f));
    console.error(`install-kit: ${ZIP_NAME} not found and guard files are missing:`);
    for (const f of missing) console.error(`  missing  ${f}`);
    fail(`place ${ZIP_NAME} at the repo root (${ROOT}) before running this script.`);
  }

  const buf = fs.readFileSync(ZIP_PATH); // read only; the zip is never written
  const entries = readEntries(buf).filter((e) => !e.name.endsWith("/"));

  // Pass 1: classify every entry before writing anything.
  const plan = [];
  for (const entry of entries) {
    const { rel, abs } = targetFor(entry.name);
    if (FORBIDDEN.has(rel)) fail(`conflict: zip contains "${rel}", which the kit must not ship. Nothing was written.`);
    const data = extract(buf, entry);
    if (!fs.existsSync(abs)) {
      plan.push({ rel, abs, data, action: "create" });
      continue;
    }
    if (!fs.statSync(abs).isFile()) fail(`conflict: "${rel}" exists and is not a file. Nothing was written.`);
    if (!fs.readFileSync(abs).equals(data)) {
      fail(`conflict: "${rel}" exists with different content. Nothing was written.`);
    }
    plan.push({ rel, abs, data, action: "skip" });
  }

  // Pass 2: create absent files only.
  let created = 0;
  let skipped = 0;
  for (const { rel, abs, data, action } of plan) {
    if (action === "skip") {
      skipped++;
      console.log(`  skip    ${rel} (identical)`);
      continue;
    }
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, data, { flag: "wx" }); // wx: never overwrite
    created++;
    console.log(`  create  ${rel}`);
  }
  console.log(`install-kit: done. ${created} created, ${skipped} identical, 0 conflicts. ${ZIP_NAME} left untouched.`);
}

main();
