# Design Document

## Overview

The Anomaly_Meter is a pure, stateless rendering of `{ phase, elapsedMs }` from the atmosphere-sequence `Phase_State_Hook` (`usePhaseState()`) into a `Meter_State`, a label, a `Meter_Percentage`, and an accessible announcement. It owns no timer: every value it shows is recomputed on each render from the Elapsed_Time it is handed, and from `Opening_Config`.

Design goals, in priority order:

1. **One pure function, no local clock.** `meterStateForElapsed(elapsedMs, phase, config)` is the single entry point. Given the same `(elapsedMs, phase, config)` it always returns the same `{ state, label, percent }`, matching REQ-29.1 and letting pause/resume, tab-hide, and Skip_Intro all fall out of the existing atmosphere-sequence timer with no extra code here (REQ-29.3, REQ-29.4, REQ-26.6, REQ-26.7).
2. **The dial is reused, not redrawn.** `components/landing/AnomalyMeter.tsx`'s needle math (`percentToNeedleDeg`) and reading format (`formatReading`) move to a shared, percent-driven presentation; the landing page's own random-wander behaviour is untouched (REQ-29.7, REQ-30).
3. **Config is the only place numbers live.** Detecting/Flushing/Losing_Control/Recovering/Stable boundaries, the Flush_Schedule, the Drop_Schedule, the low point, and all labels live in `config/opening.config.ts`, read by both the meter and a Node-runnable check function used by a save hook (REQ-29.5, REQ-31).
4. **Fail toward Stable, not toward broken.** An invalid schedule or a non-increasing boundary logs once and degrades to a safe fallback (straight line, or the Stable end state) rather than rendering NaN or a frozen Detecting screen (REQ-24.6, REQ-29.6).
5. **One state change, one announcement.** The Live_Region only speaks when `Meter_State` changes, never on every percent tick, label flicker, or scramble frame (REQ-28).

## Architecture

```
components/dashboard/AnomalyMeterPanel.tsx   (new: dashboard-mounted meter; consumes usePhaseState())
 ├─ lib/anomalyMeterState.ts                 (new: pure meterStateForElapsed + schedule interpolation + validation)
 ├─ lib/anomalyMeter.ts                       (existing: percentToNeedleDeg, formatReading, clampPercent — reused unchanged)
 ├─ components/landing/AnomalyMeterDial.tsx  (new: dial SVG factored out of landing AnomalyMeter.tsx, driven by a `percent` prop)
 ├─ components/dashboard/ScanningBar.tsx      (new: Detecting-only sweep, reduced-motion static variant)
 ├─ lib/scrambleText.ts                       (existing, atmosphere-sequence spec: reused for reading + label scrambling in Losing_Control)
 ├─ lib/reducedMotion.ts                       (existing: useReducedMotionMode reused unchanged)
 ├─ lib/flashSafety.ts                         (existing: maxFlashesInAnyWindow reused to cap the label flicker rate)
 ├─ lib/phaseState.ts                          (existing, atmosphere-sequence spec: usePhaseState() is the only time source)
 └─ config/opening.config.ts                   (extended: anomalyMeterConfig)

scripts/check-anomaly-meter-schedule.ts        (new: Node script wrapping validateMeterSchedule(), run by the Meter_Check_Hook)
.kiro/hooks/meter-check.json                   (new: PostFileSave hook on config/opening.config.ts)
```

**Why a new `lib/anomalyMeterState.ts` instead of extending `lib/anomalyMeter.ts`.** `lib/anomalyMeter.ts` is the landing page's wander engine (`nextTarget`, `follow`, `jitterPercent`) — a different algorithm with a different purpose (idle animation vs. a scripted story). The dashboard meter needs a deterministic schedule lookup, not a random walk. Keeping them in separate modules means the landing page's behaviour (REQ-29.7) cannot regress when the dashboard meter's schedule logic changes, and vice versa. `percentToNeedleDeg`, `formatReading`, and `clampPercent` are genuinely shared (pure, percent-to-presentation) and are imported by both.

