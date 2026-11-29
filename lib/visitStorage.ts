/**
 * Per-Visit flags for the preloader, backed by sessionStorage with an
 * in-memory fallback. Every storage call is wrapped in try/catch, so a
 * missing or blocked sessionStorage (private mode, SSR) never throws and
 * re-renders within the same page load still see the flags.
 *
 * REQ-3.1, REQ-3.4, REQ-3.7.
 */

const TURN_ON_PLAYED_KEY = "preloader:turnOnPlayed";
const CTA_ACTIVATED_KEY = "preloader:ctaActivated";

const memory = new Map<string, true>();

function readFlag(key: string): boolean {
  if (memory.has(key)) return true;
  try {
    return window.sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string): void {
  memory.set(key, true);
  try {
    window.sessionStorage.setItem(key, "1");
  } catch {
    // Storage unavailable: the in-memory flag above is the fallback.
  }
}

/** REQ-3.4: true once the turn-on sequence has played in this Visit. */
export function hasPlayedTurnOn(): boolean {
  return readFlag(TURN_ON_PLAYED_KEY);
}

export function markTurnOnPlayed(): void {
  writeFlag(TURN_ON_PLAYED_KEY);
}

/** REQ-3.7: true once the CTA has been activated in this Visit. */
export function hasActivatedCta(): boolean {
  return readFlag(CTA_ACTIVATED_KEY);
}

export function markCtaActivated(): void {
  writeFlag(CTA_ACTIVATED_KEY);
}

export interface VisitFlags {
  turnOnPlayed: boolean;
  ctaActivated: boolean;
}

export type MountRoute = "turnOn" | "loading" | "dashboard";

/**
 * Pure mount routing. REQ-3.7: a reload after CTA activation goes straight
 * to the dashboard (the Opening_Timer is not restarted). REQ-3.4: if only the
 * turn-on has played, skip it and start at loading. REQ-3.1: otherwise play it.
 */
export function resolveMountRoute(flags: VisitFlags): MountRoute {
  if (flags.ctaActivated) return "dashboard";
  if (flags.turnOnPlayed) return "loading";
  return "turnOn";
}
