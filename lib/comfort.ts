/**
 * Remembered Sound choice (REQ-40), localStorage with an in-memory fallback.
 * Calm mode has its own store in lib/reducedMotion.ts.
 */
import { useSyncExternalStore } from "react";
import { comfortConfig } from "@/config/opening.config";

let soundMemory = true;
const listeners = new Set<() => void>();

function readSound(): boolean {
  try {
    const stored = window.localStorage.getItem(comfortConfig.soundStorageKey);
    if (stored !== null) return stored !== "0";
  } catch {
    // Storage unavailable: use the in-memory value.
  }
  return soundMemory;
}

export function setSoundOn(on: boolean): void {
  soundMemory = on;
  try {
    window.localStorage.setItem(comfortConfig.soundStorageKey, on ? "1" : "0");
  } catch {
    // The in-memory value is the fallback.
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useSoundOn(): boolean {
  return useSyncExternalStore(subscribe, readSound, () => true);
}