/** Pure helpers for the live readouts (REQ-29, REQ-30). */

/** "11:47:03 PM · FRIDAY · 2026" in the visitor's own time zone (REQ-29). */
export function formatClock(date: Date, timeZone?: string): string {
  const opts = timeZone ? { timeZone } : {};
  const time = new Intl.DateTimeFormat("en-US", {
    ...opts,
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(date);
  const day = new Intl.DateTimeFormat("en-US", { ...opts, weekday: "long" }).format(date).toUpperCase();
  const year = new Intl.DateTimeFormat("en-US", { ...opts, year: "numeric" }).format(date);
  return `${time} · ${day} · ${year}`;
}

/** REQ-31: the number of people on the site never shows below 1 once it is known. */
export function nextPresenceDisplay(count: number | null): number | null {
  if (count === null || !Number.isFinite(count)) return null;
  return Math.max(1, Math.floor(count));
}

/** "56.6050° N, 3.0010° W" for the overlay. */
export function formatCoordinates(lat: number, lng: number): string {
  const ns = lat >= 0 ? "N" : "S";
  const ew = lng >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lng).toFixed(4)}° ${ew}`;
}

/** File number shown in the overlay header, "No. 0042". */
export function fileNumber(index: number): string {
  return `No. ${String(index + 1).padStart(4, "0")}`;
}