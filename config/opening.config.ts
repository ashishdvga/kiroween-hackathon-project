/**
 * Opening experience configuration.
 * All timings, thresholds, messages and labels for the preloader live here.
 * Do not hardcode these values in components or lib code.
 */

export const preloaderConfig = {
  /** REQ-3.2: the turn-on lasts at least this long. */
  minTurnOnDurationMs: 2500,
  /**
   * Safety cap. The Loading_Screen normally ends when the dashboard is ready
   * (after loadingMinDurationMs). If it is still not ready after this long,
   * the CTA is shown anyway with the progress reached (REQ-6.1, REQ-6.2).
   */
  timeoutMs: 45000,
  /** The Loading_Screen stays at least this long (9 seconds). */
  loadingMinDurationMs: 9000,
  /** The counter climbs from 0 to this value over loadingMinDurationMs, then waits for the dashboard. */
  holdPercent: 95,
  /**
   * The climb is split into random segments so the pace varies (fast, then
   * slow, then fast) while the total stays loadingMinDurationMs. Each segment
   * gets a random share of the time and of the percent, drawn from
   * [minWeight, maxWeight].
   */
  loadPacing: { minSegments: 7, maxSegments: 11, minWeight: 0.25, maxWeight: 1.75 },
  /** Once the dashboard is ready, the counter goes from holdPercent to 100 in this time. */
  finishDurationMs: 500,
  /** REQ-L.3: the subtitle changes this often (Figma note: every 3 seconds). */
  messageRotationIntervalMs: 3000,
  /** REQ-L.1: subtitles, in order. The last one is the content warning. */
  rotatingMessages: [
    "Wear earphones for the best experience",
    "Turn your volume up",
    "Contains flickering lights, flashing images and sudden sounds, PROCEED WITH CAUTION",
  ],  /** REQ-3.5, REQ-35.3: length of the plain fade used in place of animations in Reduced_Motion_Mode. */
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
    /** Plays while the Loading_Screen runs. One MP3 plays in every browser, so both slots point to it. */
    preloaderMusic: { ogg: "/audio/preloader-music.mp3", aac: "/audio/preloader-music.mp3" },
    /** Plays during the landing-to-preloader white noise transition. */
    whiteNoise: { ogg: "/audio/white-noise.mp3", aac: "/audio/white-noise.mp3" },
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
    preloaderMusic: { loop: true, gain: 0.3 },
    whiteNoise: { loop: false, gain: 0.4 },
  },
} as const;

export type AudioLayerId = keyof typeof audioConfig.layers;

/**
 * REQ-5.8: MIME probe used to pick the Opus/OGG file. Browsers that cannot
 * play it (Safari) get the AAC file instead.
 */
export const audioFormatProbe = 'audio/ogg; codecs="opus"';

/**
 * Landing page anomaly meter (Figma "analog meter"). The needle and reading
 * wander inside a quiet range while the visitor looks at the room.
 */
export const landingMeterConfig = {
  /** The reading stays between these two percentages. */
  minPercent: 0,
  maxPercent: 3,
  /** A new target value is picked after a random time in this range. */
  retargetMinMs: 700,
  retargetMaxMs: 2000,
  /** Needle follows its target with this time constant (ms). */
  followTimeMs: 450,
  /** Small needle tremble, in percentage points. */
  jitterPercent: 0.06,
  /** Fixed reading when motion is reduced. */
  reducedMotionPercent: 1.2,
} as const;

/**
 * Landing-to-preloader transition: a full-screen white noise GIF and the
 * white noise sound play after the landing click, then the Loading_Screen
 * appears. durationMs is 1650 ms; the sound is about 2.3 s, so it is cut off with a 60 ms fade. In reduced motion or
 * Calm mode the transition is skipped and the cut is instant.
 */
export const landingTransitionConfig = {
  imageSrc: "/images/white-noise.gif",
  durationMs: 1650,
} as const;
