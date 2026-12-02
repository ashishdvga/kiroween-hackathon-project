#!/usr/bin/env node
// Erebos Archive: validates every place file in content/places/ against the
// content rules in .kiro/steering/place-data.md (spec REQ-44 to REQ-48).
// Zero dependencies. Exit 0 = all good (summary on stdout).
// Exit 1 = problems (listed on stderr, which Kiro hands back to the agent).
// Usage: node scripts/validate-places.mjs [--published-only]

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, basename } from "node:path";

const ROOT = process.cwd();
const PLACES_DIR = join(ROOT, "content", "places");
const PUBLIC_DIR = join(ROOT, "public");
const publishedOnly = process.argv.includes("--published-only");

const CHIPS = ["Curse", "Apparition", "Possession", "Ritual", "Black Magic",
  "Unknown Entity", "Vanishing", "Abandoned", "Religion", "On Screen"];
const TYPES = ["castle", "fort", "palace", "manor", "house", "hotel", "inn or pub",
  "theatre", "hospital or asylum", "prison", "temple or church", "cemetery",
  "ship or lighthouse", "bridge or road", "forest or lake", "cave", "village",
  "school", "tunnel or mine", "other"];
const PHENOMENA = ["apparition", "footsteps", "voices", "screams", "cold spots",
  "objects moving", "lights", "music", "smells", "touch", "shadow figures", "animals"];
const OPEN = ["yes", "limited", "exterior-only", "no"];
const STATUS = ["draft", "published"];
const REQUIRED = ["name", "slug", "country", "region", "city", "lat", "lng", "status",
  "legend", "images", "chips", "type", "era", "phenomena", "openToVisitors",
  "visiting", "sources"];
const OPTIONAL = ["namedFigure", "tags"];
const IMAGE_KEYS = ["src", "alt", "credit", "licence", "sourceUrl"];
// CC0, public domain, CC BY, CC BY-SA (any version). NC / ND are rejected.
const LICENCE_OK = /^(cc0( 1\.0)?|public domain|pd(-\w+)?|cc by( \d\.\d)?|cc by-sa( \d\.\d)?)$/i;

const words = (s) => (typeof s === "string" ? s.trim().split(/\s+/).filter(Boolean).length : 0);
const decimals = (n) => (String(n).split(".")[1] || "").length;
const isStr = (v) => typeof v === "string" && v.trim().length > 0;
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return null; } };

// ---------- Guardrails (hard blocks; see content/_guard/) ----------
// Fails closed: if the guard files are missing or broken, nothing passes.
const GUARD_DIR = join(ROOT, "content", "_guard");
let BLOCKLIST, APPROVED;
try {
  BLOCKLIST = JSON.parse(readFileSync(join(GUARD_DIR, "blocklist.json"), "utf8")).places;
  APPROVED = JSON.parse(readFileSync(join(GUARD_DIR, "approved.json"), "utf8"));
  if (!Array.isArray(BLOCKLIST) || BLOCKLIST.length === 0) throw new Error("blocklist is empty");
  if (!Array.isArray(APPROVED.recentDeathOk)) throw new Error("approved.json needs recentDeathOk: []");
} catch (e) {
  console.error(`Guardrail files missing or broken (content/_guard/): ${e.message}. Nothing can pass until they are restored.`);
  process.exit(1);
}

