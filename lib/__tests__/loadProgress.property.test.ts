import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { preloaderConfig } from "@/config/opening.config";
import { loadProgressAt } from "@/lib/loadProgress";

const cfg = {
  minDurationMs: preloaderConfig.loadingMinDurationMs,
  holdPercent: preloaderConfig.holdPercent,
  finishDurationMs: preloaderConfig.finishDurationMs,
};

// Feature: preloader, counter stays at least the minimum duration and waits for the dashboard
describe("loadProgressAt", () => {
  it("never reaches 100 before the minimum duration, or while the dashboard is not ready", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 120_000 }),
        fc.option(fc.integer({ min: 0, max: 120_000 }), { nil: null }),
        (elapsed, readyAt) => {
          const p = loadProgressAt(elapsed, readyAt, cfg);
          if (elapsed < cfg.minDurationMs) expect(p).toBeLessThan(100);
          if (readyAt === null) expect(p).toBeLessThanOrEqual(cfg.holdPercent);
          if (p >= 100) {
            expect(elapsed).toBeGreaterThanOrEqual(cfg.minDurationMs);
            expect(readyAt).not.toBeNull();
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it("never decreases over time and stays within 0 to 100", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 120_000 }), { minLength: 2, maxLength: 40 }),
        fc.option(fc.integer({ min: 0, max: 120_000 }), { nil: null }),
        (times, readyAt) => {
          const sorted = [...times].sort((a, b) => a - b);
          let prev = -1;
          for (const t of sorted) {
            // The dashboard is only "ready" for times at or after readyAt.
            const ready = readyAt !== null && t >= readyAt ? readyAt : null;
            const p = loadProgressAt(t, ready, cfg);
            expect(p).toBeGreaterThanOrEqual(0);
            expect(p).toBeLessThanOrEqual(100);
            expect(p).toBeGreaterThanOrEqual(prev - 1e-9);
            prev = p;
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it("hits 95 at 15 s and 100 shortly after when the dashboard is already ready", () => {
    expect(loadProgressAt(0, 0, cfg)).toBe(0);
    expect(loadProgressAt(15_000, 0, cfg)).toBe(95);
    expect(loadProgressAt(15_000 + cfg.finishDurationMs, 0, cfg)).toBe(100);
    expect(loadProgressAt(60_000, null, cfg)).toBe(95);
  });
});