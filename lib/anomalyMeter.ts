/**
 * Pure helpers for the landing page anomaly meter. The dial is a half circle:
 * 0% points left, 50% straight up, 100% points right (180 degrees of sweep).
 */
export const DIAL_SWEEP_DEG = 180;

export function clampPercent(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** Clockwise rotation from the 0% position (needle pointing left), in degrees. */
export function percentToNeedleDeg(percent: number): number {
  return (clampPercent(percent, 0, 100) / 100) * DIAL_SWEEP_DEG;
}

/** Reading text, one decimal place, e.g. "1.4%". */
export function formatReading(percent: number): string {
  return `${percent.toFixed(1)}%`;
}

/** Picks the next target inside [min, max]. `rand` returns a number in [0, 1). */
export function nextTarget(rand: () => number, min: number, max: number): number {
  return min + rand() * (max - min);
}

/** Exponential follow: moves `current` toward `target` over `dtMs`. */
export function follow(current: number, target: number, dtMs: number, timeMs: number): number {
  if (timeMs <= 0) return target;
  const k = 1 - Math.exp(-dtMs / timeMs);
  return current + (target - current) * k;
}