/**
 * Pure atmosphere logic (REQ-15 to REQ-22): which phase an elapsed time falls
 * in, and the beige-to-dark flicker. No React, no timers.
 */
import { atmosphereConfig } from "@/config/opening.config";

export type AtmospherePhase = "warm" | "dark" | "glitch" | "recovery" | "beige";

interface PhaseTimes {
  darkStartMs: number;
  glitchStartMs: number;
  recoveryStartMs: number;
  totalMs: number;
}

/** REQ-15: the phase is a pure function of elapsed active time. */
export function phaseForElapsed(
  elapsedMs: number,
  cfg: PhaseTimes = atmosphereConfig,
): AtmospherePhase {
  const t = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  if (t >= cfg.totalMs) return "beige";
  if (t >= cfg.recoveryStartMs) return "recovery";
  if (t >= cfg.glitchStartMs) return "glitch";
  if (t >= cfg.darkStartMs) return "dark";
  return "warm";
}

/**
 * The flicker: `segments` alternate dark, beige, dark, beige... starting dark.
 * After the last segment the screen stays dark. Returns true while dark.
 */
export function flickerIsDark(sinceDarkMs: number, segments: readonly number[]): boolean {
  let t = Math.max(0, sinceDarkMs);
  for (let i = 0; i < segments.length; i++) {
    if (t < segments[i]) return i % 2 === 0;
    t -= segments[i];
  }
  return true;
}

/** Times (ms from the start of the flicker) at which the screen turns dark. */
export function darkOnsets(segments: readonly number[]): number[] {
  const onsets = [0];
  let t = 0;
  for (let i = 0; i < segments.length; i++) {
    t += segments[i];
    if (i % 2 === 1) onsets.push(t);
  }
  return onsets;
}

/** Most flashes (dark onsets) inside any window of `windowMs` (WCAG 2.3.1: at most 3 per second). */
export function maxFlashesInWindow(segments: readonly number[], windowMs = 1000): number {
  const onsets = darkOnsets(segments);
  let max = 0;
  for (let i = 0; i < onsets.length; i++) {
    let n = 0;
    for (let j = i; j < onsets.length && onsets[j] - onsets[i] < windowMs; j++) n++;
    max = Math.max(max, n);
  }
  return max;
}

/** The palette phase to show: the flicker swaps warm and dark while the dark phase is young. */
export function visualPhase(
  phase: AtmospherePhase,
  elapsedMs: number,
  cfg: { darkStartMs: number; flickerMs: readonly number[] } = atmosphereConfig,
): AtmospherePhase {
  if (phase !== "dark") return phase;
  return flickerIsDark(elapsedMs - cfg.darkStartMs, cfg.flickerMs) ? "dark" : "warm";
}