// Words that are never allowed anywhere in a place's text. Not overridable.
const BANNED = [
  /\bsuicid(e|es|al)\b/, /\btook (his|her|their) own li(fe|ves)\b/, /\bend(ed)? (his|her|their) (own )?li(fe|ves)\b/,
  /\b(killed|hanged|hung|drowned|shot|poisoned) (himself|herself|themselves)\b/,
  /\b(threw|flung|hurled) (himself|herself|themselves)\b/, /\bjump(ed|s)? to (his|her|their) deaths?\b/,
  /\bleapt to (his|her|their) deaths?\b/, /\bself[- ]harm\b/,
  /\bgenocide\b/, /\bholocaust\b/, /\bconcentration camps?\b/, /\bdeath camps?\b/, /\bextermination\b/,
  /\bethnic cleansing\b/, /\bmassacres?d?\b/, /\blynch(ed|ing|ings)?\b/, /\bmass graves?\b/, /\bkilling fields\b/,
  /\bpogroms?\b/, /\batrocit(y|ies)\b/,
];
const DEATH_WORDS = /\b(died|dies|death|deaths|dead|killed|murder(ed|s)?|bod(y|ies)|drown(ed|ing)|crash(ed)?|fatal)\b/;
const norm = (s) => ` ${String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
const km = (a, b, c, d) => {
  const r = (x) => (x * Math.PI) / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
function guardCheck(p, add) {
  const texts = [p.name, p.slug, p.legend, p.visiting, p.namedFigure, ...(Array.isArray(p.tags) ? p.tags : []),
    ...(Array.isArray(p.images) ? p.images.map((i) => i && i.alt) : []),
    ...(Array.isArray(p.sources) ? p.sources.flatMap((s) => (s ? [s.title, s.url] : [])) : [])]
    .filter((t) => typeof t === "string");
  const hay = norm(texts.join(" | "));
  for (const b of BLOCKLIST) {
    for (const term of [b.name, ...(b.aliases || [])]) {
      if (term && hay.includes(norm(term))) { add(`BLOCKED: mentions "${term}" (${b.reason}). This place cannot be listed.`); break; }
    }
    if (typeof b.lat === "number" && typeof p.lat === "number" && typeof p.lng === "number") {
      const d = km(p.lat, p.lng, b.lat, b.lng);
      if (d <= (b.radiusKm || 1)) add(`BLOCKED: within ${d.toFixed(1)} km of ${b.name} (${b.reason}). This place cannot be listed.`);
    }
  }
  const textOnly = texts.filter((t) => !/^https?:/.test(t)).join(" \n ").toLowerCase();
  for (const re of BANNED) {
    const m = textOnly.match(re);
    if (m) add(`BLOCKED: uses banned wording "${m[0]}". Places tied to suicide, genocide, massacres or atrocities are not allowed.`);
  }
  // A modern year in the same sentence as a death word suggests a real, recent death.
  if (typeof p.legend === "string" && !APPROVED.recentDeathOk.includes(p.slug)) {
    for (const sentence of p.legend.split(/(?<=[.;!?])\s+/)) {
      const years = (sentence.match(/\b(19[7-9]\d|20\d\d)s?\b/g) || []).map((y) => parseInt(y, 10));
      if (years.some((y) => y >= 1970) && DEATH_WORDS.test(sentence.toLowerCase())) {
        add(`HELD: legend links a death to ${years.join(", ")} ("${sentence.trim().slice(0, 80)}…"). Recent real deaths are not allowed. Rewrite without it, or a human can approve the slug in content/_guard/approved.json.`);
        break;
      }
    }
  }
}

if (!existsSync(PLACES_DIR)) {
  console.log("No content/places/ folder yet. Nothing to check.");
  process.exit(0);
}

const files = readdirSync(PLACES_DIR).filter((f) => f.endsWith(".json") && !f.startsWith("_"));
const problems = new Map(); // file -> [messages]
const slugs = new Map();    // slug -> file
let published = 0;

for (const file of files) {
  const errs = [];
  const add = (m) => errs.push(m);
  let p;
  try {
    p = JSON.parse(readFileSync(join(PLACES_DIR, file), "utf8"));
  } catch (e) {
    problems.set(file, [`not valid JSON: ${e.message}`]);
    continue;
  }
  if (publishedOnly && p.status !== "published") continue;

  for (const k of REQUIRED) if (p[k] === undefined || p[k] === null || p[k] === "") add(`missing required field "${k}"`);
  for (const k of Object.keys(p)) if (!REQUIRED.includes(k) && !OPTIONAL.includes(k)) add(`unknown field "${k}" (typo?)`);

  for (const k of ["name", "country", "region", "city", "era"]) if (p[k] !== undefined && !isStr(p[k])) add(`"${k}" must be a non-empty string`);

  // slug
  if (isStr(p.slug)) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug)) add(`slug "${p.slug}" is not kebab-case`);
    if (basename(file, ".json") !== p.slug) add(`slug "${p.slug}" does not match file name "${file}"`);
    if (slugs.has(p.slug)) add(`slug "${p.slug}" is also used by ${slugs.get(p.slug)}`);
    else slugs.set(p.slug, file);
  }

  // coordinates
  for (const [k, max] of [["lat", 90], ["lng", 180]]) {
    const v = p[k];
    if (v === undefined) continue;
    if (typeof v !== "number" || Number.isNaN(v)) add(`${k} must be a number`);
    else {
      if (v < -max || v > max) add(`${k} ${v} is out of range (-${max} to ${max})`);
      if (decimals(v) > 4) add(`${k} ${v} has more than 4 decimal places`);
    }
  }
  if (p.lat === 0 && p.lng === 0) add("coordinates are 0,0 (placeholder?)");

  if (p.status !== undefined && !STATUS.includes(p.status)) add(`status must be one of: ${STATUS.join(", ")}`);
  if (p.status === "published") published++;

  // legend
  if (p.legend !== undefined) {
    const n = words(p.legend);
    if (n < 60 || n > 100) add(`legend is ${n} words (must be 60 to 100)`);
    if (/!/.test(p.legend)) add("legend contains an exclamation mark (voice rule)");
  }

  // images
  if (p.images !== undefined) {
    if (!Array.isArray(p.images)) add("images must be a list");
    else {
      if (p.images.length !== 4) add(`has ${p.images.length} images (must be exactly 4)`);
      p.images.forEach((img, i) => {
        const at = `image ${i + 1}`;
        if (typeof img !== "object" || img === null) return add(`${at} is not an object`);
        for (const k of IMAGE_KEYS) if (!isStr(img[k])) add(`${at} is missing "${k}"`);
        for (const k of Object.keys(img)) if (!IMAGE_KEYS.includes(k)) add(`${at} has unknown field "${k}"`);
        if (isStr(img.licence) && !LICENCE_OK.test(img.licence.trim())) add(`${at} licence "${img.licence}" is not allowed (CC0, Public domain, CC BY, CC BY-SA only)`);
        if (isStr(img.src)) {
          if (/^https?:\/\//.test(img.src)) add(`${at} src must be a local file under /uploads/places/, not a URL`);
          else if (!existsSync(join(PUBLIC_DIR, img.src.replace(/^\//, "")))) add(`${at} file not found: public${img.src}`);
        }
        if (isStr(img.sourceUrl) && !host(img.sourceUrl)) add(`${at} sourceUrl is not a valid URL`);
      });
      const srcs = p.images.map((i) => i && i.src).filter(Boolean);
      if (new Set(srcs).size !== srcs.length) add("the same image is used twice");
    }
  }

  // chips
  if (p.chips !== undefined) {
    if (!Array.isArray(p.chips)) add("chips must be a list");
    else {
      if (p.chips.length < 1 || p.chips.length > 3) add(`has ${p.chips.length} chips (must be 1 to 3)`);
      for (const c of p.chips) if (!CHIPS.includes(c)) add(`chip "${c}" is not in the fixed list`);
      if (new Set(p.chips).size !== p.chips.length) add("duplicate chips");
    }
  }

  if (p.type !== undefined && !TYPES.includes(p.type)) add(`type "${p.type}" is not in the fixed list`);

  if (p.phenomena !== undefined) {
    if (!Array.isArray(p.phenomena) || p.phenomena.length === 0) add("phenomena must be a list with at least 1 item");
    else for (const f of p.phenomena) if (!PHENOMENA.includes(f)) add(`phenomenon "${f}" is not in the fixed list`);
  }

  if (p.openToVisitors !== undefined && !OPEN.includes(p.openToVisitors)) add(`openToVisitors must be one of: ${OPEN.join(", ")}`);
  if (p.visiting !== undefined) {
    const n = words(p.visiting);
    if (n === 0 || n > 25) add(`visiting line is ${n} words (must be 1 to 25)`);
  }

  // sources
  if (p.sources !== undefined) {
    if (!Array.isArray(p.sources)) add("sources must be a list");
    else {
      if (p.sources.length < 2) add(`has ${p.sources.length} source(s) (needs at least 2)`);
      const hosts = new Set();
      p.sources.forEach((s, i) => {
        if (!s || !isStr(s.title) || !isStr(s.url)) return add(`source ${i + 1} needs "title" and "url"`);
        const h = host(s.url);
        if (!h) add(`source ${i + 1} url is not valid`);
        else hosts.add(h);
      });
      if (p.sources.length >= 2 && hosts.size < 2) add("sources must come from at least 2 different websites");
    }
  }

  if (p.namedFigure !== undefined && !isStr(p.namedFigure)) add("namedFigure must be a non-empty string if present");
  if (p.tags !== undefined && (!Array.isArray(p.tags) || p.tags.some((t) => !isStr(t)))) add("tags must be a list of strings");

  guardCheck(p, add);

  if (errs.length) problems.set(file, errs);
}

if (problems.size) {
  const lines = [];
  for (const [file, errs] of problems) {
    lines.push(`content/places/${file}`);
    for (const e of errs) lines.push(`  - ${e}`);
  }
  console.error(`Place validation failed in ${problems.size} of ${files.length} file(s). Fix these before continuing:\n${lines.join("\n")}`);
  process.exit(1);
}

console.log(`Places OK: ${files.length} file(s), ${published} published, ${files.length - published} draft.`);
