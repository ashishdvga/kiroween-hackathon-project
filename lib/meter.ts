/**
 * Anomaly meter percentage as a pure function of elapsed time (REQ-23 to
 * REQ-27). Flushing rises in irregular steps and is exactly the target at the
 * moment the glitch starts. Losing control drops with random jumps to the low
 * point. Recovering rises smoothly to 100. Then it is stable.
 */
import { atmosphereConfig, dashboardMeterConfig } from "@/config/opening.config";

/** Names match the rows of the animation flow map doc's anomaly-meter table: Start, Detecting, Losing control, Recovering, Stable. */
export type MeterState = "start" | "detecting" | "losing" | "recovering" | "stable";

export interface MeterReading {
  state: MeterState;
  /** Integer 0-100, or null while detecting (no number is shown). */
  percent: number | null;
}

interface Step {
  t: number;
  p: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sorted random times in (from, to], the last one exactly `to`, with random positive weights. */
function randomSteps(
  rand: () => number,
  count: number,
  from: number,
  to: number,
  startP: number,
  endP: number,
): Step[] {
  const times = Array.from({ length: count - 1 }, () => from + rand() * (to - from)).sort(
    (a, b) => a - b,
  );
  times.push(to);
  const weights = times.map(() => 0.3 + rand());
  const total = weights.reduce((a, b) => a + b, 0);
  const steps: Step[] = [];
  let p = startP;
  for (let i = 0; i < times.length; i++) {
    p += ((endP - startP) * weights[i]) / total;
    steps.push({ t: times[i], p: i === times.length - 1 ? endP : p });
  }
  return steps;
}

export interface MeterSchedule {
  flush: Step[];
  drop: Step[];
}

export function buildMeterSchedule(
  cfg = dashboardMeterConfig,
  glitchStartMs: number = atmosphereConfig.glitchStartMs,
): MeterSchedule {
  const rand = mulberry32(cfg.seed);
  return {
    flush: randomSteps(rand, cfg.flushSteps, cfg.detectingUntilMs, glitchStartMs, 0, cfg.flushTargetPercent),
    drop: randomSteps(rand, cfg.dropSteps, glitchStartMs, cfg.lowReachedAtMs, cfg.flushTargetPercent, cfg.lowPercent),
  };
}

const defaultSchedule = buildMeterSchedule();

function valueAt(steps: Step[], t: number, before: number): number {
  let v = before;
  for (const s of steps) {
    if (t >= s.t) v = s.p;
    else break;
  }
  return v;
}

export function meterAt(
  elapsedMs: number,
  schedule: MeterSchedule = defaultSchedule,
  cfg = dashboardMeterConfig,
  glitchStartMs: number = atmosphereConfig.glitchStartMs,
  recoveryStartMs: number = atmosphereConfig.recoveryStartMs,
): MeterReading {
  const t = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  if (t < cfg.detectingUntilMs) return { state: "start", percent: null };
  if (t < glitchStartMs) {
    return { state: "detecting", percent: Math.round(valueAt(schedule.flush, t, 0)) };
  }
  if (t < recoveryStartMs) {
    return {
      state: "losing",
      percent: Math.round(valueAt(schedule.drop, t, cfg.flushTargetPercent)),
    };
  }
  if (t < cfg.stableAtMs) {
    const k = (t - recoveryStartMs) / (cfg.stableAtMs - recoveryStartMs);
    return { state: "recovering", percent: Math.round(cfg.lowPercent + (100 - cfg.lowPercent) * k) };
  }
  return { state: "stable", percent: 100 };
}