import { afterEach, describe, expect, it, vi } from "vitest";
import fc from "fast-check";

type StorageMode = "working" | "throwing" | "missing";

function installStorage(mode: StorageMode, backing: Map<string, string>) {
  if (mode === "missing") {
    vi.stubGlobal("window", {});
    return;
  }
  const storage =
    mode === "working"
      ? {
          getItem: (k: string) => backing.get(k) ?? null,
          setItem: (k: string, v: string) => void backing.set(k, v),
        }
      : {
          getItem: () => {
            throw new Error("blocked");
          },
          setItem: () => {
            throw new Error("blocked");
          },
        };
  vi.stubGlobal("window", { sessionStorage: storage });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("turn-on once per Visit", () => {
  // Feature: preloader, Property 5: Turn-on plays at most once per Visit
  // **Validates: Requirements REQ-3.4**
  it("selects the turn-on route on at most one mount per Visit", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            mode: fc.constantFrom<StorageMode>("working", "throwing", "missing"),
            activateCta: fc.boolean(),
          }),
          { minLength: 1, maxLength: 20 },
        ),
        async (mounts) => {
          // Fresh module state (in-memory fallback) and fresh sessionStorage.
          vi.resetModules();
          const backing = new Map<string, string>();
          const visit = await import("../visitStorage");

          let turnOnCount = 0;
          let marked = false;

          for (const { mode, activateCta } of mounts) {
            installStorage(mode, backing);
            const route = visit.resolveMountRoute({
              turnOnPlayed: visit.hasPlayedTurnOn(),
              ctaActivated: visit.hasActivatedCta(),
            });

            if (marked) expect(route).not.toBe("turnOn");
            if (route === "turnOn") {
              turnOnCount++;
              visit.markTurnOnPlayed();
              marked = true;
            }
            if (activateCta && route !== "turnOn") visit.markCtaActivated();
          }

          expect(turnOnCount).toBe(1);
        },
      ),
      { numRuns: 100 },
    );
  });
});
