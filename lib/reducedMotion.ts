/**
 * Reduced_Motion_Mode: true when `prefers-reduced-motion: reduce` matches or
 * the visitor turned Calm mode on. Calm mode is an explicit toggle persisted
 * separately (localStorage, in-memory fallback). A missing matchMedia counts
 * as false (full motion).
 *
 * REQ-3.5, REQ-L.4, REQ-35.3.
 */

import { useSyncExternalStore } from "react";
import { preloaderConfig } from "@/config/opening.config";
import type { PreloaderPhase } from "@/lib/preloaderMachine";

const QUERY = "(prefers-reduced-motion: reduce)";

/* ---------- Calm mode store ---------- */

let calmMemory = false;
const calmListeners = new Set<() => void>();

function readCalm(): boolean {
  try {
    const stored = window.localStorage.getItem(preloaderConfig.calmModeStorageKey);
    if (stored !== null) return stored === "1";
  } catch {
    // Storage unavailable: use the in-memory value.
  }
  return calmMemory;
}

export function getCalmMode(): boolean {
  if (typeof window === "undefined") return false;
  return readCalm();
}

export function setCalmMode(on: boolean): void {
  calmMemory = on;
  try {
    window.localStorage.setItem(preloaderConfig.calmModeStorageKey, on ? "1" : "0");
  } catch {
    // Storage unavailable: the in-memory value is the fallback.
  }
  calmListeners.forEach((l) => l());
}

/* ---------- matchMedia (defensive) ---------- */

function getMediaQueryList(): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return null;
  }
  try {
    return window.matchMedia(QUERY);
  } catch {
    return null;
  }
}

function prefersReducedMotion(): boolean {
  return getMediaQueryList()?.matches === true;
}

/** Pure combiner, exported for tests. */
export function isReducedMotion(prefersReduce: boolean, calm: boolean): boolean {
  return prefersReduce || calm;
}

function subscribe(onChange: () => void): () => void {
  calmListeners.add(onChange);
  const mql = getMediaQueryList();
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === preloaderConfig.calmModeStorageKey) onChange();
  };
  if (mql) {
    if (typeof mql.addEventListener === "function") mql.addEventListener("change", onChange);
    else if (typeof mql.addListener === "function") mql.addListener(onChange);
  }
  window.addEventListener("storage", onStorage);
  return () => {
    calmListeners.delete(onChange);
    if (mql) {
      if (typeof mql.removeEventListener === "function") mql.removeEventListener("change", onChange);
      else if (typeof mql.removeListener === "function") mql.removeListener(onChange);
    }
    window.removeEventListener("storage", onStorage);
  };
}

const getSnapshot = (): boolean => isReducedMotion(prefersReducedMotion(), readCalm());
/** Server and hydration render use full motion; the client corrects after hydration. */
const getServerSnapshot = (): boolean => false;

/** SSR-safe hook: no window access during server render. */
export function useReducedMotionMode(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** True only when the visitor turned Calm mode on (the button state). */
export function useCalmMode(): boolean {
  return useSyncExternalStore(subscribe, readCalm, () => false);
}

/** True only when the operating system asks for reduced motion. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => false);
}

/* ---------- Motion variants ---------- */

export type MotionVariant =
  | { kind: "full" }
  | { kind: "fade"; durationMs: number }
  | { kind: "none" };

/** Preloader phases that carry an animation. loading = message rotation, ctaReady = CTA entrance. */
export const ANIMATED_PHASES = ["turnOn", "loading", "ctaReady"] as const satisfies readonly PreloaderPhase[];

const FULL: MotionVariant = { kind: "full" };
const NONE: MotionVariant = { kind: "none" };

/**
 * Maps a phase to its motion variant. Every phase returns a defined value.
 * Reduced: turnOn becomes a plain fade (REQ-3.5), message rotation swaps text
 * with no transition (REQ-L.4), the CTA entrance becomes a fade (REQ-35.3).
 */
export function getMotionVariant(phase: PreloaderPhase, reduced: boolean): MotionVariant {
  const fade: MotionVariant = { kind: "fade", durationMs: preloaderConfig.reducedMotionFadeMs };
  switch (phase) {
    case "turnOn":
      return reduced ? fade : FULL;
    case "loading":
      return reduced ? NONE : FULL;
    case "ctaReady":
      return reduced ? fade : FULL;
    case "activating":
    case "done":
    default:
      return NONE;
  }
}