**Why the dial becomes `AnomalyMeterDial.tsx`.** REQ-30 requires reusing the built dial artwork and rotation math without duplicating the SVG markup. The existing `components/landing/AnomalyMeter.tsx` is refactored to extract its SVG body (needle, shadow, pivot, reading text) into `AnomalyMeterDial`, taking `percent: number` as a prop. The landing component keeps its wander `useEffect` and calls `<AnomalyMeterDial percent={shown} />`; the new dashboard panel computes `percent` from `meterStateForElapsed` and calls the same component. Neither caller changes the other's behaviour (REQ-30.3).

### Core pure function

```typescript
// lib/anomalyMeterState.ts
export type MeterState = "detecting" | "flushing" | "losing-control" | "recovering" | "stable";

export interface MeterReading {
  state: MeterState;
  /** null only in "detecting" (REQ-23.2). */
  percent: number | null;
  /** The true, unscrambled label — always what assistive tech receives (REQ-25.6, REQ-28.7). */
  label: string;
}

export function meterStateForElapsed(
  elapsedMs: number,
  phase: Phase,
  config: AnomalyMeterConfig,
  reduced: boolean,
): MeterReading {
  if (phase === "beige" || !isValidMeterConfig(config)) {
    return { state: "stable", percent: 100, label: config.labels.stable };
  }
  const { detectingEndMs, flushingEndMs, losingControlEndMs, recoveringEndMs } = config;

  if (elapsedMs < detectingEndMs) {
    return { state: "detecting", percent: null, label: config.labels.detecting };
  }
  if (elapsedMs < flushingEndMs) {
    return { state: "flushing", percent: percentFromSchedule(elapsedMs, config.flushSchedule), label: config.labels.flushing };
  }
  if (elapsedMs < losingControlEndMs) {
    const percent = elapsedMs < config.lowPointReachMs
      ? percentFromSchedule(elapsedMs, config.dropSchedule)
      : config.lowPointPercent;
    return {
      state: "losing-control",
      percent,
      label: reduced ? config.labels.losingControlReduced : flickerLabel(elapsedMs, config),
    };
  }
  if (elapsedMs < recoveringEndMs) {
    return { state: "recovering", percent: percentOnRecoveryCurve(elapsedMs, config), label: config.labels.recovering };
  }
  return { state: "stable", percent: 100, label: config.labels.stable };
}
```

`phase` is read only to catch the `beige`/Skip_Intro/already-completed shortcut (REQ-26.5, REQ-26.6, REQ-26.7) and the `preloader` shortcut is implied because `elapsedMs` is `0` before `warm` starts, which already falls into `detecting` (REQ-23.6) — no separate branch is needed. Every other branch depends on `elapsedMs` and `config` alone, which is what makes the function pure and makes "paused timer" and "resume" free: `usePhaseState()` simply reports a frozen or jumping `elapsedMs`, and `meterStateForElapsed` reacts the same way it would to any other input (REQ-29.1, REQ-29.3, REQ-29.4).

### Schedule interpolation (Flushing and Losing_Control climbs/drops)

```typescript
export interface SchedulePoint { atMs: number; percent: number }

/** Linear interpolation between the two schedule points bracketing `elapsedMs`. */
export function percentFromSchedule(elapsedMs: number, schedule: readonly SchedulePoint[]): number {
  if (elapsedMs <= schedule[0].atMs) return schedule[0].percent;
  for (let i = 1; i < schedule.length; i++) {
    if (elapsedMs <= schedule[i].atMs) {
      const a = schedule[i - 1];
      const b = schedule[i];
      const t = (elapsedMs - a.atMs) / (b.atMs - a.atMs);
      return a.percent + t * (b.percent - a.percent);
    }
  }
  return schedule[schedule.length - 1].percent;
}
```

The "uneven steps" and "erratic jumps" the requirements describe are a property of the *schedule data* (irregular spacing of `atMs` and `percent` between points), not of the interpolation function, which stays a single simple linear lookup. This keeps `percentFromSchedule` trivially testable (round-trips through its own control points) while `anomalyMeterConfig.flushSchedule` / `.dropSchedule` carry the hand-authored irregularity.

