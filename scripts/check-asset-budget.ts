/**
 * Build-time opening asset budget check.
 * REQ-1.5: opening assets total <= 8 MB, audio <= 3 MB, globe texture <= 1 MB.
 * Both audio variants (OGG and AAC) are checked, so the worst case for either
 * browser family stays within budget. Exits non-zero on any violation.
 */
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { assetBudget, openingAssets } from "../config/opening.config";
import { buildManifest } from "../lib/assetLoader";

const publicDir = path.resolve(process.cwd(), "public");

function sizeOf(url: string): number | null {
  const file = path.join(publicDir, url.replace(/^\//, ""));
  return existsSync(file) ? statSync(file).size : null;
}

const mb = (n: number) => (n / 1024 / 1024).toFixed(2) + " MB";

function checkVariant(label: string, preferOgg: boolean): string[] {
  const errors: string[] = [];
  let total = 0;
  let audio = 0;
  for (const entry of buildManifest(preferOgg)) {
    const size = sizeOf(entry.url);
    if (size === null) {
      errors.push(`[${label}] missing file: ${entry.url}`);
      continue;
    }
    total += size;
    if (entry.category === "audio") audio += size;
  }
  const globe = sizeOf(openingAssets.textures.globe) ?? 0;

  console.log(
    `[${label}] total ${mb(total)} / ${mb(assetBudget.totalBytes)}, ` +
      `audio ${mb(audio)} / ${mb(assetBudget.audioBytes)}, ` +
      `globe ${mb(globe)} / ${mb(assetBudget.globeTextureBytes)}`,
  );
  if (total > assetBudget.totalBytes) errors.push(`[${label}] total over budget`);
  if (audio > assetBudget.audioBytes) errors.push(`[${label}] audio over budget`);
  if (globe > assetBudget.globeTextureBytes) {
    errors.push(`[${label}] globe texture over budget`);
  }
  return errors;
}

const errors = [...checkVariant("ogg", true), ...checkVariant("aac", false)];
if (errors.length > 0) {
  for (const e of errors) console.error(e);
  process.exit(1);
}
console.log("Asset budget OK.");
