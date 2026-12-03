/**
 * Place records as compiled into public/places.json (REQ-45). parsePlaces is
 * defensive: a malformed entry is dropped, so the globe and the locations
 * count always use the same parsed list (REQ-30).
 */
export interface PlaceImage {
  src: string;
  alt: string;
  credit: string;
  licence: string;
  sourceUrl: string;
}

export interface PlaceSource {
  title: string;
  url: string;
}

export interface Place {
  slug: string;
  name: string;
  country: string;
  region: string;
  city: string;
  lat: number;
  lng: number;
  legend: string;
  images: PlaceImage[];
  chips: string[];
  type: string;
  era: string;
  phenomena: string[];
  openToVisitors: string;
  visiting: string;
  sources: PlaceSource[];
  namedFigure?: string;
}

const isStr = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isStr) : []);

function parseImage(v: unknown): PlaceImage | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (!isStr(o.src)) return null;
  return {
    src: o.src,
    alt: isStr(o.alt) ? o.alt : "",
    credit: isStr(o.credit) ? o.credit : "",
    licence: isStr(o.licence) ? o.licence : "",
    sourceUrl: isStr(o.sourceUrl) ? o.sourceUrl : "",
  };
}

function parseSource(v: unknown): PlaceSource | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  return isStr(o.title) && isStr(o.url) ? { title: o.title, url: o.url } : null;
}

export function parsePlace(v: unknown): Place | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  const lat = o.lat;
  const lng = o.lng;
  if (!isStr(o.slug) || !isStr(o.name) || !isStr(o.country)) return null;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)) return null;
  return {
    slug: o.slug,
    name: o.name,
    country: o.country,
    region: isStr(o.region) ? o.region : "",
    city: isStr(o.city) ? o.city : "",
    lat,
    lng,
    legend: isStr(o.legend) ? o.legend : "",
    images: Array.isArray(o.images) ? o.images.map(parseImage).filter((x): x is PlaceImage => x !== null) : [],
    chips: strList(o.chips),
    type: isStr(o.type) ? o.type : "",
    era: isStr(o.era) ? o.era : "",
    phenomena: strList(o.phenomena),
    openToVisitors: isStr(o.openToVisitors) ? o.openToVisitors : "no",
    visiting: isStr(o.visiting) ? o.visiting : "",
    sources: Array.isArray(o.sources) ? o.sources.map(parseSource).filter((x): x is PlaceSource => x !== null) : [],
    namedFigure: isStr(o.namedFigure) ? o.namedFigure : undefined,
  };
}

/** Parses the raw JSON, drops malformed entries and duplicate slugs. */
export function parsePlaces(raw: unknown): Place[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Place[] = [];
  for (const item of raw) {
    const p = parsePlace(item);
    if (p && !seen.has(p.slug)) {
      seen.add(p.slug);
      out.push(p);
    }
  }
  return out;
}