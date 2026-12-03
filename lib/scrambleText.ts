/** REQ-18: characters randomly replaced during the glitch phase. Length and spaces are kept. */
const POOL = "#%&*+=?/\\<>[]{}ABCDEFGHJKLMNPQRSTUVWXYZ0123456789";

export function scrambleText(text: string, rand: () => number = Math.random): string {
  let out = "";
  for (const ch of text) {
    if (/[A-Za-z0-9]/.test(ch) && rand() < 0.55) {
      out += POOL[Math.floor(rand() * POOL.length)];
    } else {
      out += ch;
    }
  }
  return out;
}