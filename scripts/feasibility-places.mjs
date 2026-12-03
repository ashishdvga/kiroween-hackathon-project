#!/usr/bin/env node
// Place feasibility check. Reads content/_queue/places.md and, for each place,
// asks Wikidata for the coordinates of the site itself and Wikimedia Commons
// for freely licensed photos. Nothing is written to content/places. It only
// reports which places can pass before an agent spends a run on them.
//
// Output: content/_queue/feasibility.json (a dossier the image downloader and
// the research agent can read) and content/_queue/feasibility.md (a table).
// A queue line may end with " | Q123" to force a Wikidata entity when the name is ambiguous.
// Usage: node scripts/feasibility-places.mjs [--limit=N] [--only="Name"] [--queue=file] [--dry]
import { readFileSync, writeFileSync } from "node:fs";

const UA = "OmaGateArchive/0.1 (contact: ashish@kalvec.com)";
const args = process.argv.slice(2);
const limit = Number((args.find((a) => a.startsWith("--limit=")) || "").split("=")[1]) || Infinity;
const only = (args.find((a) => a.startsWith("--only=")) || "").split("=")[1];
const queueFile = (args.find((a) => a.startsWith("--queue=")) || "").split("=")[1] || "content/_queue/places.md";
const dry = args.includes("--dry");
const MIN_IMAGES = 4;
const KEEP_IMAGES = 24;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(25000) });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (i === tries - 1) throw e;
      await sleep(800 * (i + 1));
    }
  }
}

// ---------- queue ----------
function parseQueue() {
  const lines = readFileSync(queueFile, "utf8").split(/\r?\n/);
  const out = [];
  for (const line of lines) {
    const m0 = line.match(/^- \[ \]\s+(.+)$/);
    if (!m0) continue;
    const forced = m0[1].match(/\s*\|\s*(Q\d+)\s*$/);
    const m = [null, m0[1].replace(/\s*\|\s*Q\d+\s*$/, "")];
    const parts = m[1].split(",").map((s) => s.trim());
    if (parts.length < 2) continue;
    const country = parts[parts.length - 1];
    const city = parts.length >= 3 ? parts[parts.length - 2] : "";
    const name = parts.slice(0, parts.length >= 3 ? -2 : -1).join(", ");
    out.push({ line: m[1], name, city, country, forcedId: forced ? forced[1] : null });
  }
  return out;
}

// ---------- Wikidata ----------
const WD = "https://www.wikidata.org/w/api.php";
const q = (o) => new URLSearchParams({ format: "json", origin: "*", ...o }).toString();

async function wdSearch(term) {
  const j = await getJson(`${WD}?${q({ action: "wbsearchentities", search: term, language: "en", uselang: "en", limit: "8" })}`);
  return (j.search || []).map((s) => s.id);
}
async function wdEntities(ids, props = "claims|sitelinks|labels|descriptions") {
  if (!ids.length) return {};
  const j = await getJson(`${WD}?${q({ action: "wbgetentities", ids: ids.join("|"), props, languages: "en", sitefilter: "enwiki|commonswiki" })}`);
  return j.entities || {};
}
const claim = (e, p) => e.claims?.[p]?.[0]?.mainsnak?.datavalue?.value;

const COUNTRY_ALIASES = {
  scotland: "united kingdom", england: "united kingdom", wales: "united kingdom", "northern ireland": "united kingdom",
  "hong kong": "china", "puerto rico": "united states", taiwan: "taiwan", "isle of man": "isle of man", "united states": "united states of america",
  "south korea": "south korea", "czech republic": "czechia", "united arab emirates": "united arab emirates",
};
const norm = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
const sameCountry = (expected, actual) => {
  const a = norm(actual);
  const e = norm(expected);
  return !a || a === e || COUNTRY_ALIASES[e] === a || a === (COUNTRY_ALIASES[e] || e) || a.includes(e) || e.includes(a);
};

function scoreEntity(e, place) {
  const label = e.labels?.en?.value || "";
  const desc = (e.descriptions?.en?.value || "").toLowerCase();
  let s = 0;
  if (claim(e, "P625")) s += 4;
  if (e.sitelinks?.enwiki) s += 2;
  if (claim(e, "P373") || e.sitelinks?.commonswiki) s += 1;
  if (norm(label) === norm(place.name)) s += 2;
  if (/disambiguation|family name|given name|surname|wikimedia/.test(desc)) s -= 8;
  if (desc.includes(norm(place.country)) || desc.includes(norm(place.city))) s += 1;
  return s;
}

