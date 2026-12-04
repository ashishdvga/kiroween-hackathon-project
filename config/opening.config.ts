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
  data: ["/places.json", "/data/land-110m.json"],
  audio: {
    staticHiss: { ogg: "/audio/static-hiss.ogg", aac: "/audio/static-hiss.m4a" },
    crtClick: { ogg: "/audio/crt-click.ogg", aac: "/audio/crt-click.m4a" },
    warmHum: { ogg: "/audio/warm-hum.ogg", aac: "/audio/warm-hum.m4a" },
    /** Plays while the Loading_Screen runs. One MP3 plays in every browser, so both slots point to it. */
    preloaderMusic: { ogg: "/audio/preloader-music.mp3", aac: "/audio/preloader-music.mp3" },
    /** Plays during the landing-to-preloader white noise transition. */
    whiteNoise: { ogg: "/audio/white-noise.mp3", aac: "/audio/white-noise.mp3" },
    /** REQ-16.3/17.1: plays through the dark and glitch phases ("low drone and distant thuds" per the animation flow map), crossfaded in at dark start and back out at recovery. One MP3 plays in every browser, so both slots point to it. */
    anomalyAudio: { ogg: "/audio/anomaly-audio.mp3", aac: "/audio/anomaly-audio.mp3" },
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
    /** Plays once through dark and glitch (REQ-16.3, REQ-17.1), crossfaded in from warmHum at dark start and back out at recovery. Does not loop: the dark+glitch window is exactly 15 s (darkStartMs to recoveryStartMs in atmosphereConfig), and the clip must not replay or run past it. */
    anomalyAudio: { loop: false, gain: 0.35 },
  },
} as const;

export type AudioLayerId = keyof typeof audioConfig.layers;

/**
 * Audio_Layer ids that belong to the dashboard, not the opening sequence.
 * They are excluded from the opening preload manifest (buildManifest) and
 * from the Audio_Engine's eager preload-on-unlock, per tech.md: "Post-opening
 * assets load after the preloader, not in it." They still decode lazily the
 * first time playLayer/crossfade requests them.
 */
export const postOpeningAudioLayerIds: readonly AudioLayerId[] = ["anomalyAudio"] as const;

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
 * White noise transition: a full-screen white noise GIF and the white
 * noise sound play twice: after the landing click (then the Loading_Screen
 * appears) and after the preloader counter (then the dashboard appears). durationMs is 1650 ms; the sound is about 2.3 s, so it is cut off with a 60 ms fade. In reduced motion or
 * Calm mode the transition is skipped and the cut is instant.
 */
export const landingTransitionConfig = {
  imageSrc: "/images/white-noise.gif",
  durationMs: 1650,
} as const;

/**
 * Atmosphere sequence (REQ-15 to REQ-22): one timer, four phases. All times
 * are elapsed milliseconds since the dashboard appeared (active time only: a
 * hidden tab pauses the timer).
 */
export const atmosphereConfig = {
  warmStartMs: 0,
  darkStartMs: 10_000,
  glitchStartMs: 15_000,
  /**
   * REQ-20: a 30 s total opening - Warm 0-10 s, Dark 10-15 s, Glitch 15-25 s,
   * Recovery 25-30 s, Stable from 30 s - matching the exact table in
   * docs/Ōma Gate Archive — Animation flow map.md (the real, clean source;
   * an earlier reading of a garbled OCR extraction of the same document
   * wrongly produced a 120 s/30 s-glitch timing, which this corrects).
   */
  recoveryStartMs: 25_000,
  totalMs: 30_000,
  /** REQ-21: colours restore to beige over this long when recovery begins. */
  recoveryRestoreMs: 4_000,
  /**
   * REQ-16.3: Dark "fades to near-black over 4 s" (matching the animation
   * flow map doc exactly) - a literal CSS custom-property transition
   * (".dash.phase-dark { --dt: 4s }" in app/dashboard.css), not a flicker.
   * An earlier build used a rapid dark/beige alternation here instead,
   * which was drift from both this doc and REQ-16.3; corrected.
   */
  darkTransitionMs: 4_000,
} as const;

