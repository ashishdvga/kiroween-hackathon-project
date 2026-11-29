/**
 * Preloader sub-machine: turnOn -> loading -> ctaReady -> activating -> done.
 * Pure reducer and helpers, no React and no timers. The Preloader component
 * owns the timers (durations come from `preloaderConfig`) and dispatches
 * MIN_DURATION_ELAPSED and TIMEOUT_ELAPSED when they fire.
 *
 * REQ-1.3, REQ-2.1, REQ-2.2, REQ-2.3, REQ-3.3, REQ-4.1, REQ-6.1, REQ-6.2.
 */

export type PreloaderPhase =
  | "turnOn"
  | "loading"
  | "ctaReady"
  | "activating"
  | "done";

export interface PreloaderState {
  phase: PreloaderPhase;
  /** Integer 0-100. */
  progress: number;
  minDurationElapsed: boolean;
  timeoutElapsed: boolean;
}

export type PreloaderEvent =
  | { type: "MIN_DURATION_ELAPSED" }
  | { type: "LOADER_PROGRESS"; settled: number; total: number }
  | { type: "TIMEOUT_ELAPSED" }
  | { type: "CTA_ACTIVATED" }
  | { type: "AUDIO_UNLOCKED" };

/**
 * REQ-2.2: Progress_Value = round(settled / total * 100), clamped to 0-100.
 * Nothing to load (total <= 0) counts as complete.
 */
export function computeProgress(settled: number, total: number): number {
  if (!(total > 0)) return 100;
  const raw = Math.round((settled / total) * 100);
  if (Number.isNaN(raw)) return 0;
  return Math.min(100, Math.max(0, raw));
}

/** REQ-4.1, REQ-6.1: the CTA shows when loading is done and the hold has elapsed, or on timeout. */
export function isCtaVisible(state: PreloaderState): boolean {
  return (
    (state.progress === 100 && state.minDurationElapsed) ||
    state.timeoutElapsed
  );
}

/**
 * REQ-3.4: when the turn-on is skipped, start in `loading` and treat the
 * minimum turn-on hold as already satisfied.
 */
export function initialPreloaderState(skipTurnOn: boolean): PreloaderState {
  return {
    phase: skipTurnOn ? "loading" : "turnOn",
    progress: 0,
    minDurationElapsed: skipTurnOn,
    timeoutElapsed: false,
  };
}

export function preloaderReducer(
  state: PreloaderState,
  event: PreloaderEvent,
): PreloaderState {
  switch (event.type) {
    case "MIN_DURATION_ELAPSED": {
      if (state.minDurationElapsed) return state;
      const next: PreloaderState = { ...state, minDurationElapsed: true };
      if (state.phase === "turnOn") {
        // REQ-3.3: go straight to ctaReady if loading already finished.
        next.phase = state.progress === 100 ? "ctaReady" : "loading";
      }
      return next;
    }

    case "LOADER_PROGRESS": {
      // REQ-2.1, REQ-2.3: progress updates in every phase, including turnOn.
      const progress = computeProgress(event.settled, event.total);
      const next: PreloaderState = { ...state, progress };
      if (
        state.phase === "loading" &&
        progress === 100 &&
        state.minDurationElapsed
      ) {
        next.phase = "ctaReady";
      }
      return next;
    }

    case "TIMEOUT_ELAPSED": {
      // REQ-6.1, REQ-6.2: force the CTA visible, keep the progress reached.
      if (state.timeoutElapsed) return state;
      const next: PreloaderState = { ...state, timeoutElapsed: true };
      if (state.phase === "turnOn" || state.phase === "loading") {
        next.phase = "ctaReady";
      }
      return next;
    }

    case "CTA_ACTIVATED":
      return state.phase === "ctaReady" ? { ...state, phase: "activating" } : state;

    case "AUDIO_UNLOCKED":
      return state.phase === "activating" ? { ...state, phase: "done" } : state;

    default:
      return state;
  }
}
