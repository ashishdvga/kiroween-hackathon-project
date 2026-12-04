// Pure compile step for public/places.json (REQ-45, REQ-47, ASM-3 / Requirement 203).
// No filesystem access. scripts/build-places.mjs reads the files and calls this.
//
// REVISED: this used to project each published place down to 5 keys
// (slug/name/country/lat/lng). That broke the place-overlay feature (built after
// this module's first draft), which reads legend/images/chips/sources/etc. from
// places.json at runtime. The compiled shape now matches lib/places.ts's Place
// interface exactly - the full editorial record, not a slim runtime projection.

/** @typedef {{ file: string, text: string }} PlaceSource */
/**
 * @typedef {{ src: string, alt: string, credit: string, licence: string, sourceUrl: string }} RuntimePlaceImage
 */
/** @typedef {{ title: string, url: string }} RuntimePlaceSource */
/**
 * @typedef {{
 *   slug: string, name: string, country: string, region: string, city: string,
 *   lat: number, lng: number, legend: string, images: RuntimePlaceImage[],
 *   chips: string[], type: string, era: string, phenomena: string[],
 *   openToVisitors: string, visiting: string, sources: RuntimePlaceSource[],
 *   namedFigure?: string
 * }} RuntimePlace
 */

export class CompileError extends Error {
  /**
   * @param {string} file
   * @param {string} message
   */
  constructor(file, message) {
    super(`${file}: ${message}`);
    this.name = "CompileError";
    this.file = file;
    this.detail = message;
  }
}

const isText = (v) => typeof v === "string" && v.trim() !== "";
const isNum = (v, min, max) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const strList = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim() !== "") : []);

function projectImage(v) {
  if (typeof v !== "object" || v === null) return null;
  const o = v;
  if (!isText(o.src)) return null;
  return {
    src: o.src,
    alt: isText(o.alt) ? o.alt : "",
    credit: isText(o.credit) ? o.credit : "",
    licence: isText(o.licence) ? o.licence : "",
    sourceUrl: isText(o.sourceUrl) ? o.sourceUrl : "",
  };
}

function projectSource(v) {
  if (typeof v !== "object" || v === null) return null;
  const o = v;
  return isText(o.title) && isText(o.url) ? { title: o.title, url: o.url } : null;
}

/**
 * Parses every source, keeps only status === "published", projects to the full
 * Runtime_Place shape (matching lib/places.ts's Place interface) in fixed key
 * order, sorts by slug in code-unit order and serialises minified with one
 * trailing newline.
 * Throws CompileError on invalid JSON (any file) or a published place with a
 * missing or invalid core field (slug/name/country/lat/lng). Editorial fields
 * (legend, images, chips, etc.) are projected defensively, same as
 * lib/places.ts's parsePlace: missing/invalid optional fields degrade to an
 * empty string/array rather than failing the build, since scripts/validate-places.mjs
 * (a separate guard file, run before this in the build chain) is the authority
 * on whether a published place's editorial content is actually complete enough
 * to publish.
 * @param {PlaceSource[]} sources
 * @returns {{ places: RuntimePlace[], json: string, published: number, skipped: number }}
 */
export function compilePlaces(sources) {
  /** @type {RuntimePlace[]} */
  const places = [];
  let skipped = 0;

  for (const { file, text } of sources ?? []) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new CompileError(file, `invalid JSON (${e instanceof Error ? e.message : String(e)})`);
    }
    // Non-object JSON (null, number, array) has no status, so it counts as skipped.
    if (data === null || typeof data !== "object" || data.status !== "published") {
      skipped++;
      continue;
    }

    const missing = [];
    if (!isText(data.slug)) missing.push("slug");
    if (!isText(data.name)) missing.push("name");
    if (!isText(data.country)) missing.push("country");
    if (!isNum(data.lat, -90, 90)) missing.push("lat");
    if (!isNum(data.lng, -180, 180)) missing.push("lng");
    if (missing.length > 0) {
      throw new CompileError(
        file,
        `published place is missing or has invalid required field(s): ${missing.join(", ")}`,
      );
    }

    places.push({
      slug: data.slug,
      name: data.name,
      country: data.country,
      region: isText(data.region) ? data.region : "",
      city: isText(data.city) ? data.city : "",
      lat: data.lat,
      lng: data.lng,
      legend: isText(data.legend) ? data.legend : "",
      images: Array.isArray(data.images) ? data.images.map(projectImage).filter((x) => x !== null) : [],
      chips: strList(data.chips),
      type: isText(data.type) ? data.type : "",
      era: isText(data.era) ? data.era : "",
      phenomena: strList(data.phenomena),
      openToVisitors: isText(data.openToVisitors) ? data.openToVisitors : "no",
      visiting: isText(data.visiting) ? data.visiting : "",
      sources: Array.isArray(data.sources) ? data.sources.map(projectSource).filter((x) => x !== null) : [],
      ...(isText(data.namedFigure) ? { namedFigure: data.namedFigure } : {}),
    });
  }

  // Code-unit order, not localeCompare (locale-independent, deterministic).
  places.sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));

  return {
    places,
    json: JSON.stringify(places) + "\n",
    published: places.length,
    skipped,
  };
}