/**
 * Opening experience configuration.
 * All timings, thresholds, messages and labels for the preloader live here.
 * Do not hardcode these values in components or lib code.
 */

export const preloaderConfig = {
  /** REQ-3.2: the turn-on lasts at least this long. */
  minTurnOnDurationMs: 2500,
  /** REQ-6.1: the CTA appears after this long even if loading is unfinished. */
  timeoutMs: 15000,
  /** REQ-L.3: how often the rotating loading message changes. */
  messageRotationIntervalMs: 4000,
  /** REQ-L.1 */
  rotatingMessages: [
    "Wear earphones for the best experience.",
    "Turn your volume up.",
  ],
  /** REQ-L.2 */
  fixedWarningMessage:
    "Contains flickering lights, flashing images and sudden sounds.",
  /** REQ-34.1 / REQ-3.6 */
  maxFlashesPerSecond: 3,
  /** REQ-5.7: one-shot sounds peak at most this many dB above the ambient layer. */
  oneShotMaxDbAboveAmbient: 6,
  /**
   * REQ-3.1: turn-on stage durations. They sum to 2900 ms, which is at least
   * minTurnOnDurationMs.
   */
  turnOnStagesMs: {
    black: 400,
    line: 500,
    expand: 600,
    static: 900,
    stabilise: 500,
  },
} as const;

export type PreloaderConfig = typeof preloaderConfig;
