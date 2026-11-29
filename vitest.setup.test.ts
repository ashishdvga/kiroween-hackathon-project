import fc from "fast-check";
import { describe, expect, it } from "vitest";

describe("test setup stubs", () => {
  it("stubs matchMedia", () => {
    expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(false);
  });

  it("stubs sessionStorage round trip", () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (k, v) => {
        window.sessionStorage.setItem(k, v);
        return window.sessionStorage.getItem(k) === v;
      }),
    );
  });

  it("stubs AudioContext with gain nodes", async () => {
    const ctx = new window.AudioContext();
    expect(ctx.state).toBe("suspended");
    await ctx.resume();
    expect(ctx.state).toBe("running");
    expect(ctx.createGain().gain.value).toBe(1);
  });
});