`percentOnRecoveryCurve` uses the same shape but as a two-point schedule `[{ atMs: recoveringStartMs, percent: lowPointPercent }, { atMs: recoveringEndMs, percent: 100 }]` — "smooth and continuous" (REQ-26.2) is exactly what linear interpolation between two points already guarantees, so no separate easing function is introduced.

### Config validation and fallback (REQ-24.6, REQ-29.6, REQ-31)

```typescript
// lib/anomalyMeterState.ts
export function isValidMeterConfig(config: AnomalyMeterConfig): boolean {
  const { detectingEndMs, flushingEndMs, losingControlEndMs, recoveringEndMs } = config;
  if (!(0 < detectingEndMs && detectingEndMs < flushingEndMs && flushingEndMs < losingControlEndMs && losingControlEndMs < recoveringEndMs)) {
    return false;
  }
  return true;
}

export interface ScheduleCheckFailure { rule: string; detail: string }

/** Used by both the Meter_Check_Hook and the component's own fallback decision. */
export function validateMeterSchedule(config: AnomalyMeterConfig, atmosphere: AtmosphereConfig): ScheduleCheckFailure[] {
  const failures: ScheduleCheckFailure[] = [];
  const last = config.flushSchedule[config.flushSchedule.length - 1];
  if (last.percent !== 60 || last.atMs !== atmosphere.phaseStarts.glitch) {
    failures.push({ rule: "flush-ends-at-60-on-glitch", detail: `got ${last.percent}% at ${last.atMs}ms` });
  }
  if (atmosphere.glitchDurationMs !== 10_000) {
    failures.push({ rule: "glitch-duration-10s", detail: `got ${atmosphere.glitchDurationMs}ms` });
  }
  if (config.lowPointPercent !== 18 || percentFromSchedule(config.lowPointReachMs, config.dropSchedule) !== 18) {
    failures.push({ rule: "low-point-18-at-20s", detail: "drop schedule does not reach 18% at the configured time" });
  }
  for (let i = 1; i < config.flushSchedule.length; i++) {
    if (config.flushSchedule[i].percent < config.flushSchedule[i - 1].percent) {
      failures.push({ rule: "flush-schedule-non-decreasing", detail: `drop between points ${i - 1} and ${i}` });
    }
  }
  return failures;
}
```

If `isValidMeterConfig` fails (boundaries not strictly increasing), `meterStateForElapsed` falls back to `stable` at every elapsed time (REQ-29.6) — the same branch that handles `phase === "beige"`. REQ-24.6's narrower fallback (a straight line from 0%@10s to 60%@glitch-start, used only when the *Flush_Schedule's last point* is wrong but the boundaries are otherwise fine) is handled one level down: `AnomalyMeterConfig` is built once at module load by `buildAnomalyMeterConfig()`, which runs `validateMeterSchedule` against the real `atmosphereConfig`, logs each failure with `console.error`, and — if the `flush-ends-at-60-on-glitch` rule failed — replaces `flushSchedule` with `[{ atMs: detectingEndMs, percent: 0 }, { atMs: atmosphere.phaseStarts.glitch, percent: 60 }]` before freezing the exported config. Components therefore only ever see an already-corrected `anomalyMeterConfig`.

`scripts/check-anomaly-meter-schedule.ts` is a thin CLI: import `anomalyMeterConfig`, `atmosphereConfig`, call `validateMeterSchedule`, print each `{ rule, detail }`, exit non-zero on any failure. `.kiro/hooks/meter-check.json` is a `PostFileSave` hook matching `config/opening.config.ts` that runs `npx tsx scripts/check-anomaly-meter-schedule.ts` (REQ-31.7).

### Label flicker (Losing_Control, full motion)

```typescript
export function flickerLabel(elapsedMs: number, config: AnomalyMeterConfig): string {
  const { labels, losingControlFlickerMs } = config;
  const tick = Math.floor((elapsedMs - config.flushingEndMs) / losingControlFlickerMs);
  return tick % 2 === 0 ? labels.flushing : labels.losingControlFailing;
}
```

