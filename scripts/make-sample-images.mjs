// Generates original flat-colour sample images (REQ-45, Requirement 202.5).
// Four 1600x1200 JPEGs per sample place under public/uploads/places/<slug>/1.jpg to 4.jpg.
// Each is a solid plate or a two-tone split made here with sharp. No third-party material.
import { mkdirSync } from "node:fs";
import sharp from "sharp";

const WIDTH = 1600;
const HEIGHT = 1200;

// Muted archive colours. Each slug gets its own set of four plates.
const samples = {
  "harbour-lighthouse": [
    { base: "#8fa6b3" },
    { base: "#5d7482", accent: "#d9d2c0" },
    { base: "#c9c1ac" },
    { base: "#3c4f5c", accent: "#8fa6b3" },
  ],
  "night-library": [
    { base: "#4a3f35" },
    { base: "#2f3a33", accent: "#b8a57a" },
    { base: "#6b5a47" },
    { base: "#1f2630", accent: "#6b5a47" },
  ],
  "old-assembly-hall": [
    { base: "#b7a98a" },
    { base: "#7d6e58", accent: "#d8cfb8" },
    { base: "#9a8f7a" },
    { base: "#52483b", accent: "#b7a98a" },
  ],
};

function plate({ base, accent }) {
  if (!accent) {
    return sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: base } });
  }
  // Two-tone: lower third in the accent colour.
  const band = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">` +
      `<rect y="${HEIGHT * 2 / 3}" width="${WIDTH}" height="${HEIGHT / 3}" fill="${accent}"/></svg>`,
  );
  return sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: base } }).composite([
    { input: band },
  ]);
}

for (const [slug, plates] of Object.entries(samples)) {
  const dir = `public/uploads/places/${slug}`;
  mkdirSync(dir, { recursive: true });
  for (const [i, spec] of plates.entries()) {
    const file = `${dir}/${i + 1}.jpg`;
    await plate(spec).jpeg({ quality: 80 }).toFile(file);
    console.log(`wrote ${file}`);
  }
}