async function findEntity(place) {
  if (place.forcedId) {
    const ents = await wdEntities([place.forcedId]);
    const e = ents[place.forcedId];
    return e && claim(e, "P625") ? e : null;
  }
  const base = place.name.replace(/\s*\(.*?\)\s*/g, " ").trim();
  const terms = [base, `${base} ${place.city}`.trim()];
  for (const term of terms) {
    const ids = await wdSearch(term);
    const ents = await wdEntities(ids);
    const ranked = Object.values(ents).map((e) => ({ e, s: scoreEntity(e, place) })).sort((a, b) => b.s - a.s);
    if (ranked[0] && claim(ranked[0].e, "P625")) return ranked[0].e;
  }
  return null;
}

// ---------- Commons ----------
const CM = "https://commons.wikimedia.org/w/api.php";
const LICENCE_OK = /^(cc0( 1\.0)?|public domain|pd([- ].*)?|cc by( \d\.\d)?( [a-z]{2,3})?|cc by-sa( \d\.\d)?( [a-z]{2,3})?)$/i;
const NOT_PHOTO = /\b(logo|map|coat of arms|flag|plan|diagram|locator|svg|plaque|signage|stamp|postcard|engraving|lithograph|drawing|painting|poster|brochure|icon)\b/i;

const strip = (h) => (h || "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/\s+/g, " ").trim();

async function infoFor(titles) {
  const out = [];
  for (let i = 0; i < titles.length; i += 20) {
    const chunk = titles.slice(i, i + 20);
    const j = await getJson(`${CM}?${q({
      action: "query", prop: "imageinfo", titles: chunk.join("|"),
      iiprop: "url|extmetadata|size|mime", iiurlwidth: "1200",
      iiextmetadatafilter: "LicenseShortName|Artist|Credit|Restrictions",
    })}`);
    for (const p of Object.values(j.query?.pages || {})) {
      const ii = p.imageinfo?.[0];
      if (!ii) continue;
      out.push({ title: p.title, ii });
    }
    await sleep(120);
  }
  return out;
}

function acceptable({ title, ii }) {
  if (!/^image\/(jpeg|png)$/.test(ii.mime)) return null;
  if (NOT_PHOTO.test(title)) return null;
  if (ii.width < 1000 || ii.height < 600) return null;
  const ratio = ii.width / ii.height;
  if (ratio < 0.6 || ratio > 2.3) return null;
  const md = ii.extmetadata || {};
  const licence = md.LicenseShortName?.value;
  if (!licence || !LICENCE_OK.test(licence.trim()) || /\b(NC|ND)\b/i.test(licence)) return null;
  if (md.Restrictions?.value) return null;
  const credit = strip(md.Artist?.value) || strip(md.Credit?.value);
  if (!credit) return null;
  return {
    file: title,
    credit: credit.slice(0, 120),
    licence: licence.trim(),
    sourceUrl: ii.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`,
    thumbUrl: ii.thumburl || ii.url,
    width: ii.width,
    height: ii.height,
  };
}

async function categoryFiles(category) {
  const titles = [];
  let cont = {};
  for (let page = 0; page < 2; page++) {
    const j = await getJson(`${CM}?${q({ action: "query", list: "categorymembers", cmtitle: `Category:${category}`, cmtype: "file", cmlimit: "100", ...cont })}`);
    titles.push(...(j.query?.categorymembers || []).map((m) => m.title));
    if (!j.continue) break;
    cont = { cmcontinue: j.continue.cmcontinue };
  }
  return titles;
}

async function searchFiles(term) {
  const j = await getJson(`${CM}?${q({ action: "query", list: "search", srsearch: `${term} filetype:bitmap`, srnamespace: "6", srlimit: "30" })}`);
  return (j.query?.search || []).map((s) => s.title);
}

async function gatherImages(place, entity) {
  const cat = claim(entity, "P373") || (entity.sitelinks?.commonswiki?.title || "").replace(/^Category:/, "");
  let titles = [];
  if (cat) {
    try { titles = await categoryFiles(cat); } catch { /* try the search fallback */ }
  }
  const p18 = claim(entity, "P18");
  if (p18) titles.unshift(`File:${p18}`);
  let found = (await infoFor([...new Set(titles)])).map(acceptable).filter(Boolean);
  if (found.length < MIN_IMAGES) {
    const extra = await searchFiles(`${place.name} ${place.city}`.trim());
    const more = (await infoFor(extra.filter((t) => !titles.includes(t)))).map(acceptable).filter(Boolean);
    found = found.concat(more);
  }
  const seen = new Set();
  const unique = found.filter((f) => (seen.has(f.file) ? false : (seen.add(f.file), true)));
  unique.sort((a, b) => b.width * b.height - a.width * a.height);
  // Round-robin by photographer, so the candidates show different views and different authors.
  const byAuthor = new Map();
  for (const f of unique) {
    if (!byAuthor.has(f.credit)) byAuthor.set(f.credit, []);
    byAuthor.get(f.credit).push(f);
  }
  const queues = [...byAuthor.values()];
  const mixed = [];
  while (mixed.length < unique.length) {
    for (const qu of queues) if (qu.length) mixed.push(qu.shift());
  }
  return { category: cat || null, images: mixed.slice(0, KEEP_IMAGES), total: unique.length };
}

// ---------- main ----------
const queue = parseQueue().filter((p) => !only || p.name.toLowerCase().includes(only.toLowerCase())).slice(0, limit);
console.log(`Checking ${queue.length} place(s)...`);
if (dry) console.log("(dry run: nothing is written)");
const results = [];
const countryIds = new Set();

for (const [i, place] of queue.entries()) {
  const row = { ...place, status: "FAIL", notes: [] };
  try {
    const e = await findEntity(place);
    if (!e) {
      row.notes.push("no Wikidata entry with coordinates");
    } else {
      const c = claim(e, "P625");
      row.wikidata = e.id;
      row.label = e.labels?.en?.value || null;
      row.description = e.descriptions?.en?.value || null;
      row.lat = Math.round(c.latitude * 1e4) / 1e4;
      row.lng = Math.round(c.longitude * 1e4) / 1e4;
      row.wikipedia = e.sitelinks?.enwiki ? `https://en.wikipedia.org/wiki/${encodeURIComponent(e.sitelinks.enwiki.title.replace(/ /g, "_"))}` : null;
      const p17 = claim(e, "P17")?.id;
      if (p17) { row._country = p17; countryIds.add(p17); }
      const g = await gatherImages(place, e);
      row.commonsCategory = g.category;
      row.imageCount = g.total;
      row.images = g.images;
      if (!row.wikipedia) row.notes.push("no English Wikipedia page (second source needed)");
      if (g.total < MIN_IMAGES) row.notes.push(`only ${g.total} usable free image(s)`);
      row.status = g.total >= MIN_IMAGES ? "PASS" : "FAIL";
    }
  } catch (err) {
    row.notes.push(`lookup error: ${err.message}`);
  }
  results.push(row);
  console.log(`[${i + 1}/${queue.length}] ${row.status.padEnd(4)} ${place.name} (${row.imageCount ?? 0} images)`);
  await sleep(150);
}