`losingControlFlickerMs` in `anomalyMeterConfig` is constrained (by convention, enforced in `buildAnomalyMeterConfig`) to be `>= 400ms`, which keeps label changes to at most 2-3 per second — the same budget `lib/flashSafety.ts` already enforces for visual flashes (REQ-25.8, REQ-34). `flickerLabel` is deterministic in `elapsedMs`, so it needs no seed and stays a pure function like the rest of the module. Under reduced motion, `meterStateForElapsed` never calls it, using the fixed `labels.losingControlFailing` string for the whole state instead (REQ-25.9).

### Component layer

```typescript
// components/dashboard/AnomalyMeterPanel.tsx
export default function AnomalyMeterPanel() {
  const { phase, elapsedMs } = usePhaseState();
  const reduced = useReducedMotionMode();
  const reading = meterStateForElapsed(elapsedMs, phase, anomalyMeterConfig, reduced);
  const announced = useAnnouncedReading(reading); // see below

  const displayPercent = reading.percent;
  const displayLabel = reading.state === "losing-control" && !reduced
    ? scrambleText(reading.label, true, elapsedMs)
    : reading.label;
  const displayValue = displayPercent === null
    ? null
    : reading.state === "losing-control" && !reduced
      ? scrambleText(formatReading(displayPercent), true, elapsedMs)
      : formatReading(displayPercent);

  return (
    <div className="anomaly-meter-panel">
      <AnomalyMeterDial percent={displayPercent ?? 0} readingText={displayValue ?? "— —"} ariaHidden />
      {reading.state === "detecting" && <ScanningBar reduced={reduced} />}
      <span aria-hidden="true" className="anomaly-meter-label">{displayLabel}</span>
      <p className="sr-only" aria-live="polite">{announced}</p>
    </div>
  );
}
```

`scrambleText` and the real `reading.label`/`formatReading(displayPercent)` feeding the live region (via `announced`, not `displayLabel`/`displayValue`) is what satisfies REQ-25.6 (visible scrambling) together with REQ-28.7 (screen readers always get the true label) without two parallel implementations of scrambling.

### Live region announcement (REQ-28)

```typescript
// components/dashboard/AnomalyMeterPanel.tsx (co-located hook)
function useAnnouncedReading(reading: MeterReading): string {
  const lastState = useRef<MeterState | null>(null);
  const [announced, setAnnounced] = useState("");
  useEffect(() => {
    if (reading.state === lastState.current) return;
    lastState.current = reading.state;
    setAnnounced(
      reading.percent === null
        ? reading.label
        : `${reading.label}, ${formatReading(reading.percent)}`,
    );
  }, [reading.state]); // intentionally not reading.percent/.label
  return announced;
}
```

The effect's dependency array is keyed on `reading.state` alone: a percent change within the same state (every Flushing tick, every Losing_Control jump) or a label flicker/scramble frame does not re-run the effect, so the live region speaks exactly once per `Meter_State` transition (REQ-28.2, REQ-28.3, REQ-28.4). Because `reading.label` inside the effect is always the true, unscrambled label coming out of `meterStateForElapsed`, the announcement is correct even while the visible text is scrambled (REQ-28.7). Detecting's announcement omits the percent because `reading.percent` is `null` (REQ-28.5).

## Components and Interfaces

