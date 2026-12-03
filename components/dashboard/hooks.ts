"use client";
/** Small hooks for the dashboard: places, atmosphere timer, clock, rolled numbers, scramble. */
import { useEffect, useMemo, useRef, useState } from "react";
import { atmosphereConfig, liveDataConfig } from "@/config/opening.config";
import { phaseForElapsed, visualPhase, type AtmospherePhase } from "@/lib/atmosphere";
import { formatClock } from "@/lib/liveData";
import { parsePlaces, type Place } from "@/lib/places";
import { scrambleText } from "@/lib/scrambleText";
import type { PhaseState } from "@/lib/phaseMachine";

/** REQ-45: places come from the compiled static file, never from a CMS at runtime. */
export function usePlaces(): Place[] {
  const [places, setPlaces] = useState<Place[]>([]);
  useEffect(() => {
    let alive = true;
    fetch("/places.json")
      .then((r) => (r.ok ? r.json() : []))
      .then((raw) => {
        if (alive) setPlaces(parsePlaces(raw));
      })
      .catch(() => {
        if (alive) setPlaces([]);
      });
    return () => {
      alive = false;
    };
  }, []);
  return places;
}

export interface Atmosphere {
  /** The real phase for the elapsed time. */
  phase: AtmospherePhase;
  /** The palette phase (the flicker swaps warm and dark while the dark phase is young). */
  visual: AtmospherePhase;
  elapsedMs: number;
}

/**
 * REQ-15, REQ-22: one timer. Elapsed time is derived from the start time minus
 * the time the tab was hidden, so pause and resume cannot drift. `off`
 * (Calm mode or reduced motion) shows the finished, beige dashboard.
 */
export function useAtmosphere(state: PhaseState, off: boolean): Atmosphere {
  // Development only: ?t=65 jumps the opening timer to 65 s so every phase can be checked.
  const [debugStart] = useState<number | null>(() => {
    if (process.env.NODE_ENV === "production" || typeof window === "undefined") return null;
    const raw = new URLSearchParams(window.location.search).get("t");
    const n = raw === null ? NaN : Number(raw);
    return Number.isFinite(n) ? Date.now() - n * 1000 : null;
  });
  const startedAt = debugStart ?? (state.timer.status === "running" ? state.timer.startedAt : null);
  const [elapsed, setElapsed] = useState(0);
  const pause = useRef({ total: 0, hiddenAt: null as number | null });

  useEffect(() => {
    if (startedAt === null) return;
    const p = pause.current;
    p.total = 0;
    p.hiddenAt = document.visibilityState === "hidden" ? Date.now() : null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const now = () => {
      const hidden = p.hiddenAt !== null ? Date.now() - p.hiddenAt : 0;
      return Date.now() - startedAt - p.total - hidden;
    };
    const flickerEnd =
      atmosphereConfig.darkStartMs + atmosphereConfig.flickerMs.reduce((a, b) => a + b, 0);
    const tick = () => {
      if (stopped) return;
      const t = now();
      setElapsed(t);
      if (t >= atmosphereConfig.totalMs) return;
      const fast = t >= atmosphereConfig.darkStartMs - 100 && t <= flickerEnd + 100;
      timer = setTimeout(tick, fast ? 30 : 100);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        p.hiddenAt = Date.now();
      } else if (p.hiddenAt !== null) {
        p.total += Date.now() - p.hiddenAt;
        p.hiddenAt = null;
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    tick();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [startedAt]);

  return useMemo(() => {
    if (startedAt === null || off) {
      return { phase: "beige", visual: "beige", elapsedMs: atmosphereConfig.totalMs };
    }
    const phase = phaseForElapsed(elapsed);
    return { phase, visual: visualPhase(phase, elapsed), elapsedMs: elapsed };
  }, [startedAt, off, elapsed]);
}

/** REQ-29: the visitor's own clock, updated every second. */
export function useClock(): string {
  const [text, setText] = useState(() => formatClock(new Date()));
  useEffect(() => {
    const id = setInterval(() => setText(formatClock(new Date())), 1000);
    return () => clearInterval(id);
  }, []);
  return text;
}

/** REQ-32: the number rolls to a new value. Reduced motion shows it at once. */
export function useRolled(target: number | null, reduced: boolean): number | null {
  const [shown, setShown] = useState<number | null>(target);
  const from = useRef<number | null>(target);
  useEffect(() => {
    if (target === null || reduced || from.current === null) {
      from.current = target;
      setShown(target);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / liveDataConfig.rollDurationMs);
      const v = Math.round(a + (target - a) * k);
      setShown(v);
      from.current = v;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced]);
  return shown;
}

/** REQ-18: scrambled copy of a text while `active`, refreshed a few times a second. */
export function useScrambled(text: string, active: boolean): string {
  const [out, setOut] = useState(text);
  useEffect(() => {
    if (!active) return;
    const first = setTimeout(() => setOut(scrambleText(text)), 0);
    const id = setInterval(() => setOut(scrambleText(text)), 110);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [text, active]);
  return active ? out : text;
}