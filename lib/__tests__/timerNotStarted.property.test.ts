import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  initialPhaseState,
  phaseReducer,
  type PhaseEvent,
  type PhaseState,
} from "../phaseMachine";
import {
  initialPreloaderState,
  preloaderReducer,
  type PreloaderEvent,
} from "../preloaderMachine";

/** Non-CTA events: preloader events plus resize/orientation noise the phase machine must ignore. */
type NonCtaEvent =
  | Exclude<PreloaderEvent, { type: "CTA_ACTIVATED" }>
  | { type: "RESIZE"; width: number; height: number }
  | { type: "ORIENTATION_CHANGE" };

const nonCtaEventArb: fc.Arbitrary<NonCtaEvent> = fc.oneof(
  fc.constant({ type: "MIN_DURATION_ELAPSED" as const }),
  fc.constant({ type: "TIMEOUT_ELAPSED" as const }),
  fc.constant({ type: "AUDIO_UNLOCKED" as const }),
  fc.record({
    type: fc.constant("LOADER_PROGRESS" as const),
    settled: fc.integer({ min: 0, max: 50 }),
    total: fc.integer({ min: 0, max: 50 }),
  }),
  fc.record({
    type: fc.constant("RESIZE" as const),
    width: fc.integer({ min: 200, max: 4000 }),
    height: fc.integer({ min: 200, max: 4000 }),
  }),
  fc.constant({ type: "ORIENTATION_CHANGE" as const }),
);

const PRELOADER_TYPES = new Set([
  "MIN_DURATION_ELAPSED",
  "TIMEOUT_ELAPSED",
  "AUDIO_UNLOCKED",
  "LOADER_PROGRESS",
]);

function applyNonCta(
  events: NonCtaEvent[],
  skipTurnOn: boolean,
): { phase: PhaseState; activatingSeen: boolean } {
  let phase = initialPhaseState;
  let pre = initialPreloaderState(skipTurnOn);
  let activatingSeen = false;
  for (const e of events) {
    // Phase machine receives every event; it must ignore all but ACTIVATE_CTA.
    phase = phaseReducer(phase, e as unknown as PhaseEvent);
    if (PRELOADER_TYPES.has(e.type)) {
      pre = preloaderReducer(pre, e as PreloaderEvent);
      if (pre.phase === "activating" || pre.phase === "done") {
        activatingSeen = true;
      }
    }
  }
  return { phase, activatingSeen };
}

describe("Opening_Timer start properties", () => {
  // Feature: preloader, Property 7: Opening_Timer never starts before CTA activation
  // **Validates: Requirements REQ-4.2, REQ-4.6**
  it("stays stopped for any non-CTA event sequence, and starts exactly once on CTA", () => {
    fc.assert(
      fc.property(
        fc.array(nonCtaEventArb, { maxLength: 60 }),
        fc.boolean(),
        fc.array(fc.integer({ min: 0, max: 1_000_000 }), {
          minLength: 1,
          maxLength: 5,
        }),
        (events, skipTurnOn, ctaTimes) => {
          const { phase, activatingSeen } = applyNonCta(events, skipTurnOn);

          // No CTA: timer stopped at initial value, phase still preloader.
          expect(phase).toEqual(initialPhaseState);
          expect(phase.timer).toEqual({ status: "stopped" });
          expect(activatingSeen).toBe(false);

          // CTA (possibly repeated): starts once, first timestamp wins.
          let s = phase;
          let starts = 0;
          for (const at of ctaTimes) {
            const next = phaseReducer(s, { type: "ACTIVATE_CTA", at });
            if (
              s.timer.status === "stopped" &&
              next.timer.status === "running"
            ) {
              starts += 1;
            }
            s = next;
            // Interleaved non-CTA events never stop or restart it.
            for (const e of events.slice(0, 3)) {
              s = phaseReducer(s, e as unknown as PhaseEvent);
            }
          }
          expect(starts).toBe(1);
          expect(s.phase).toBe("warm");
          expect(s.timer).toEqual({ status: "running", startedAt: ctaTimes[0] });
        },
      ),
      { numRuns: 200 },
    );
  });
});
