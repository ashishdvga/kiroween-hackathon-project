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
  /** REQ-3.5, REQ-35.3: length of the plain fade used in place of animations in Reduced_Motion_Mode. */
  reducedMotionFadeMs: 400,
  /** REQ-4.4: length of the CTA entrance (fade plus small rise) in full motion. */
  ctaEntranceMs: 500,
  /** REQ-35.3: localStorage key for the explicit Calm mode toggle. */
  calmModeStorageKey: "calmMode",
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

/** REQ-1.5: opening asset budgets in bytes, enforced by scripts/check-asset-budget.ts. */
export const assetBudget = {
  totalBytes: 8 * 1024 * 1024,
  audioBytes: 3 * 1024 * 1024,
  globeTextureBytes: 1 * 1024 * 1024,
} as const;

/**
 * REQ-5, REQ-6.3: Audio_Engine settings. Layer ids match the keys of
 * openingAssets.audio. Gains are linear (0-1).
 */
export const audioConfig = {
  /** Crossfade length is clamped to this range (2-4 s, no clicks). */
  crossfadeMinMs: 2000,
  crossfadeMaxMs: 4000,
  /** Default crossfade length between ambient layers. */
  crossfadeMs: 3000,
  /** Short fade used when a layer stops, to avoid a click. */
  stopFadeMs: 60,
  /** Volume of the pre-click static hiss (HTMLAudioElement, 0-1). */
  staticHissVolume: 0.3,
  /** Default ambient gain used until setAmbientGain is called. */
  defaultAmbientGain: 0.3,
  layers: {
    staticHiss: { loop: true, gain: 0.3 },
    crtClick: { loop: false, gain: 0.3 },
    warmHum: { loop: true, gain: 0.3 },
  },
} as const;

export type AudioLayerId = keyof typeof audioConfig.layers;

/**
 * REQ-5.8: MIME probe used to pick the Opus/OGG file. Browsers that cannot
 * play it (Safari) get the AAC file instead.
 */
export const audioFormatProbe = 'audio/ogg; codecs="opus"';
