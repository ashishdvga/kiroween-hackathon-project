/**
 * Loading_Screen counter. It climbs linearly from 0 to `holdPercent` over
 * `minDurationMs`, so the screen stays at least that long. After that it waits
 * at `holdPercent` until the dashboard is ready, then goes to 100 over
 * `finishDurationMs`.
 *
 * `readyAtMs` is the elapsed time at which the dashboard became ready, or null
 * while it is not ready yet. The result is never decreasing in `elapsedMs`.
 */
export interface LoadProgressConfig {
  minDurationMs: number;
  holdPercent: number;
  finishDurationMs: number;
}

export function loadProgressAt(
  elapsedMs: number,
  readyAtMs: number | null,
  cfg: LoadProgressConfig,
): number {
  const elapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  const { minDurationMs, holdPercent, finishDurationMs } = cfg;
  const climb =
    minDurationMs > 0 ? Math.min(1, elapsed / minDurationMs) * holdPercent : holdPercent;
  if (elapsed < minDurationMs || readyAtMs === null) return climb;
  const finishStart = Math.max(minDurationMs, readyAtMs);
  if (elapsed < finishStart) return holdPercent;
  if (finishDurationMs <= 0) return 100;
  const t = Math.min(1, (elapsed - finishStart) / finishDurationMs);
  return holdPercent + (100 - holdPercent) * t;
}