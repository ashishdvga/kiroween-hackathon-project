// Generates content/_queue/places-export.csv from every file in content/places/.
// One row per place. Image columns are repeated per index (image1_src, image1_credit, ...)
// up to the max image count found (schema requires exactly 4, so this will be 4).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const dir = "content/places";
const files = readdirSync(dir).filter(f => f.endsWith(".json"));
const places = files.map(f => JSON.parse(readFileSync(`${dir}/${f}`, "utf8")));
places.sort((a, b) => a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);

const maxImages = Math.max(...places.map(p => (p.images || []).length));

const baseCols = ["name","slug","country","region","city","lat","lng","status","legend","chips","type","era","phenomena","openToVisitors","visiting","namedFigure","tags","sources"];
const imageCols = [];
for (let i = 1; i <= maxImages; i++) {
  imageCols.push(`image${i}_src`, `image${i}_alt`, `image${i}_credit`, `image${i}_licence`, `image${i}_sourceUrl`);
}
const header = [...baseCols, ...imageCols];

function csvEscape(value) {
  if (value === null || value === undefined) return "";
  const s = String(value);
  if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

const rows = [header.join(",")];
for (const p of places) {
  const row = [
    p.name, p.slug, p.country, p.region || "", p.city, p.lat, p.lng, p.status,
    p.legend,
    (p.chips || []).join("; "),
    p.type, p.era,
    (p.phenomena || []).join("; "),
    p.openToVisitors, p.visiting,
    p.namedFigure || "",
    (p.tags || []).join("; "),
    (p.sources || []).map(s => `${s.title} (${s.url})`).join(" | ")
  ];
  const imgs = p.images || [];
  for (let i = 0; i < maxImages; i++) {
    const img = imgs[i];
    if (img) row.push(img.src, img.alt, img.credit, img.licence, img.sourceUrl);
    else row.push("", "", "", "", "");
  }
  rows.push(row.map(csvEscape).join(","));
}

writeFileSync("content/_queue/places-export.csv", rows.join("\n") + "\n");
console.log(`wrote content/_queue/places-export.csv: ${places.length} places, ${maxImages} image slots`);