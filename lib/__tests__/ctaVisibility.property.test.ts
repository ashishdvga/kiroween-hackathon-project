import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { isCtaVisible, type PreloaderState } from "../preloaderMachine";

const stateArb: fc.Arbitrary<PreloaderState> = fc.record({
  phase: fc.constantFrom(
    "turnOn",
    "loading",
    "ctaReady",
    "activating",
    "done",
  ),
  progress: fc.integer({ min: 0, max: 100 }),
  minDurationElapsed: fc.boolean(),
  timeoutElapsed: fc.boolean(),
});

describe("isCtaVisible properties", () => {
  // Feature: preloader, Property 3: CTA visibility is exactly the timeout-or-complete decision
  // **Validates: Requirements REQ-1.3, REQ-4.1, REQ-6.1**
  it("is true iff (progress === 100 && minDurationElapsed) || timeoutElapsed", () => {
    fc.assert(
      fc.property(stateArb, (state) => {
        const expected =
          (state.progress === 100 && state.minDurationElapsed) ||
          state.timeoutElapsed;
        expect(isCtaVisible(state)).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });
});
