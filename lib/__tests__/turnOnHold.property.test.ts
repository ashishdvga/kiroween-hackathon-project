import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  initialPreloaderState,
  preloaderReducer,
  type PreloaderEvent,
  type PreloaderState,
} from "../preloaderMachine";

type Timed = { at: number; order: number; event: PreloaderEvent };

/**
 * Replays timed events through the reducer (sorted by time, ties by `order`)
 * and records the state after each one.
 */
function replay(events: Timed[]) {
  const sorted = [...events].sort((a, b) => a.at - b.at || a.order - b.order);
  let state: PreloaderState = initialPreloaderState(false);
  const steps: { at: number; before: PreloaderState; after: PreloaderState }[] =
    [];
  for (const { at, event } of sorted) {
    const before = state;
    state = preloaderReducer(state, event);
    steps.push({ at, before, after: state });
  }
  return { final: state, steps };
}

describe("turn-on minimum duration hold", () => {
  // Feature: preloader, Property 4: Turn-on hold respects the minimum duration
  // **Validates: Requirements REQ-3.2, REQ-3.3**
  it("never releases before minTurnOnDurationMs and reaches ctaReady at max(t_load, min)", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 60_000 }), // t_load
        fc.integer({ min: 0, max: 60_000 }), // minTurnOnDurationMs
        fc.boolean(), // tie-break order when both fire at the same instant
        (tLoad, minMs, loadFirstOnTie) => {
          const events: Timed[] = [
            {
              at: minMs,
              order: loadFirstOnTie ? 1 : 0,
              event: { type: "MIN_DURATION_ELAPSED" },
            },
            {
              at: tLoad,
              order: loadFirstOnTie ? 0 : 1,
              event: { type: "LOADER_PROGRESS", settled: 5, total: 5 },
            },
          ];
          const { final, steps } = replay(events);

          // minDurationElapsed first becomes true exactly at the hold event, never earlier.
          const firstElapsed = steps.find((s) => s.after.minDurationElapsed);
          expect(firstElapsed?.at).toBe(minMs);
          expect(firstElapsed!.at).toBeGreaterThanOrEqual(minMs);

          // The turn-on stage is left only at the hold event.
          const leftTurnOn = steps.find(
            (s) => s.before.phase === "turnOn" && s.after.phase !== "turnOn",
          );
          expect(leftTurnOn?.at).toBe(minMs);

          // Moving out of turnOn: straight to ctaReady if progress already 100, else loading.
          const loadingAlreadyDone = tLoad < minMs || (tLoad === minMs && loadFirstOnTie);
          expect(leftTurnOn!.before.progress === 100).toBe(loadingAlreadyDone);
          expect(leftTurnOn!.after.phase).toBe(
            loadingAlreadyDone ? "ctaReady" : "loading",
          );

          // CTA-ready is reached at max(t_load, minTurnOnDurationMs).
          const ctaStep = steps.find((s) => s.after.phase === "ctaReady");
          expect(ctaStep?.at).toBe(Math.max(tLoad, minMs));
          expect(final.phase).toBe("ctaReady");
          expect(final.progress).toBe(100);
        },
      ),
      { numRuns: 200 },
    );
  });
});
