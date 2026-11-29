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

/**
 * REQ-1.1, REQ-1.2, REQ-5.8: opening asset paths read by buildManifest().
 * Components must not hardcode these. Audio entries list the Opus/OGG file
 * and the AAC fallback for Safari. Fonts are empty: the app uses the system
 * monospace stack (see public/CREDITS.md). Globe geometry is generated in code.
 */
export const openingAssets = {
  fonts: [] as readonly string[],
  textures: {
    overlays: ["/textures/grain.png", "/textures/scanlines.png"],
    globe: "/textures/globe.png",
  },
  geometry: [] as readonly string[],
  data: ["/places.json"],
  audio: {
    staticHiss: { ogg: "/audio/static-hiss.ogg", aac: "/audio/static-hiss.m4a" },
    crtClick: { ogg: "/audio/crt-click.ogg", aac: "/audio/crt-click.m4a" },
    warmHum: { ogg: "/audio/warm-hum.ogg", aac: "/audio/warm-hum.m4a" },
  },
} as const;

export type OpeningAssets = typeof openingAssets;

/**
 * REQ-5.8: MIME probe used to pick the Opus/OGG file. Browsers that cannot
 * play it (Safari) get the AAC file instead.
 */
export const audioFormatProbe = 'audio/ogg; codecs="opus"';