/**
 * Anomaly meter (REQ-23 to REQ-28). The percentage is a pure function of
 * elapsed time: Detecting (no number), Flushing in irregular steps to exactly
 * flushTargetPercent at glitchStartMs, Losing control (drops to lowPercent by
 * lowReachedAtMs), Recovering (smooth rise to 100), then Stable.
 */
export const dashboardMeterConfig = {
  detectingUntilMs: 10_000,
  flushTargetPercent: 60,
  lowPercent: 18,
  /** Reached halfway through the 10 s glitch phase (15-25 s): matches the
   * animation flow map's table, not the longer windows this was tuned for
   * before (was 75_000 / 120_000). */
  lowReachedAtMs: 20_000,
  stableAtMs: 30_000,
  /** Number of irregular steps while flushing, and of random drops while
   * losing control - scaled down to roughly the original step density
   * (about one step every 2 s) now that both windows are 5 s (was 22 / 7,
   * tuned for 50 s/15 s windows). */
  flushSteps: 3,
  dropSteps: 3,
  /** Seed for the step schedule, so the schedule is the same on every load. */
  seed: 4242,
} as const;

/** Globe (REQ-8 to REQ-14). Angles in radians unless named Deg. */
export const globeConfig = {
  /** Slow auto rotation, radians per second (about 150 s per turn). */
  autoRotateSpeed: 0.042,
  /** REQ-9: auto rotation resumes this long after the visitor lets go. */
  idleResumeMs: 5_000,
  /** Radians of rotation per pixel dragged. */
  dragSensitivity: 0.0062,
  /** Inertia time constant in ms (REQ-8: keeps spinning, then stops). */
  inertiaMs: 650,
  baseTilt: 0.38,
  minTilt: -0.55,
  maxTilt: 1.1,
  /** REQ-12: the instruction advances after this much visitor rotation. */
  promptAdvanceDeg: 45,
  /** Pointer travel (px) under which a press counts as a click, not a drag. */
  clickSlopPx: 6,
  /** Camera distance at rest (Min_Zoom); the sphere fills about 85% of the stage, slightly smaller than before (was 4.02, filling 96%), per the product owner. */
  cameraZ: 5,
  /**
   * Camera distance at rest on the tablet (max-width: 959px) and mobile
   * (max-width: 519px) breakpoints in app/dashboard.css - a bit further
   * back than the desktop cameraZ, so the globe sits a bit smaller and
   * clear of the surrounding panels on a narrower screen. Read by
   * Globe.tsx via cameraZForWidth(); matches the same breakpoints CSS
   * already uses so the two never disagree about which layout is active.
   */
  cameraZTablet: 5.6,
  cameraZMobile: 6.2,
  /** Longitude (degrees) facing the viewer at the start. */
  startLongitudeDeg: 12,
  /** REQ-13: jitter amplitude in radians during the glitch phase. */
  glitchJitter: 0.035,
  texture: { width: 2048, height: 1024 },
  /**
   * REQ-109 (zoom, ASM-9): camera-distance zoom range. Min_Zoom is `cameraZ`
   * itself (the default view never zooms out further); Max_Zoom is
   * `minCameraZ`, close enough that two points 1 degree of arc apart on the
   * sphere separate by roughly 75px on a typical globe-box size, comfortably
   * past the point-and-click hit-radius.
   */
  minCameraZ: 1.3,
  /** Camera-distance change per wheel/trackpad notch (REQ-109.1). */
  zoomWheelStep: 0.18,
  /** Camera-distance change per pixel of pinch-distance change (REQ-109.2). */
  zoomPinchSensitivity: 0.01,
  /** Camera-distance change per Zoom_In/Zoom_Out button press (REQ-109.3). */
  zoomButtonStep: 0.35,
} as const;

/** Live data (REQ-29 to REQ-33). */
export const liveDataConfig = {
  heartbeatIntervalMs: 10_000,
  activityWindowMs: 30_000,
  requestTimeoutMs: 5_000,
  /** Requests per IP per minute accepted by /api/presence. */
  rateLimitPerMinute: 30,
  rollDurationMs: 600,
} as const;

/** Remembered visitor choices (REQ-40). Calm mode keeps its own key in preloaderConfig. */
export const comfortConfig = {
  soundStorageKey: "soundOn",
} as const;
