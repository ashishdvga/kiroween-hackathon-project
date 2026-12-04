/**
 * Pure atmosphere logic (REQ-15 to REQ-22): which phase an elapsed time falls
 * in. No React, no timers.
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
 * The palette phase to show. REQ-16.3 (matching the animation flow map:
 * Dark "fades to near-black over 4 s"): warm-to-dark is a literal CSS
 * custom-property transition over `atmosphereConfig.darkTransitionMs`
 * (`.dash.phase-dark { --dt: 4s }` in app/dashboard.css), not a flicker.
 * The visual phase therefore always equals the real phase; this function
 * stays as the one place that mapping is made, so a future reduced-motion
 * or visual-only divergence has a single seam to extend.
 */
export function visualPhase(phase: AtmospherePhase): AtmospherePhase {
  return phase;
}