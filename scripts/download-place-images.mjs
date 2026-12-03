#!/usr/bin/env node
// Downloads image candidates for places from content/_queue/feasibility.json.
//   Candidates (to look at):  node scripts/download-place-images.mjs candidates --names="Glamis Castle,Tower of London" [--count=8] [--dir=.tmp/candidates]
//   Final images:             node scripts/download-place-images.mjs final --name="Glamis Castle" --slug=glamis-castle --pick=3,1,5,2
// "final" writes public/uploads/places/<slug>/1.jpg..N.jpg (1200 px wide, the cover first)
// and prints the image objects (src, credit, licence, sourceUrl) to paste into the place file.
// Credit, licence and source come from the Commons API data in the report, never typed by hand.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const UA = "OmaGateArchive/0.1 (contact: ashish@kalvec.com)";
const [mode, ...rest] = process.argv.slice(2);
const opt = (k, d) => (rest.find((a) => a.startsWith(`--${k}=`)) || "").split("=").slice(1).join("=") || d;
const report = JSON.parse(readFileSync("content/_queue/feasibility.json", "utf8"));
const find = (name) => report.find((r) => r.name.toLowerCase() === name.toLowerCase()) || report.find((r) => r.name.toLowerCase().includes(name.toLowerCase()));

async function fetchBytes(url) {
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(40000) });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (i === 3) throw e;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
}

if (mode === "candidates") {
  const count = Number(opt("count", "8"));
  const dir = opt("dir", ".tmp/candidates");
  for (const n of opt("names", "").split(",").map((s) => s.trim()).filter(Boolean)) {
    const p = find(n);
    if (!p) { console.error(`not in report: ${n}`); continue; }
    const slug = p.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    mkdirSync(`${dir}/${slug}`, { recursive: true });
    const list = p.images.slice(0, count);
    for (const [i, img] of list.entries()) {
      writeFileSync(`${dir}/${slug}/${i + 1}.jpg`, await fetchBytes(img.thumbUrl));
      console.log(`${slug} #${i + 1}  ${img.file}  [${img.licence}] ${img.credit}`);
    }
  }
} else if (mode === "final") {
  const p = find(opt("name", ""));
  const slug = opt("slug", "");
  const pick = opt("pick", "").split(",").map(Number).filter((x) => x >= 1);
  if (!p || !slug || pick.length === 0) { console.error("need --name, --slug and --pick"); process.exit(1); }
  mkdirSync(`public/uploads/places/${slug}`, { recursive: true });
  const out = [];
  for (const [i, k] of pick.entries()) {
    const img = p.images[k - 1];
    writeFileSync(`public/uploads/places/${slug}/${i + 1}.jpg`, await fetchBytes(img.thumbUrl));
    out.push({ src: `/uploads/places/${slug}/${i + 1}.jpg`, alt: "TODO", credit: img.credit, licence: img.licence, sourceUrl: img.sourceUrl });
  }
  console.log(JSON.stringify(out, null, 2));
} else {
  console.error("usage: candidates | final");
  process.exit(1);
}