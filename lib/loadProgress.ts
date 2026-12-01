/**
 * Loading_Screen counter. It climbs from 0 to `holdPercent` over
 * `minDurationMs`, so the screen stays at least that long. The climb follows
 * `knots` (a random, uneven pace, see createLoadKnots), or a straight line if
 * none are given. After that it waits at `holdPercent` until the dashboard is
 * ready, then goes to 100 over `finishDurationMs`.
 *
 * `readyAtMs` is the elapsed time at which the dashboard became ready, or null
 * while it is not ready yet. The result is never decreasing in `elapsedMs`.
 */
export interface LoadKnot {
  /** Elapsed ms. */
  t: number;
  /** Percent reached at `t`. */
  p: number;
}

export interface LoadProgressConfig {
  minDurationMs: number;
  holdPercent: number;
  finishDurationMs: number;
  /** Sorted, starting at (0, 0) and ending at (minDurationMs, holdPercent). */
  knots?: readonly LoadKnot[];
}

export interface LoadPacingConfig {
  minSegments: number;
  maxSegments: number;
  minWeight: number;
  maxWeight: number;
}

/**
 * Builds a random monotonic schedule from (0, 0) to (minDurationMs,
 * holdPercent). `rand` returns a number in [0, 1).
 */
export function createLoadKnots(
  rand: () => number,
  minDurationMs: number,
  holdPercent: number,
  pacing: LoadPacingConfig,
): LoadKnot[] {
  const lo = Math.max(1, Math.floor(pacing.minSegments));
  const hi = Math.max(lo, Math.floor(pacing.maxSegments));
  const n = lo + Math.floor(rand() * (hi - lo + 1));
  const span = Math.max(0, pacing.maxWeight - pacing.minWeight);
  const weight = () => Math.max(1e-6, pacing.minWeight + rand() * span);
  const times = Array.from({ length: n }, weight);
  const steps = Array.from({ length: n }, weight);
  const tSum = times.reduce((a, b) => a + b, 0);
  const pSum = steps.reduce((a, b) => a + b, 0);
  const knots: LoadKnot[] = [{ t: 0, p: 0 }];
  let t = 0;
  let p = 0;
  for (let i = 0; i < n; i++) {
    t += (times[i] / tSum) * minDurationMs;
    p += (steps[i] / pSum) * holdPercent;
    knots.push({ t, p });
  }
  // Remove float drift at the end.
  knots[n] = { t: minDurationMs, p: holdPercent };
  return knots;
}

function climbAt(elapsed: number, cfg: LoadProgressConfig): number {
  const { minDurationMs, holdPercent, knots } = cfg;
  if (minDurationMs <= 0) return holdPercent;
  if (elapsed >= minDurationMs) return holdPercent;
  if (!knots || knots.length < 2) return (elapsed / minDurationMs) * holdPercent;
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1];
    const b = knots[i];
    if (elapsed <= b.t) {
      const span = b.t - a.t;
      if (span <= 0) return b.p;
      return a.p + ((elapsed - a.t) / span) * (b.p - a.p);
    }
  }
  return holdPercent;
}

export function loadProgressAt(
  elapsedMs: number,
  readyAtMs: number | null,
  cfg: LoadProgressConfig,
): number {
  const elapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  const { minDurationMs, holdPercent, finishDurationMs } = cfg;
  const climb = climbAt(elapsed, cfg);
  if (elapsed < minDurationMs || readyAtMs === null) return climb;
  const finishStart = Math.max(minDurationMs, readyAtMs);
  if (elapsed < finishStart) return holdPercent;
  if (finishDurationMs <= 0) return 100;
  const t = Math.min(1, (elapsed - finishStart) / finishDurationMs);
  return holdPercent + (100 - holdPercent) * t;
}