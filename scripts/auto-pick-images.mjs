// Auto-picks 4 images per place from feasibility.json, requiring the file title to contain
// at least one significant word from the place name (strong relevance signal), then falls
// back to the generic off-topic blocklist only if that leaves too few candidates.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const UA = "OmaGateArchive/0.1 (contact: ashish@kalvec.com)";
const OFFTOPIC = /\b(flower|flowers|plant|rose bush|orchid|cactus|lambs ears|food|dish|meal|cuisine|portrait|headshot|selfie|logo|flag of|map of|ordnance survey|coins?|stamps?|banknotes?|menu|parking lot|traffic|bus stop|street sign|graffiti|signature|parliament|assemblee|xylograph|painting of|study room|estampe|engraving|lithograph|archives|vue doptique|gravure|manuscript|document|plaque|memorial|gravestone|tombstone|statue of [a-z]|bust of)\b/i;
const STOPWORDS = new Set(["the","of","de","di","la","le","du","des","al","da","do","e","and","palace","castle","fort","house","hall","inn","mahal","tomb","mosque","great","homestead","gaol","prison","hill","forest","hotel","cemetery","church","penitentiary","furnaces","springs","station","wada","baoli","ki","san","santo","santa"]);
function sig(name) {
  return name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length >= 3 && !STOPWORDS.has(w));
}
async function fetchBytes(url) {
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(40000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) { if (i === 3) throw e; await new Promise(r => setTimeout(r, 1200 * (i + 1))); }
  }
}
const report = JSON.parse(readFileSync("content/_queue/feasibility.json", "utf8"));
const names = JSON.parse(readFileSync(process.argv[2], "utf8"));
const results = [];
for (const name of names) {
  const p = report.find(r => r.name.toLowerCase() === name.toLowerCase());
  if (!p) { results.push({ name, error: "not found in report" }); continue; }
  const slug = p.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const words = sig(p.name);
  const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const titleMatches = (file) => { const t = norm(file); return words.some(w => t.includes(w)); };
  let candidates = p.images.filter(img => titleMatches(img.file) && !OFFTOPIC.test(norm(img.file)));
  if (candidates.length < 4) candidates = p.images.filter(img => !OFFTOPIC.test(norm(img.file)));
  const pick = candidates.slice(0, 4);
  if (pick.length < 4) { results.push({ name, slug, error: `only ${pick.length} after filter` }); continue; }
  mkdirSync(`public/uploads/places/${slug}`, { recursive: true });
  const out = [];
  try {
    for (const [i, img] of pick.entries()) {
      const buf = await fetchBytes(img.thumbUrl);
      writeFileSync(`public/uploads/places/${slug}/${i + 1}.jpg`, buf);
      out.push({ src: `/uploads/places/${slug}/${i + 1}.jpg`, credit: img.credit, licence: img.licence, sourceUrl: img.sourceUrl, file: img.file });
    }
    results.push({ name, slug, images: out, relevanceMatchCount: candidates.length });
    console.log("OK", slug, "(" + candidates.length + " matches)");
  } catch (e) {
    results.push({ name, slug, error: e.message });
    console.log("ERR", slug, e.message);
  }
}
writeFileSync(process.argv[3], JSON.stringify(results, null, 2));