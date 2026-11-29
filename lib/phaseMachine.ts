/**
 * Phase handoff reducer. Deliberately minimal: it only moves `preloader` to
 * `warm` on ACTIVATE_CTA and starts the Opening_Timer once.
 *
 * Out of scope here: dark, glitch and recovery, their boundaries, and any
 * transition out of `warm`. The atmosphere spec extends this file. No
 * durations live here; they belong in `config/opening.config.ts`.
 *
 * REQ-4.2, REQ-4.6, REQ-3.7, REQ-34.4.
 */

/** `beige` is the calm end state used by the `dashboard` mount route. */
export type Phase = "preloader" | "warm" | "beige";

export type OpeningTimerState =
  | { status: "stopped" }
  /** `startedAt` is the timestamp (ms) supplied by the ACTIVATE_CTA event. */
  | { status: "running"; startedAt: number };

export interface PhaseState {
  phase: Phase;
  timer: OpeningTimerState;
}

export type PhaseEvent = { type: "ACTIVATE_CTA"; at?: number };

/** REQ-4.2: before CTA activation the phase is `preloader` and the timer is stopped. */
export const initialPhaseState: PhaseState = {
  phase: "preloader",
  timer: { status: "stopped" },
};

/** REQ-3.7: the `dashboard` mount route is beige with the timer stopped. */
export const beigeEndState: PhaseState = {
  phase: "beige",
  timer: { status: "stopped" },
};

export function phaseMountState(route: "turnOn" | "loading" | "dashboard"): PhaseState {
  return route === "dashboard" ? beigeEndState : initialPhaseState;
}

/** CSS class for the root element, so a phase change is one class change (REQ-34.4). */
export function phaseClassName(phase: Phase): string {
  return `phase-${phase}`;
}

export function phaseReducer(state: PhaseState, event: PhaseEvent): PhaseState {
  switch (event.type) {
    case "ACTIVATE_CTA":
      // REQ-4.6: only `preloader` transitions; a repeat (or beige) is a no-op.
      if (state.phase !== "preloader") return state;
      return {
        phase: "warm",
        timer: { status: "running", startedAt: event.at ?? 0 },
      };
    default:
      return state;
  }
}