// Country sanity check from the Wikidata country label.
if (countryIds.size) {
  const ids = [...countryIds];
  const labels = {};
  for (let i = 0; i < ids.length; i += 40) {
    const ents = await wdEntities(ids.slice(i, i + 40), "labels");
    for (const [id, e] of Object.entries(ents)) labels[id] = e.labels?.en?.value;
  }
  for (const r of results) {
    if (!r._country) continue;
    r.wikidataCountry = labels[r._country] || null;
    delete r._country;
    if (r.wikidataCountry && !sameCountry(r.country, r.wikidataCountry)) {
      r.notes.push(`country mismatch: queue says ${r.country}, Wikidata says ${r.wikidataCountry}`);
      if (r.status === "PASS") r.status = "WARN";
    }
  }
}

if (!dry) writeFileSync("content/_queue/feasibility.json", JSON.stringify(results, null, 2) + "\n");
const count = (s) => results.filter((r) => r.status === s).length;
const md = [
  "# Feasibility report",
  "",
  `Generated by scripts/feasibility-places.mjs. PASS ${count("PASS")}, WARN ${count("WARN")}, FAIL ${count("FAIL")} of ${results.length}.`,
  "PASS: coordinates found and 4 or more freely licensed photos. WARN: passes but check the notes. FAIL: swap the place or find images by hand.",
  "",
  "| Status | Place | Coordinates | Free images | Notes |",
  "| --- | --- | --- | --- | --- |",
  ...results.map((r) => `| ${r.status} | ${r.line} | ${r.lat != null ? `${r.lat}, ${r.lng}` : "-"} | ${r.imageCount ?? 0} | ${r.notes.join("; ")} |`),
  "",
].join("\n");
if (!dry) writeFileSync("content/_queue/feasibility.md", md);
console.log(`\nPASS ${count("PASS")}  WARN ${count("WARN")}  FAIL ${count("FAIL")}  (of ${results.length})`);