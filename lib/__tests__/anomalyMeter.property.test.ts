import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { landingMeterConfig as cfg } from "@/config/opening.config";
import { follow, formatReading, nextTarget, percentToNeedleDeg } from "@/lib/anomalyMeter";

// Feature: landing, anomaly meter stays between 0 and 3 percent
describe("anomaly meter", () => {
  it("targets and followed values never leave the configured range", () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: 0, max: 1, noNaN: true, maxExcluded: true }), { minLength: 1, maxLength: 50 }), (rs) => {
        let value: number = cfg.minPercent;
        for (const r of rs) {
          const target = nextTarget(() => r, cfg.minPercent, cfg.maxPercent);
          expect(target).toBeGreaterThanOrEqual(cfg.minPercent);
          expect(target).toBeLessThanOrEqual(cfg.maxPercent);
          value = follow(value, target, 16, cfg.followTimeMs);
          expect(value).toBeGreaterThanOrEqual(cfg.minPercent);
          expect(value).toBeLessThanOrEqual(cfg.maxPercent);
        }
      }),
      { numRuns: 100 },
    );
  });

  it("matches the Figma needle at 87% (156.6 degrees) and spans 180 degrees", () => {
    expect(percentToNeedleDeg(0)).toBe(0);
    expect(percentToNeedleDeg(50)).toBe(90);
    expect(percentToNeedleDeg(100)).toBe(180);
    expect(percentToNeedleDeg(87)).toBeCloseTo(156.6, 5);
    expect(formatReading(1.234)).toBe("1.2%");
  });
});
