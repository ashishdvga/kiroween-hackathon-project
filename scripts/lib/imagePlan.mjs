// Pure image planning helpers (REQ-48.3, 48.4, 48.5, 48.7). No sharp import:
// the encoder is injected by scripts/optimise-images.mjs.

export const IMAGE_LIMITS = Object.freeze({
  maxLongEdge: 1600,
  maxBytes: 400 * 1024,
  startQuality: 82,
  minQuality: 50,
  qualityStep: 8,
});

const SRC_PREFIX = "/uploads/places/";

/**
 * Long edge <= maxLongEdge, aspect kept (whole px, each side >= 1), never upscales.
 * @returns {{ width: number, height: number }}
 */
export function planResize(width, height, maxLongEdge = IMAGE_LIMITS.maxLongEdge) {
  if (![width, height, maxLongEdge].every((n) => Number.isFinite(n) && n > 0)) {
    throw new RangeError(`planResize: invalid size ${width}x${height} (max ${maxLongEdge})`);
  }
  const long = Math.max(width, height);
  if (long <= maxLongEdge) {
    return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
  }
  const scale = maxLongEdge / long;
  const w = width === long ? maxLongEdge : Math.max(1, Math.round(width * scale));
  const h = height === long ? maxLongEdge : Math.max(1, Math.round(height * scale));
  return { width: w, height: h };
}

/** "/uploads/places/a/1.jpg" -> "/optimised/places/a/1.webp". Other prefixes throw. */
export function optimisedPath(src) {
  if (typeof src !== "string" || !src.startsWith(SRC_PREFIX) || src.includes("..")) {
    throw new Error(`optimisedPath: src must start with ${SRC_PREFIX}: ${String(src)}`);
  }
  const rest = src.slice("/uploads/".length);
  const slash = rest.lastIndexOf("/");
  const dot = rest.lastIndexOf(".");
  const base = dot > slash ? rest.slice(0, dot) : rest;
  return `/optimised/${base}.webp`;
}

/** 82, 74, 66, 58, 50 with the defaults. The last step clamps to minQuality. */
export function qualityLadder(limits = IMAGE_LIMITS) {
  const { startQuality, minQuality, qualityStep } = limits;
  const ladder = [];
  for (let q = startQuality; q > minQuality; q -= qualityStep) ladder.push(q);
  ladder.push(minQuality);
  return ladder;
}

/**
 * Walks the ladder with an injected encoder `(quality) => Buffer | Promise<Buffer>`.
 * Returns the first result <= maxBytes, else the minQuality result with overBudget true.
 * @returns {Promise<{ buffer: Buffer, quality: number, overBudget: boolean }>}
 */
export async function encodeWithinBudget(encode, limits = IMAGE_LIMITS) {
  let last = null;
  for (const quality of qualityLadder(limits)) {
    const buffer = await encode(quality);
    last = { buffer, quality };
    if (buffer.length <= limits.maxBytes) return { buffer, quality, overBudget: false };
  }
  return { ...last, overBudget: true };
}
