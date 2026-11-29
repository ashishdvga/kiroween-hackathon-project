/**
 * Pure selection of the rotating loading message. The interval comes from
 * the caller (preloaderConfig.messageRotationIntervalMs); nothing is hardcoded.
 *
 * REQ-L.1, REQ-L.3.
 */

/**
 * Returns floor(elapsedMs / intervalMs) % messageCount.
 * Returns 0 for a non-positive or non-finite interval, a message count below 1,
 * or a negative or NaN elapsed time, so the result is always in
 * [0, messageCount - 1] (or 0 when there are no messages).
 */
export function currentMessageIndex(
  elapsedMs: number,
  intervalMs: number,
  messageCount: number,
): number {
  if (!Number.isFinite(messageCount) || messageCount < 1) return 0;
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) return 0;
  if (Number.isNaN(elapsedMs) || elapsedMs <= 0) return 0;

  const count = Math.floor(messageCount);
  const steps = Math.floor(elapsedMs / intervalMs);
  if (!Number.isFinite(steps)) return 0;
  return steps % count;
}
