import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { clampOneShotGain } from "../audioEngine";

const MAX_DB = 6;
const gainArb = fc.double({ min: 0, max: 1000, noNaN: true });

describe("clampOneShotGain properties", () => {
  // Feature: preloader, Property 9: One-shot gain never exceeds the configured headroom
  // **Validates: Requirements REQ-5.7**
  it("never exceeds ambient * 10^(maxDb/20) and leaves in-bound requests unchanged", () => {
    fc.assert(
      fc.property(gainArb, gainArb, (ambient, requested) => {
        const bound = ambient * Math.pow(10, MAX_DB / 20);
        const result = clampOneShotGain(ambient, requested, MAX_DB);

        expect(result).toBeLessThanOrEqual(bound * (1 + 1e-12));
        expect(result).toBeGreaterThanOrEqual(0);

        if (requested <= bound) {
          expect(result).toBe(requested);
        } else {
          expect(result).toBeCloseTo(bound, 9);
        }
      }),
      { numRuns: 100 },
    );
  });
});
