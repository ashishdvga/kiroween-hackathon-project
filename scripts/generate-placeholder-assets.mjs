// Generates original placeholder opening assets (textures + audio).
// Usage: node scripts/generate-placeholder-assets.mjs <path-to-ffmpeg>
// Everything is synthesised from scratch, so there is nothing third-party to license.
import { writeFileSync, mkdirSync, rmSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ffmpeg = process.argv[2] ?? "ffmpeg";
mkdirSync("public/textures", { recursive: true });
mkdirSync("public/audio", { recursive: true });

// Deterministic PRNG so output is reproducible.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- PNG ----------
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(path, w, h, channels, pixel) {
  const colorType = channels === 4 ? 6 : 2;
  const raw = Buffer.alloc((w * channels + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * channels + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const px = pixel(x, y);
      for (let c = 0; c < channels; c++)
        raw[y * (w * channels + 1) + 1 + x * channels + c] = px[c];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  writeFileSync(
    path,
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", ihdr),
      chunk("IDAT", deflateSync(raw, { level: 9 })),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

// Grain: 128x128 tileable monochrome noise, semi-transparent.
{
  const r = rng(1);
  png("public/textures/grain.png", 128, 128, 4, () => {
    const v = Math.floor(r() * 256);
    return [v, v, v, 48];
  });
}
// Scanlines: 4px tall tile, one dark line per tile.
png("public/textures/scanlines.png", 4, 4, 4, (_x, y) =>
  y === 0 || y === 1 ? [0, 0, 0, 70] : [0, 0, 0, 0],
);

// Globe: 512x256 equirectangular, low-res beige "ocean" with value-noise land.
{
  const W = 512,
    H = 256,
    G = 16;
  const r = rng(7);
  const grid = Array.from({ length: G + 1 }, () =>
    Array.from({ length: G + 1 }, () => r()),
  );
  const smooth = (t) => t * t * (3 - 2 * t);
  const noise = (u, v) => {
    const gx = u * G,
      gy = v * G;
    const x0 = Math.floor(gx) % G,
      y0 = Math.min(Math.floor(gy), G - 1);
    const fx = smooth(gx - Math.floor(gx)),
      fy = smooth(gy - y0);
    const a = grid[y0][x0],
      b = grid[y0][(x0 + 1) % G],
      c = grid[y0 + 1][x0],
      d = grid[y0 + 1][(x0 + 1) % G];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const rr = rng(9);
  png("public/textures/globe.png", W, H, 3, (x, y) => {
    const n = 0.6 * noise(x / W, y / H) + 0.4 * noise(((x * 2) % W) / W, y / H);
    const grain = (rr() - 0.5) * 10;
    const land = n > 0.52;
    const base = land ? [150, 138, 112] : [226, 216, 190];
    return base.map((c) => Math.max(0, Math.min(255, Math.round(c + grain))));
  });
}

// ---------- Audio ----------
const SR = 48000;
const TARGET_RMS = Math.pow(10, -20 / 20); // all layers normalised to -20 dBFS RMS
const tmp = join(tmpdir(), "placeholder-audio");
mkdirSync(tmp, { recursive: true });

function normalise(samples) {
  let sum = 0;
  for (const s of samples) sum += s * s;
  const k = TARGET_RMS / Math.sqrt(sum / samples.length);
  const out = Float32Array.from(samples, (s) => s * k);
  const peak = out.reduce((m, s) => Math.max(m, Math.abs(s)), 0);
  if (peak > 0.9) for (let i = 0; i < out.length; i++) out[i] *= 0.9 / peak;
  return out;
}
function wav(path, samples) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(Math.round(s * 32767), i * 2));
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(SR, 24);
  h.writeUInt32LE(SR * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([h, data]));
}
function fadeEnds(s, n) {
  for (let i = 0; i < n; i++) {
    const g = i / n;
    s[i] *= g;
    s[s.length - 1 - i] *= g;
  }
  return s;
}

const sounds = {
  // Static hiss: low-passed white noise, 4 s, edges faded for a click-free loop.
  "static-hiss": (() => {
    const r = rng(21);
    const n = SR * 4;
    const s = new Float32Array(n);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      lp += 0.6 * ((r() * 2 - 1) - lp);
      s[i] = lp;
    }
    return fadeEnds(s, 2400);
  })(),
  // CRT click: short decaying noise burst plus low thump, 0.25 s.
  "crt-click": (() => {
    const r = rng(33);
    const n = Math.floor(SR * 0.25);
    const s = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      s[i] =
        (r() * 2 - 1) * Math.exp(-t * 90) +
        0.8 * Math.sin(2 * Math.PI * 70 * t) * Math.exp(-t * 25);
    }
    return s;
  })(),
  // Warm hum: 60 Hz mains plus harmonics. 6 s is a whole number of cycles, so it loops cleanly.
  "warm-hum": (() => {
    const n = SR * 6;
    const s = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      s[i] =
        Math.sin(2 * Math.PI * 60 * t) +
        0.5 * Math.sin(2 * Math.PI * 120 * t) +
        0.25 * Math.sin(2 * Math.PI * 180 * t) +
        0.1 * Math.sin(2 * Math.PI * 240 * t);
    }
    return s;
  })(),
};

for (const [name, raw] of Object.entries(sounds)) {
  const src = join(tmp, `${name}.wav`);
  wav(src, normalise(raw));
  execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-i", src, "-c:a", "libopus", "-b:a", "32k", `public/audio/${name}.ogg`]);
  execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-i", src, "-c:a", "aac", "-b:a", "48k", `public/audio/${name}.m4a`]);
}
rmSync(tmp, { recursive: true, force: true });
console.log("done");
