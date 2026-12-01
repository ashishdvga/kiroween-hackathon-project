import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { preloaderConfig } from "@/config/opening.config";
import { createLoadKnots, loadProgressAt } from "@/lib/loadProgress";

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

  it("hits 95 at the minimum duration and 100 shortly after when the dashboard is already ready", () => {
    expect(loadProgressAt(0, 0, cfg)).toBe(0);
    expect(loadProgressAt(cfg.minDurationMs, 0, cfg)).toBe(95);
    expect(loadProgressAt(cfg.minDurationMs + cfg.finishDurationMs, 0, cfg)).toBe(100);
    expect(loadProgressAt(60_000, null, cfg)).toBe(95);
  });

  it("random knots are monotonic, start at 0 and end at the minimum duration and holdPercent", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 2 ** 31 - 1 }), (seed) => {
        let s = seed;
        const rand = () => {
          s = (s * 1664525 + 1013904223) % 4294967296;
          return s / 4294967296;
        };
        const knots = createLoadKnots(rand, cfg.minDurationMs, cfg.holdPercent, preloaderConfig.loadPacing);
        expect(knots[0]).toEqual({ t: 0, p: 0 });
        expect(knots[knots.length - 1]).toEqual({ t: cfg.minDurationMs, p: cfg.holdPercent });
        for (let i = 1; i < knots.length; i++) {
          expect(knots[i].t).toBeGreaterThan(knots[i - 1].t);
          expect(knots[i].p).toBeGreaterThan(knots[i - 1].p);
        }
        const withKnots = { ...cfg, knots };
        let prev = 0;
        for (let t = 0; t <= cfg.minDurationMs; t += 100) {
          const p = loadProgressAt(t, null, withKnots);
          expect(p).toBeGreaterThanOrEqual(prev - 1e-9);
          expect(p).toBeLessThanOrEqual(cfg.holdPercent);
          prev = p;
        }
        expect(loadProgressAt(cfg.minDurationMs, null, withKnots)).toBe(cfg.holdPercent);
        expect(loadProgressAt(cfg.minDurationMs - 1, 0, withKnots)).toBeLessThan(100);
      }),
      { numRuns: 100 },
    );
  });
});