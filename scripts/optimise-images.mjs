// Resizes and re-encodes Published_Place images to WebP (REQ-48).
// Reads public/uploads/places/** (read-only), writes public/optimised/places/**
// and public/places-images.json. Never touches content/places/*.json.
// No grain, blur or colour change is applied (REQ-48.10).
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import sharp from "sharp";
import { IMAGE_LIMITS, encodeWithinBudget, optimisedPath, planResize } from "./lib/imagePlan.mjs";

const placesDir = "content/places";
const manifestPath = "public/places-images.json";

function loadPublished() {
  const places = [];
  // Plain names, not `{ withFileTypes: true }`: see scripts/build-places.mjs
  // for why Dirent.isFile() is unreliable on this filesystem and silently
  // drops nearly every real file.
  for (const name of readdirSync(placesDir)) {
    if (!name.endsWith(".json") || name.startsWith("_")) continue;
    let data;
    try {
      data = JSON.parse(readFileSync(`${placesDir}/${name}`, "utf8"));
    } catch (err) {
      console.error(`${placesDir}/${name}: invalid JSON (${err.message})`);
      process.exit(1);
    }
    if (data && data.status === "published" && typeof data.slug === "string") places.push(data);
  }
  return places.sort((a, b) => a.slug.localeCompare(b.slug));
}

function loadPreviousManifest() {
  try {
    const parsed = JSON.parse(readFileSync(manifestPath, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

const previous = loadPreviousManifest();
const manifest = {};
const counts = { processed: 0, skipped: 0, warned: 0 };

for (const place of loadPublished()) {
  const entries = [];
  for (const image of Array.isArray(place.images) ? place.images : []) {
    const src = image?.src;
    const input = `public${src}`;
    const outUrl = optimisedPath(src);
    const output = `public${outUrl}`;

    const prior = (previous[place.slug] ?? []).find((m) => m.src === src);
    if (prior && existsSync(output) && existsSync(input) && statSync(output).mtimeMs > statSync(input).mtimeMs) {
      entries.push(prior);
      counts.skipped++;
      continue;
    }

    try {
      const base = sharp(input).rotate();
      const meta = await sharp(input).metadata();
      const swap = (meta.orientation ?? 1) >= 5;
      const srcW = swap ? meta.height : meta.width;
      const srcH = swap ? meta.width : meta.height;
      if (!srcW || !srcH) throw new Error("no image dimensions");
      const size = planResize(srcW, srcH, IMAGE_LIMITS.maxLongEdge);
      const pipeline = base.resize(size.width, size.height, { fit: "inside", withoutEnlargement: true });
      const result = await encodeWithinBudget((q) => pipeline.clone().webp({ quality: q }).toBuffer());
      const info = await sharp(result.buffer).metadata();

      mkdirSync(dirname(output), { recursive: true });
      writeFileSync(output, result.buffer);

      if (result.overBudget) {
        counts.warned++;
        console.warn(`WARN ${input} ${Math.round(result.buffer.length / 1024)} KB at quality ${result.quality}`);
      }
      entries.push({
        src,
        optimised: outUrl,
        width: info.width,
        height: info.height,
        bytes: result.buffer.length,
        quality: result.quality,
      });
      counts.processed++;
    } catch (err) {
      console.error(`${input}: cannot process image (${err.message})`);
      process.exit(1);
    }
  }
  manifest[place.slug] = entries;
}

mkdirSync(dirname(manifestPath), { recursive: true });
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
console.log(
  `optimised ${counts.processed} images, skipped ${counts.skipped} up to date, ${counts.warned} over budget`,
);
