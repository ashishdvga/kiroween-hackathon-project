import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { atmosphereConfig, dashboardMeterConfig } from "@/config/opening.config";
import { flickerIsDark, maxFlashesInWindow, phaseForElapsed, visualPhase } from "@/lib/atmosphere";
import { clampZoom, latLngToVector, longitudeForSpin, spinForLongitude, vectorToLatLng } from "@/lib/globeMath";
import { fileNumber, formatClock, formatCoordinates, nextPresenceDisplay } from "@/lib/liveData";
import { meterAt } from "@/lib/meter";
import { parsePlaces } from "@/lib/places";
import { scrambleText } from "@/lib/scrambleText";

// Feature: dashboard, REQ-15 to REQ-22 (atmosphere timer)
describe("atmosphere", () => {
  it("phase is a pure, ordered function of elapsed time", () => {
    const order = ["warm", "dark", "glitch", "recovery", "beige"];
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 200_000 }), fc.integer({ min: 0, max: 50_000 }), (a, d) => {
        expect(order.indexOf(phaseForElapsed(a + d))).toBeGreaterThanOrEqual(order.indexOf(phaseForElapsed(a)));
      }),
      { numRuns: 200 },
    );
    expect(phaseForElapsed(0)).toBe("warm");
    expect(phaseForElapsed(atmosphereConfig.darkStartMs)).toBe("dark");
    expect(phaseForElapsed(atmosphereConfig.glitchStartMs)).toBe("glitch");
    expect(phaseForElapsed(atmosphereConfig.recoveryStartMs)).toBe("recovery");
    expect(phaseForElapsed(atmosphereConfig.totalMs)).toBe("beige");
  });

  it("the flicker never exceeds 3 flashes in any second and ends dark", () => {
    expect(maxFlashesInWindow(atmosphereConfig.flickerMs)).toBeLessThanOrEqual(3);
    expect(flickerIsDark(0, atmosphereConfig.flickerMs)).toBe(true);
    expect(flickerIsDark(10_000, atmosphereConfig.flickerMs)).toBe(true);
    expect(visualPhase("glitch", 65_000)).toBe("glitch");
    expect(visualPhase("warm", 10_000)).toBe("warm");
  });
});

// Feature: dashboard, REQ-23 to REQ-27 (anomaly meter)
describe("meter", () => {
  it("is exactly the flush target when the glitch starts and never decreases while flushing", () => {
    expect(meterAt(0).percent).toBeNull();
    expect(meterAt(atmosphereConfig.glitchStartMs).percent).toBe(dashboardMeterConfig.flushTargetPercent);
    fc.assert(
      fc.property(
        fc.integer({ min: dashboardMeterConfig.detectingUntilMs, max: atmosphereConfig.glitchStartMs - 1 }),
        fc.integer({ min: 0, max: 5_000 }),
        (t, d) => {
          const later = Math.min(t + d, atmosphereConfig.glitchStartMs - 1);
          expect(meterAt(later).percent!).toBeGreaterThanOrEqual(meterAt(t).percent!);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("holds the low point, then recovers to 100 and stays", () => {
    expect(meterAt(dashboardMeterConfig.lowReachedAtMs).percent).toBe(dashboardMeterConfig.lowPercent);
    expect(meterAt(atmosphereConfig.recoveryStartMs - 1).percent).toBe(dashboardMeterConfig.lowPercent);
    expect(meterAt(dashboardMeterConfig.stableAtMs).percent).toBe(100);
    expect(meterAt(500_000).state).toBe("stable");
  });
});

// Feature: dashboard, REQ-10, REQ-30 (places)
describe("places", () => {
  it("drops malformed entries so the count equals what the globe shows", () => {
    const good = { slug: "a", name: "A", country: "X", lat: 10, lng: 20 };
    const bad = [{}, { ...good, slug: "" }, { ...good, lat: 91 }, { ...good, lng: "5" }, null, 5];
    expect(parsePlaces([good, ...bad, { ...good }]).length).toBe(1);
    expect(parsePlaces("nope")).toEqual([]);
  });
});

// Feature: dashboard, REQ-10 (placement on the globe)
describe("globe math", () => {
  it("latitude and longitude survive a trip through a vector", () => {
    fc.assert(
      fc.property(fc.double({ min: -89, max: 89, noNaN: true }), fc.double({ min: -179, max: 179, noNaN: true }), (lat, lng) => {
        const back = vectorToLatLng(latLngToVector(lat, lng, 1));
        expect(back.lat).toBeCloseTo(lat, 6);
        expect(back.lng).toBeCloseTo(lng, 6);
      }),
      { numRuns: 200 },
    );
    fc.assert(
      fc.property(fc.double({ min: -179, max: 179, noNaN: true }), (lng) => {
        expect(longitudeForSpin(spinForLongitude(lng))).toBeCloseTo(lng, 6);
      }),
    );
  });

  // Feature: globe, Property 16: Zoom is clamped to the configured range
  it("clampZoom always stays within [min, max], REQ-109.4", () => {
    fc.assert(
      fc.property(
        fc.double({ min: -50, max: 50, noNaN: true }),
        fc.double({ min: -1000, max: 1000, noNaN: true }),
        fc.double({ min: -50, max: 50, noNaN: true }),
        fc.double({ min: -50, max: 50, noNaN: true }),
        (current, delta, a, b) => {
          const min = Math.min(a, b);
          const max = Math.max(a, b);
          const result = clampZoom(current, delta, min, max);
          expect(result).toBeGreaterThanOrEqual(min);
          expect(result).toBeLessThanOrEqual(max);
        },
      ),
      { numRuns: 200 },
    );
  });
});

// Feature: dashboard, REQ-29 to REQ-31 (live readouts)
describe("live data", () => {
  it("formats the clock, coordinates and file number", () => {
    expect(formatClock(new Date("2026-12-04T23:47:03Z"), "UTC")).toBe("11:47:03 PM · FRIDAY · 2026");
    expect(formatCoordinates(56.605, -3.001)).toBe("56.6050° N, 3.0010° W");
    expect(fileNumber(41)).toBe("No. 0042");
  });
  it("never shows fewer than one visitor and never invents a number", () => {
    expect(nextPresenceDisplay(null)).toBeNull();
    expect(nextPresenceDisplay(Number.NaN)).toBeNull();
    fc.assert(
      fc.property(fc.integer({ min: -5, max: 10_000 }), (n) => {
        expect(nextPresenceDisplay(n)!).toBeGreaterThanOrEqual(1);
      }),
    );
  });
  it("scrambling keeps the length", () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        expect([...scrambleText(s)].length).toBe([...s].length);
      }),
    );
  });
});