| Component / Module | Responsibility | Key exports |
|---|---|---|
| `lib/anomalyMeterState.ts` (new) | Pure state/label/percent derivation, schedule interpolation, config validation, the flicker function. No DOM, no timers. | `MeterState`, `MeterReading`, `meterStateForElapsed`, `percentFromSchedule`, `flickerLabel`, `isValidMeterConfig`, `validateMeterSchedule` |
| `lib/anomalyMeter.ts` (existing, unchanged) | Presentation-only helpers shared by landing and dashboard dials. | `percentToNeedleDeg`, `formatReading`, `clampPercent` |
| `components/landing/AnomalyMeterDial.tsx` (new) | The dial SVG (artwork `img`, needle, shadow, pivot, reading text), extracted from the current `AnomalyMeter.tsx`, driven purely by a `percent` prop. | `<AnomalyMeterDial percent readingText ariaHidden />` |
| `components/landing/AnomalyMeter.tsx` (modified) | Unchanged wander behaviour; now renders `<AnomalyMeterDial>` instead of inlining the SVG. | `AnomalyMeter` (landing page only) |
| `components/dashboard/AnomalyMeterPanel.tsx` (new) | Dashboard-mounted meter: reads `usePhaseState()`, computes the reading, renders the dial, the Scanning_Bar, the visible label, and the Live_Region. | `<AnomalyMeterPanel />` |
| `components/dashboard/ScanningBar.tsx` (new) | Detecting-only sweep; a static bar under `reduced`. | `<ScanningBar reduced />` |
| `scripts/check-anomaly-meter-schedule.ts` (new) | CLI wrapper around `validateMeterSchedule`, used by the save hook. | `main()` |
| `config/opening.config.ts` (extended) | Adds `anomalyMeterConfig` (boundaries, schedules, low point, labels, flicker interval) and `buildAnomalyMeterConfig`. | `anomalyMeterConfig` |

**Integration point consumed from the atmosphere-sequence spec:** `usePhaseState()` (`{ phase, elapsedMs }`) is the only external input; this spec adds nothing to that hook's contract and dispatches no events back into `phaseMachine.ts` (REQ-29.1, REQ-29.2).

## Data Models

```typescript
interface SchedulePoint { atMs: number; percent: number }

interface AnomalyMeterConfig {
  detectingEndMs: number;      // 10_000 (end of the "Start" row, 0-10 s)
  flushingEndMs: number;       // 15_000 (== atmosphereConfig.phaseStarts.glitch)
  losingControlEndMs: number;  // 25_000 (== atmosphereConfig.phaseStarts.recovery)
  recoveringEndMs: number;     // 30_000 (== atmosphereConfig.totalMs)
  lowPointPercent: number;     // 18
  lowPointReachMs: number;     // 20_000 (halfway through the 10 s glitch)
  losingControlFlickerMs: number; // e.g. 500
  flushSchedule: readonly SchedulePoint[];
  dropSchedule: readonly SchedulePoint[];
  labels: {
    detecting: string;
    flushing: string;
    losingControlFailing: string;
    losingControlReduced: string;
    recovering: string;
    stable: string;
  };
}

type MeterState = "detecting" | "flushing" | "losing-control" | "recovering" | "stable";

interface MeterReading {
  state: MeterState;
  percent: number | null;
  label: string;
}

interface ScheduleCheckFailure { rule: string; detail: string }
```

`AnomalyMeterConfig`'s boundary fields are deliberately independent numbers rather than references into `atmosphereConfig`, even though `flushingEndMs` and `losingControlEndMs` are *supposed* to equal `atmosphereConfig.phaseStarts.glitch`/`.recovery`. `buildAnomalyMeterConfig()` asserts that equality once at load (feeding `validateMeterSchedule`'s `flush-ends-at-60-on-glitch` rule) so a drift between the two configs is caught as a logged, correctable failure instead of silently compiling two sources of truth together.

## Error Handling

- **Non-increasing meter boundaries:** `isValidMeterConfig` returns `false`; `meterStateForElapsed` returns the `stable` reading for every `elapsedMs`, same branch as `phase === "beige"` (REQ-29.6).
- **Flush_Schedule's last point wrong (not 60%, or not at glitch start):** caught by `validateMeterSchedule` at module load inside `buildAnomalyMeterConfig`; logs via `console.error` once and substitutes the two-point straight-line fallback described above (REQ-24.6).
- **Drop_Schedule not reaching 18% at 20 s, or glitch duration not 10 s:** same load-time check, logged; these do not have a defined fallback transform (the dev spec does not specify one), so they surface as a logged `ScheduleCheckFailure` for the developer/hook to fix, while the meter still renders using whatever schedule it has (percent is clamped into `[0, 100]` by the shared `clampPercent`, so a bad schedule cannot render a nonsensical value, only an inaccurate one until fixed).
- **`usePhaseState()` reports an elapsed time before `detectingEndMs` because the opening hasn't started (`phase === "preloader"`):** falls through to the `detecting` branch naturally, no special-case needed (REQ-23.6).
- **Reduced motion while config is otherwise invalid:** the `stable`/fallback branches run before the `reduced` flag is consulted, so an invalid config degrades to Stable identically in both motion modes.

