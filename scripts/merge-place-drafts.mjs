// Merges manifest.json (coords + verified images) with hand-written legend/chips/etc
// from content/_queue/drafts/<slug>.content.json, and writes content/places/<slug>.json.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
const manifest = JSON.parse(readFileSync("content/_queue/manifest.json", "utf8"));
const bySlug = Object.fromEntries(manifest.map(m => [m.slug, m]));
const draftDir = "content/_queue/drafts";
const files = readdirSync(draftDir).filter(f => f.endsWith(".content.json"));
for (const f of files) {
  const slug = f.replace(".content.json", "");
  const draft = JSON.parse(readFileSync(`${draftDir}/${f}`, "utf8"));
  const man = bySlug[slug];
  if (!man) { console.error("NO MANIFEST ENTRY FOR", slug); continue; }
  const place = {
    name: man.name, slug, country: draft.country || man.country, region: draft.region || "",
    city: man.city, lat: man.lat, lng: man.lng, status: "draft",
    legend: draft.legend,
    images: man.images.map((img, i) => ({
      src: `/uploads/places/${slug}/${i + 1}.jpg`,
      alt: draft.alts[i],
      credit: img.credit, licence: img.licence, sourceUrl: img.sourceUrl
    })),
    chips: draft.chips, type: draft.type, era: draft.era, phenomena: draft.phenomena,
    openToVisitors: draft.openToVisitors, visiting: draft.visiting, sources: draft.sources
  };
  if (draft.namedFigure) place.namedFigure = draft.namedFigure;
  if (draft.tags) place.tags = draft.tags;
  writeFileSync(`content/places/${slug}.json`, JSON.stringify(place, null, 2) + "\n");
  console.log("wrote", slug);
}