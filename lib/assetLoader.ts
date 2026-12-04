/**
 * Opening asset loader.
 * REQ-1.1, REQ-1.2: preload fonts, overlays, globe textures/geometry, places.json, opening audio.
 * REQ-1.4: post-opening assets are never in the manifest.
 * REQ-1.6: a failed file still settles; loadAssets never rejects.
 * REQ-2.2, REQ-2.3: onSettle reports settled/total for the real Progress_Value.
 * REQ-5.8: audio uses Opus/OGG, with AAC for Safari.
 * REQ-6.5: late assets land in a module-level cache the dashboard can read.
 * Paths come from config/opening.config.ts.
 */
import { audioFormatProbe, openingAssets, postOpeningAudioLayerIds } from "@/config/opening.config";

export type AssetCategory = "font" | "texture" | "audio" | "data" | "geometry";

export interface AssetManifestEntry {
  url: string;
  category: AssetCategory;
  /** Used by the build-time budget check only. */
  bytesBudget?: number;
}

export interface LoadResult {
  url: string;
  ok: boolean;
}

/** REQ-5.8: true when the browser can play Opus in OGG. Safari cannot. */
export function supportsOggOpus(): boolean {
  try {
    if (typeof Audio === "undefined") return false;
    return new Audio().canPlayType(audioFormatProbe) !== "";
  } catch {
    return false;
  }
}

/** REQ-1.1, REQ-1.2, REQ-1.4, REQ-5.8 */
export function buildManifest(
  preferOgg: boolean = supportsOggOpus(),
): AssetManifestEntry[] {
  const entries: AssetManifestEntry[] = [];
  for (const url of openingAssets.fonts) entries.push({ url, category: "font" });
  for (const url of openingAssets.textures.overlays) {
    entries.push({ url, category: "texture" });
  }
  entries.push({ url: openingAssets.textures.globe, category: "texture" });
  for (const url of openingAssets.geometry) {
    entries.push({ url, category: "geometry" });
  }
  for (const url of openingAssets.data) entries.push({ url, category: "data" });
  for (const [id, sources] of Object.entries(openingAssets.audio)) {
    // Post-opening audio (e.g. the dashboard glitch layer) is excluded from
    // the opening preload manifest; it loads lazily when first needed.
    if ((postOpeningAudioLayerIds as readonly string[]).includes(id)) continue;
    entries.push({
      url: preferOgg ? sources.ogg : sources.aac,
      category: "audio",
    });
  }
  return entries;
}

/** REQ-6.5: module-level cache of successfully fetched assets. */
const cache = new Map<string, Blob>();
const inflight = new Map<string, Promise<LoadResult>>();

export function getCachedAsset(url: string): Blob | undefined {
  return cache.get(url);
}

export function hasCachedAsset(url: string): boolean {
  return cache.has(url);
}

/** Test helper: clears cache and in-flight requests. */
export function resetAssetCache(): void {
  cache.clear();
  inflight.clear();
}

function fetchOne(url: string): Promise<LoadResult> {
  if (cache.has(url)) return Promise.resolve({ url, ok: true });
  const existing = inflight.get(url);
  if (existing) return existing;

  const p = (async (): Promise<LoadResult> => {
    try {
      const res = await fetch(url);
      if (!res.ok) return { url, ok: false };
      cache.set(url, await res.blob());
      return { url, ok: true };
    } catch {
      return { url, ok: false };
    } finally {
      inflight.delete(url);
    }
  })();
  inflight.set(url, p);
  return p;
}

/**
 * Fetches every manifest entry. Never rejects. onSettle fires once per entry
 * with a strictly increasing settled count (REQ-2.2, REQ-1.6).
 */
export function loadAssets(
  manifest: AssetManifestEntry[],
  onSettle: (settled: number, total: number) => void,
): Promise<LoadResult[]> {
  const total = manifest.length;
  let settled = 0;
  return Promise.all(
    manifest.map(async (entry) => {
      const result = await fetchOne(entry.url);
      settled += 1;
      try {
        onSettle(settled, total);
      } catch {
        // A faulty listener must not break loading.
      }
      return result;
    }),
  );
}