## Testing Strategy

**Unit tests** cover the fixed, finite facts: `anomalyMeterConfig`'s boundaries match the dev-spec table exactly (10 s/15 s/25 s/30 s, low point 18% at 20 s); the Flush_Schedule's first/last points are `0%@10s`/`60%@glitchStart`; the Drop_Schedule contains at least one adjacent rise; `ScanningBar` renders a static bar under `reduced`; the Live_Region DOM has `aria-live="polite"`; the dial `img`/needle/pivot are `aria-hidden`; `AnomalyMeterDial` renders the same SVG whether driven by the landing wander or the dashboard panel; `validateMeterSchedule` against the real, checked-in config returns no failures.

**Property tests** (minimum 100 iterations each, tagged `Feature: anomaly-meter, Property {n}: {title}`) cover the properties below, generating random elapsed times across `[0, 30_000]` ms, random valid and deliberately-invalid configs, and random schedule candidates.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: The reading is a pure, deterministic function of elapsed time, phase and config

For any elapsed time, phase, config and reduced-motion flag, calling `meterStateForElapsed` twice with the same four arguments returns two deeply-equal `MeterReading` values, and no call mutates its `config` argument or any module-level state.

**Validates: Requirements 29.1, 29.3, 29.4**

### Property 2: Meter percentage always lies within 0 and 100

For any elapsed time from 0 to 30 000 ms and any valid config, `meterStateForElapsed(...).percent` is either `null` (only while `state === "detecting"`) or a number between 0 and 100 inclusive.

**Validates: Requirements 23.2, 31.8**

### Property 3: Percentage is exactly 60 at the glitch start

For any valid config whose `flushSchedule` ends at `60%` at the configured glitch-start time, `meterStateForElapsed(glitchStartMs, "glitch", config, false).percent` equals exactly `60`.

**Validates: Requirements 24.4, 25.1, 31.8**

### Property 4: Flushing percentage never decreases as elapsed time increases

For any valid config and any two elapsed times `t1 <= t2` both within the Flushing range `[detectingEndMs, flushingEndMs)`, `meterStateForElapsed(t1, ...).percent <= meterStateForElapsed(t2, ...).percent`.

**Validates: Requirements 24.3, 31.8**

### Property 5: The percentage is held at exactly 18 from 20 s to the end of Losing_Control

For any valid config and any elapsed time `t` with `lowPointReachMs <= t < losingControlEndMs`, `meterStateForElapsed(t, "glitch", config, reduced).percent` equals exactly `18`, for both values of `reduced`.

**Validates: Requirements 25.4, 25.5, 25.9**

### Property 6: The percentage is held at exactly 100 from the Recovering end time onward

For any valid config and any elapsed time `t >= recoveringEndMs`, `meterStateForElapsed(t, phase, config, reduced).percent` equals exactly `100`, regardless of `phase` (as long as `phase` is not used to force an earlier state) and regardless of `reduced`.

**Validates: Requirements 26.3, 26.4**

### Property 7: Recovering percentage is monotonic and continuous between its endpoints

For any valid config and any two elapsed times `t1 <= t2` both within `[losingControlEndMs, recoveringEndMs)`, `percent(t1) <= percent(t2)`, `percent(losingControlEndMs) == lowPointPercent`, and for any `t1, t2` within that range, `|percent(t1) - percent(t2)|` is bounded by a constant times `|t1 - t2|` (no discontinuous jump).

**Validates: Requirements 26.2**

### Property 8: The label matches the Meter_State for every elapsed time

