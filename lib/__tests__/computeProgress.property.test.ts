import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { computeProgress } from "../preloaderMachine";

describe("computeProgress properties", () => {
  // Feature: preloader, Property 1: Progress is always a valid, correctly computed percentage
  // **Validates: Requirements REQ-2.1, REQ-2.2**
  it("returns an integer in [0,100] equal to round(settled/total*100)", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000 }).chain((total) =>
          fc.tuple(fc.integer({ min: 0, max: total }), fc.constant(total)),
        ),
        ([settled, total]) => {
          const result = computeProgress(settled, total);
          expect(Number.isInteger(result)).toBe(true);
          expect(result).toBeGreaterThanOrEqual(0);
          expect(result).toBeLessThanOrEqual(100);
          expect(result).toBe(Math.round((settled / total) * 100));
        },
      ),
      { numRuns: 100 },
    );
  });

  it("returns 100 when there is nothing to load (0, 0)", () => {
    expect(computeProgress(0, 0)).toBe(100);
  });
});
