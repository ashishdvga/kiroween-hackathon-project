/**
 * Flash-safety model for the preloader turn-on (REQ-3.6, REQ-34.1, REQ-34.2).
 *
 * Pure module: builds the list of discrete luminance flashes from the
 * turn-on stage durations in preloaderConfig and checks the WCAG 2.3.1 budget.
 * No timings are hardcoded here.
 */

import { preloaderConfig } from "../config/opening.config";

export interface FlashColour {
  r: number;
  g: number;
  b: number;
}

/** One discrete luminance change (a flash) at a point on the timeline. */
export interface FlashEvent {
  /** Onset time in ms from the start of the turn-on. */
  atMs: number;
  /** Stage whose onset causes the flash. */
  stage: TurnOnStage;
  /** Colour of the flash. Always neutral white; never saturated red. */
  colour: FlashColour;
}

export type TurnOnStage = keyof typeof preloaderConfig.turnOnStagesMs;

export interface FlashTimelineInput {
  turnOnStagesMs: Readonly<Record<TurnOnStage, number>>;
}

/** Stage order, matching REQ-3.1. */
const STAGE_ORDER: readonly TurnOnStage[] = [
  "black",
  "line",
  "expand",
  "static",
  "stabilise",
];

/**
 * Stages whose onset produces a luminance flash. The black stage is the
 * starting state, so it has no flash. The static stage is rendered as
 * continuous low-contrast grain and counts as a single flash at its onset.
 */
const FLASHING_STAGES: ReadonlySet<TurnOnStage> = new Set<TurnOnStage>([
  "line",
  "expand",
  "static",
  "stabilise",
]);

/** Neutral CRT phosphor white. */
const FLASH_WHITE: FlashColour = { r: 235, g: 235, b: 235 };

/**
 * Build the flash timeline from turn-on stage durations.
 * Defaults to preloaderConfig. Events are sorted by time.
 */
export function buildFlashTimeline(
  input: FlashTimelineInput = preloaderConfig,
): FlashEvent[] {
  const events: FlashEvent[] = [];
  let t = 0;
  for (const stage of STAGE_ORDER) {
    if (FLASHING_STAGES.has(stage)) {
      events.push({ atMs: t, stage, colour: FLASH_WHITE });
    }
    t += input.turnOnStagesMs[stage];
  }
  return events;
}

/**
 * Largest number of flashes inside any window of `windowMs` (half-open
 * [start, start + windowMs)). Windows are anchored on each flash, which is
 * where the maximum count always occurs.
 */
export function maxFlashesInAnyWindow(
  timeline: readonly Pick<FlashEvent, "atMs">[],
  windowMs: number,
): number {
  const times = timeline.map((e) => e.atMs).sort((a, b) => a - b);
  let max = 0;
  let end = 0;
  for (let start = 0; start < times.length; start++) {
    if (end < start) end = start;
    while (end < times.length && times[end] < times[start] + windowMs) end++;
    max = Math.max(max, end - start);
  }
  return max;
}

/** True when the colour is a saturated red (REQ-34.2). */
export function isSaturatedRed(c: FlashColour): boolean {
  const max = Math.max(c.r, c.g, c.b);
  const min = Math.min(c.r, c.g, c.b);
  const saturation = max === 0 ? 0 : (max - min) / max;
  return c.r === max && c.r > c.g && c.r > c.b && saturation > 0.5;
}

/**
 * Throws if the timeline exceeds the flash budget or contains a saturated
 * red flash. Runs at module load, so it fails in dev and at build time.
 */
export function assertFlashSafety(
  timeline: readonly FlashEvent[] = buildFlashTimeline(),
  maxPerSecond: number = preloaderConfig.maxFlashesPerSecond,
): void {
  const worst = maxFlashesInAnyWindow(timeline, 1000);
  if (worst > maxPerSecond) {
    throw new Error(
      `Flash safety: ${worst} flashes in a 1 s window exceeds the limit of ${maxPerSecond} (REQ-34.1).`,
    );
  }
  const red = timeline.find((e) => isSaturatedRed(e.colour));
  if (red) {
    throw new Error(
      `Flash safety: saturated red flash at ${red.atMs} ms (stage "${red.stage}") (REQ-34.2).`,
    );
  }
}

assertFlashSafety();