For any valid config and any elapsed time, the returned `label` is one of: `labels.detecting` when `state === "detecting"`, `labels.flushing` or `labels.losingControlFailing` when `state === "flushing"` or (full motion) `"losing-control"`, `labels.losingControlReduced` when `state === "losing-control"` and `reduced`, `labels.recovering` when `state === "recovering"`, or `labels.stable` when `state === "stable"`.

**Validates: Requirements 23.1, 24.1, 25.2, 25.9, 26.1, 26.3**

### Property 9: Label flicker during Losing_Control changes no more than 3 times per second

For any valid config and any 1-second window of elapsed time fully inside the full-motion Losing_Control range, the number of distinct label changes produced by sampling `flickerLabel` across that window is at most 3.

**Validates: Requirements 25.8, 34**

### Property 10: Reduced motion in Losing_Control removes flicker, jumps and scrambling

For any valid config and any two elapsed times `t1, t2` both within `[flushingEndMs, lowPointReachMs)`, `meterStateForElapsed(t1, "glitch", config, true).label === meterStateForElapsed(t2, "glitch", config, true).label`, and the reduced-motion percent at any `t` in that range equals `60` for `t < lowPointReachMs` and `18` from `lowPointReachMs` onward (a step function, not the Drop_Schedule).

**Validates: Requirements 25.9**

### Property 11: An invalid configuration always yields the Stable reading

For any config whose boundary times are not strictly increasing (`detectingEndMs < flushingEndMs < losingControlEndMs < recoveringEndMs` violated in any way), `meterStateForElapsed` returns `{ state: "stable", percent: 100, label: labels.stable }` for every elapsed time from 0 to 30 000 ms.

**Validates: Requirements 29.6**

### Property 12: Beige phase always yields the Stable reading regardless of elapsed time

For any elapsed time (including one that would otherwise map to Detecting or Flushing) and any valid config, `meterStateForElapsed(elapsedMs, "beige", config, reduced)` returns the Stable reading.

**Validates: Requirements 26.5, 26.6, 26.7**

### Property 13: Schedule validation correctly flags and clears a bad Flush_Schedule end point

For any generated `flushSchedule` whose last point is not `{ atMs: glitchStartMs, percent: 60 }`, `validateMeterSchedule` reports the `flush-ends-at-60-on-glitch` failure; for any `flushSchedule` whose last point is exactly `{ atMs: glitchStartMs, percent: 60 }` and whose points are otherwise non-decreasing, `validateMeterSchedule` reports no failure for that rule.

**Validates: Requirements 24.5, 24.6, 31.2**

### Property 14: Schedule validation correctly flags any decreasing step in the Flush_Schedule

For any generated `flushSchedule` containing at least one pair of adjacent points where the later point's percent is lower than the earlier point's, `validateMeterSchedule` reports the `flush-schedule-non-decreasing` failure; for any schedule whose points are non-decreasing throughout, it does not.

**Validates: Requirements 31.6**

### Property 15: The live region announces exactly once per Meter_State transition

For any sequence of elapsed-time samples fed through `meterStateForElapsed` in increasing order, the number of times `useAnnouncedReading`'s effect fires equals the number of indices where `state` differs from the previous sample's `state`, and each announcement's text is built from that sample's true (unscrambled) `label` and `percent` — never from an intermediate percent or label value sampled between state changes.

**Validates: Requirements 28.2, 28.3, 28.4, 28.7**

### Property 16: Detecting announcements never include a percentage

For any elapsed time within `[0, detectingEndMs)`, the announced text produced for that reading contains no numeric percentage.

**Validates: Requirements 28.5**

### Property 17: Scrambled display never changes the announced or assistive-tech label

For any elapsed time within Losing_Control and any scramble seed, the visually scrambled label/reading differs only in its `aria-hidden` presentation; the value passed to the Live_Region and to any accessible-name text is always the true `label`/`formatReading(percent)` pair returned by `meterStateForElapsed`, unscrambled.

**Validates: Requirements 25.6, 28.7**
