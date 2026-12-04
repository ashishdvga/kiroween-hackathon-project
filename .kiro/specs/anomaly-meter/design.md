# Design Document

## Overview

The Anomaly_Meter is the bottom-right panel of the dashboard. It tells the story of the 30 s opening: a label and a percentage that start empty, climb to 60%, collapse to 18% during the glitch, then recover to 100%. It is a pure rendering of `atm.elapsedMs`, the single value that `useAtmosphere` in `components/dashboard/hooks.ts` already produces for the whole dashboard. It owns no timer.

This document describes the code as it actually ships today. An earlier version of this design described a larger architecture that was never built: `lib/anomalyMeterState.ts` (`meterStateForElapsed`, `percentFromSchedule`, `flickerLabel`, `isValidMeterConfig`, `validateMeterSchedule`), `components/dashboard/AnomalyMeterPanel.tsx` with a `useAnnouncedReading` hook, `components/dashboard/ScanningBar.tsx`, an extracted `components/landing/AnomalyMeterDial.tsx`, an `anomalyMeterConfig` / `buildAnomalyMeterConfig()` in `config/opening.config.ts`, `scripts/check-anomaly-meter-schedule.ts`, and a `.kiro/hooks/meter-check.json` save hook. None of those files or names exist in the repository. The real implementation is smaller. The sections below describe it, and "Known gaps and not built" lists every item from the old design that has no shipped equivalent.

The shipped design goals, in priority order:

1. **The reading is a pure function of elapsed time.** `meterAt(elapsedMs, schedule, cfg, glitchStartMs, recoveryStartMs)` in `lib/meter.ts` returns `{ state, percent }`. It reads no clock and no phase. Pause on a hidden tab, resume, and the collapse to the finished state under Calm mode all come from `useAtmosphere`, with no code in the meter.
2. **The step schedule is generated once, from a seed.** `buildMeterSchedule` uses a seeded `mulberry32` generator and `dashboardMeterConfig.seed`, so the "random-looking" steps are identical on every load and testable.
3. **The 60% at glitch start is true by construction.** The `losing` branch of `meterAt` starts from `flushTargetPercent` and the glitch start is the same `glitchStartMs` that bounds the flush, so the reading at the glitch start is 60 whatever the seed. The last point that `randomSteps` produces is also forced to exactly `(glitchStartMs, flushTargetPercent)`.
4. **Numbers live in config, labels live in content.** Timings, percentages and step counts are in `dashboardMeterConfig` in `config/opening.config.ts`. The label strings are in `content/settings.json` under `dashboard.meter`.
5. **Scrambling is shared, not meter-specific.** The label and the percentage go through the same `ScrambleText` component as the rest of the dashboard, switched on by the `glitch` flag.
6. **A bar, not a dial.** The dashboard meter is a CSS bar (`.d-meter-track` / `.d-meter-fill`) that matches the Figma dashboard frame. It does not use the landing page's analog dial.

This spec covers REQ-23 to REQ-31. REQ-29 to REQ-31 are not in the dev spec; they were added in `requirements.md`.

## Architecture

This is the real file layout. There is no `AnomalyMeterPanel.tsx`, `ScanningBar.tsx`, `AnomalyMeterDial.tsx` or `lib/anomalyMeterState.ts`.

```
components/dashboard/
 ├─ DashboardShell.tsx   (calls useAtmosphere; derives glitch = atm.phase === "glitch";
 │                         renders <MeterPanel elapsedMs={atm.elapsedMs} scramble={glitch} /> in .d-area-meter)
 ├─ Hud.tsx              (MeterPanel and the METER_LABEL record, next to Controls, ClockPanel, LiveReadouts)
 └─ ScrambleText.tsx     (wraps useScrambled; the true text stays available to screen readers)

lib/meter.ts             (pure: MeterState, MeterReading, MeterSchedule, buildMeterSchedule, meterAt)
config/opening.config.ts (dashboardMeterConfig, atmosphereConfig)
content/settings.json    (dashboard.meter: detecting, flushing, failing, restoring, flushed; dashboard.unavailable)
app/dashboard.css        (.d-meter, .d-meter-row, .d-meter-label, .d-meter-pct, .d-meter-track,
                           .d-meter-fill, .d-meter-segments; --d-meter-label and --d-meter-pct per phase)

lib/anomalyMeter.ts      (landing page only: percentToNeedleDeg, formatReading, clampPercent. Not used by the dashboard meter.)
components/landing/AnomalyMeter.tsx (landing page only: the analog dial and its random wander. Unrelated to this meter.)
```

**Why `lib/meter.ts` and not `lib/anomalyMeter.ts`.** `lib/anomalyMeter.ts` is the landing page's wander engine and is covered by `lib/__tests__/anomalyMeter.property.test.ts`. The dashboard meter shares no code with it. The two features have different algorithms (a scripted story against a random walk) and different visuals (a bar against a dial), and they were never unified.

**State names.** The `MeterState` names match the row names of the table in `docs/Ōma Gate Archive — Animation flow map.md`. They differ from the names used in `requirements.md`, and the names in the old design (`"detecting" | "flushing" | "losing-control" | ...`) are stale.

| `MeterState` in code | Requirements name | Time | Label key in `dashboard.meter` | Label text | Percentage |
| --- | --- | --- | --- | --- | --- |
| `start` | Detecting | 0 to 10 s | `detecting` | "System warming up" | `null`, shown as `dashboard.unavailable` |
| `detecting` | Flushing | 10 to 15 s | `flushing` | "Anomalies detected..." | 0 up to 60 in 3 uneven steps, exactly 60 at 15 s |
| `losing` | Losing_Control | 15 to 25 s | `failing` | "Text Scrambling" | 60 down to 18 in 3 uneven steps by 20 s, then held at 18 |
| `recovering` | Recovering | 25 to 30 s | `restoring` | "Restoring…" | Linear from 18 to 100 |
| `stable` | Stable | 30 s onward | `flushed` | "Anomalies flushed" | 100 |

These timings match the animation flow map table exactly and are read from `atmosphereConfig` (`glitchStartMs` 15 000, `recoveryStartMs` 25 000) and `dashboardMeterConfig`.

### Config: `dashboardMeterConfig` (real block in `config/opening.config.ts`)

```typescript
export const dashboardMeterConfig = {
  detectingUntilMs: 10_000,   // end of the "start" row; no percentage before this
  flushTargetPercent: 60,     // exact value at atmosphereConfig.glitchStartMs
  lowPercent: 18,
  lowReachedAtMs: 20_000,     // halfway through the 10 s glitch
  stableAtMs: 30_000,
  flushSteps: 3,              // irregular steps while flushing
  dropSteps: 3,               // irregular drops while losing control
  seed: 4242,                 // same schedule on every load
} as const;
```

This is a flatter shape than the old design's `AnomalyMeterConfig`. There are no `flushSchedule` / `dropSchedule` arrays of hand-written points and no `labels` object. The step points are derived from `seed` and the step counts by `buildMeterSchedule`.

### Pure logic: `lib/meter.ts`

```typescript
export type MeterState = "start" | "detecting" | "losing" | "recovering" | "stable";

export interface MeterReading {
  state: MeterState;
  /** Integer 0-100, or null while in "start" (no number is shown). */
  percent: number | null;
}

interface Step { t: number; p: number }

export interface MeterSchedule { flush: Step[]; drop: Step[] }

/** Sorted random times in (from, to], the last one exactly `to`, with random positive weights. */
function randomSteps(rand, count, from, to, startP, endP): Step[] {
  const times = Array.from({ length: count - 1 }, () => from + rand() * (to - from)).sort((a, b) => a - b);
  times.push(to);
  const weights = times.map(() => 0.3 + rand());
  const total = weights.reduce((a, b) => a + b, 0);
  const steps: Step[] = [];
  let p = startP;
  for (let i = 0; i < times.length; i++) {
    p += ((endP - startP) * weights[i]) / total;
    steps.push({ t: times[i], p: i === times.length - 1 ? endP : p });  // last point forced to endP
  }
  return steps;
}

export function buildMeterSchedule(cfg = dashboardMeterConfig, glitchStartMs = atmosphereConfig.glitchStartMs): MeterSchedule {
  const rand = mulberry32(cfg.seed);
  return {
    flush: randomSteps(rand, cfg.flushSteps, cfg.detectingUntilMs, glitchStartMs, 0, cfg.flushTargetPercent),
    drop: randomSteps(rand, cfg.dropSteps, glitchStartMs, cfg.lowReachedAtMs, cfg.flushTargetPercent, cfg.lowPercent),
  };
}

const defaultSchedule = buildMeterSchedule();   // built once at module load

/** Holds the last step whose time has passed; a step function, not an interpolation. */
function valueAt(steps: Step[], t: number, before: number): number { /* ... */ }

export function meterAt(elapsedMs, schedule = defaultSchedule, cfg = dashboardMeterConfig,
                        glitchStartMs = atmosphereConfig.glitchStartMs,
                        recoveryStartMs = atmosphereConfig.recoveryStartMs): MeterReading {
  const t = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  if (t < cfg.detectingUntilMs) return { state: "start", percent: null };
  if (t < glitchStartMs)        return { state: "detecting", percent: Math.round(valueAt(schedule.flush, t, 0)) };
  if (t < recoveryStartMs)      return { state: "losing", percent: Math.round(valueAt(schedule.drop, t, cfg.flushTargetPercent)) };
  if (t < cfg.stableAtMs) {
    const k = (t - recoveryStartMs) / (cfg.stableAtMs - recoveryStartMs);
    return { state: "recovering", percent: Math.round(cfg.lowPercent + (100 - cfg.lowPercent) * k) };
  }
  return { state: "stable", percent: 100 };
}
```

Properties of this design that hold in the shipped code:

- **Steps hold, they do not interpolate.** While flushing or losing control, the percentage jumps to each step's value when that step's time passes and holds until the next. This is what makes the flush "small uneven steps" and the drop "erratic jumps". Only the recovery is a continuous (linear, then rounded) climb.
- **The flush is non-decreasing.** `randomSteps` adds positive weights, so each flush step is at or above the one before.
- **The drop is monotone, not erratic in direction.** The drop weights are also positive and the target is below the start, so every drop step goes down. The old design (REQ-25.3) asked for at least one rise between two points. The shipped schedule never rises.
- **The exact anchors.** `meterAt(glitchStartMs)` is exactly 60. The last flush step has `t = glitchStartMs`, so `valueAt` never reaches it while `t < glitchStartMs`: the flush's visible values stop at its second-to-last step, below 60. At `glitchStartMs` the state is already `losing`, and `valueAt` returns its `before` value, `flushTargetPercent`, because every drop step falls after `glitchStartMs`. So the percentage reads exactly 60 from the glitch start, by way of the drop's starting value. The forced last flush point therefore matters for the schedule's shape rather than for what is displayed. `meterAt(lowReachedAtMs)` is exactly 18, and it stays 18 until `recoveryStartMs`. `meterAt(stableAtMs)` and later is exactly 100.
- **Input is clamped.** A negative or non-finite `elapsedMs` is treated as 0, which gives the `start` state.

### Component: `MeterPanel` in `components/dashboard/Hud.tsx`

```tsx
const METER_LABEL: Record<MeterState, keyof typeof d.meter> = {
  start: "detecting",
  detecting: "flushing",
  losing: "failing",
  recovering: "restoring",
  stable: "flushed",
};

export function MeterPanel({ elapsedMs, scramble }: { elapsedMs: number; scramble: boolean }) {
  const reading = meterAt(elapsedMs);
  const label = d.meter[METER_LABEL[reading.state]];
  const pct = reading.percent;
  return (
    <div className="d-panel d-meter">
      <div className="d-meter-row">
        <span className="d-meter-label"><ScrambleText text={label} active={scramble} /></span>
        <span className="d-meter-pct tabular">
          <ScrambleText text={pct === null ? d.unavailable : `${pct}%`} active={scramble} />
        </span>
      </div>
      <div className="d-meter-track" aria-hidden="true">
        <div className="d-meter-fill" style={{ width: `${pct ?? 0}%` }} />
        <div className="d-meter-segments" />
      </div>
      {/* One announcement per state change, not per digit (REQ-28). */}
      <span className="sr-only" role="status" aria-live="polite">{label}</span>
    </div>
  );
}
```

- **Mounting.** `DashboardShell` renders `<MeterPanel elapsedMs={atm.elapsedMs} scramble={glitch} />` inside `.d-area-side > .d-area-meter`, below the instruction prompt. The panel is stateless and has no hooks.
- **Re-render rate.** `useAtmosphere` ticks every 100 ms until `totalMs`, so `MeterPanel` re-renders about ten times a second during the opening. This is fine: the render is a table lookup and a few strings.
- **The bar.** The fill is `width: {pct ?? 0}%`. `.d-meter-fill` has `transition: width 0.35s steps(6, end)`, which gives the bar a stepped, segment-by-segment feel. Under `prefers-reduced-motion: reduce` the transition is `none`. `.d-meter-segments` overlays a repeating tick pattern.
- **Detecting (`start`).** There is no percentage and no scanning bar. The text slot shows `dashboard.unavailable`, so the layout does not shift when the first number appears, and the fill is 0% wide.
- **Tabular figures.** The percentage span has the shared `tabular` class. The panel has a fixed width in CSS (448 px desktop, 446 px tablet, 100% mobile), and the label and the percentage sit on opposite ends of a flex row with `justify-content: space-between`, so changing digits do not move the label.
- **Colours.** `--d-meter-label` and `--d-meter-pct` are per-phase custom properties, so a phase change is one class change on `.dash`.

### Scrambling and the `glitch` flag

`DashboardShell` sets `const glitch = atm.phase === "glitch"` and passes it as `scramble`. `phaseForElapsed` makes the glitch phase exactly `[glitchStartMs, recoveryStartMs)`, which is the same window in which `meterAt` returns `losing`. So `scramble` is true only while the meter is in `losing`, and the label and percentage scramble then and never otherwise. The scrambling is not gated on the meter state inside `MeterPanel`; it relies on this coincidence. If the glitch window and the `losing` window were ever configured differently, the scrambling would follow the phase, not the meter state.

`ScrambleText` renders, while `active`, a scrambled `aria-hidden` span plus an `sr-only` span holding the true text. Outside the glitch it renders the plain text.

Calm mode and reduced motion call `useAtmosphere(state, true)`, which returns `{ phase: "beige", elapsedMs: totalMs }`. `meterAt(30_000)` is `stable` at 100, so under Calm mode the meter shows "Anomalies flushed" at 100% from the first frame and nothing scrambles. The same happens on a reload after the opening has run.

### Screen-reader announcement: investigated

The old design (Property 15) required the live region to speak once per `Meter_State` change and not on every percent tick. The shipped code has no `useAnnouncedReading` hook, so this was checked directly.

- **What is inside the live region.** The `<span className="sr-only" role="status" aria-live="polite">` contains only `{label}`. It never contains the percentage and never contains a `ScrambleText` output.
- **What changes within a state.** `label` is looked up from `METER_LABEL[reading.state]`, so it is the same string for every render while the state is unchanged. Percent ticks (about ten renders a second) re-render `MeterPanel`, but React leaves the live region's text node untouched when the string is identical, and a live region only announces when its content actually changes.
- **Scrambling.** The scrambled text is in `ScrambleText`'s `aria-hidden` span, in the label and percentage rows, outside the live region. The live region's own text is the true label, so it never announces scrambled characters.
- **Result.** There is no re-announcement on every tick. The live region announces once per `MeterState` change, which is the behaviour Property 15 asked for. No de-duplication hook is needed, and none was added.

Two minor differences from the requirements remain (both are listed under Known gaps): the announcement contains the label but not the percentage (REQ-28.2), and a live region that is already present with its text on first render is typically not announced by screen readers, so the opening state "System warming up" (or "Anomalies flushed" under Calm mode) may not be spoken at all.

## Components and Interfaces

| Component / Module | Responsibility | Key exports |
|---|---|---|
| `lib/meter.ts` | Pure reading derivation from elapsed time; seeded step schedule. No DOM, no timers. | `MeterState`, `MeterReading`, `MeterSchedule`, `buildMeterSchedule`, `meterAt` |
| `config/opening.config.ts` | Meter timings, percentages, step counts, seed. | `dashboardMeterConfig`, `atmosphereConfig` |
| `content/settings.json` | Label strings under `dashboard.meter`, and `dashboard.unavailable`. | |
| `components/dashboard/Hud.tsx` | Maps state to label, renders the bar, the text, and the live region. | `MeterPanel` |
| `components/dashboard/ScrambleText.tsx` | Shared scrambled display with true text for assistive technology. | `ScrambleText` (default) |
| `components/dashboard/DashboardShell.tsx` | Supplies `elapsedMs` and `scramble`. | |

**Integration with the atmosphere-sequence spec.** The meter consumes `atm.elapsedMs` and the `glitch` boolean from `DashboardShell`. It does not use a `usePhaseState()` hook (that hook was never built; see the atmosphere-sequence spec). The meter never dispatches anything back.

## Data Models

```typescript
interface MeterReading { state: MeterState; percent: number | null }
interface Step { t: number; p: number }                 // module-private
interface MeterSchedule { flush: Step[]; drop: Step[] } // exported, returned by buildMeterSchedule
```

There is no `SchedulePoint`, `AnomalyMeterConfig`, `ScheduleCheckFailure` or `labels` object type.

## Error Handling

- **Non-finite or negative elapsed time.** `meterAt` clamps to 0 and returns the `start` state.
- **Elapsed time past the end.** Any `t >= stableAtMs` returns `stable` at 100.
- **Mismatched config.** `buildMeterSchedule` and `meterAt` do no validation. If `dashboardMeterConfig` and `atmosphereConfig` were edited out of step (for example `lowReachedAtMs` at or before `glitchStartMs`), the meter would produce an odd but finite schedule, with no log and no fallback. See Known gaps.
- **Missing label.** The labels come from `content/settings.json`, which is typed and read at build time. There is no runtime fallback for a missing key.

## Testing Strategy

Coverage today is inline, in `lib/__tests__/dashboard.property.test.ts`, in the `describe("meter")` block:

- `meterAt(0).percent` is `null`.
- `meterAt(glitchStartMs).percent` is exactly `flushTargetPercent`.
- A fast-check property: for random `t` and `d`, the flush percentage never decreases while flushing (`meterAt(later) >= meterAt(t)`, with `later` kept below `glitchStartMs`).
- `meterAt(lowReachedAtMs).percent` is `lowPercent`, `meterAt(recoveryStartMs - 1).percent` is `lowPercent`, `meterAt(stableAtMs).percent` is 100, and `meterAt(500_000).state` is `stable`.

`lib/__tests__/anomalyMeter.property.test.ts` tests the landing page's wander meter, a different feature, and says nothing about the dashboard meter.

There are no dedicated test files for `meterAt` or `buildMeterSchedule`, no test for the `METER_LABEL` mapping, no rendered-component test for `MeterPanel`, and no test that the live region does not change within a state (the behaviour above was checked by reading the code).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system, essentially a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The seventeen properties in the earlier design were written for `meterStateForElapsed`, `validateMeterSchedule`, `flickerLabel` and `useAnnouncedReading`, none of which exist. The properties below are the ones that apply to the shipped `lib/meter.ts` and `MeterPanel`. Properties 1 to 4 have partial inline coverage today; the rest have none.

### Property 1: The reading is a pure function of elapsed time

For any elapsed time and the default schedule, two calls to `meterAt` with the same arguments return deeply equal readings, and no call mutates the schedule.

**Validates: Requirements 29.1, 29.2**

### Property 2: The percentage is null only before 10 s and otherwise within 0 to 100

For any elapsed time, `meterAt(t).percent` is `null` exactly when `t < detectingUntilMs` (the `start` state), and otherwise an integer from 0 to 100 inclusive.

**Validates: Requirements 23.1, 23.2, 31.8**

### Property 3: Flushing is non-decreasing and ends at exactly 60 at the glitch start

For any seed and any two elapsed times `t1 <= t2` inside `[detectingUntilMs, glitchStartMs)`, `meterAt(t1).percent <= meterAt(t2).percent`, and `meterAt(glitchStartMs).percent` equals `flushTargetPercent`.

**Validates: Requirements 24.2, 24.3, 24.4, 24.5**

### Property 4: The losing-control drop reaches 18 by 20 s and holds until recovery

For any seed and any elapsed time `t` with `lowReachedAtMs <= t < recoveryStartMs`, `meterAt(t).percent` equals `lowPercent`; for `t` inside `[glitchStartMs, lowReachedAtMs)` the percentage is between `lowPercent` and `flushTargetPercent` inclusive and non-increasing.

**Validates: Requirements 25.1, 25.3, 25.4, 25.5**

### Property 5: Recovery is monotonic, starts at 18 and ends at 100

For any two elapsed times `t1 <= t2` inside `[recoveryStartMs, stableAtMs)`, `meterAt(t1).percent <= meterAt(t2).percent`, `meterAt(recoveryStartMs).percent` equals `lowPercent`, and for any `t >= stableAtMs` the reading is `{ state: "stable", percent: 100 }`.

**Validates: Requirements 26.1, 26.2, 26.3, 26.4**

### Property 6: Every state maps to a defined label

For any elapsed time, `METER_LABEL[meterAt(t).state]` is a key of `dashboard.meter`, and `d.meter[...]` is a non-empty string.

**Validates: Requirements 23.1, 24.1, 25.2, 26.1, 26.3, 26.8**

### Property 7: The schedule is deterministic in the seed and always ends on its targets

For any seed and step counts of at least 1, `buildMeterSchedule` called twice returns deeply equal schedules; the last flush step is exactly `(glitchStartMs, flushTargetPercent)`; the last drop step is exactly `(lowReachedAtMs, lowPercent)`.

**Validates: Requirements 24.4, 24.5, 25.4, 25.7, 29.5**

### Property 8: Non-finite or negative input is treated as zero

For any negative number, `NaN` or infinite elapsed time, `meterAt` returns the same reading as `meterAt(0)`.

**Validates: Requirements 23.6, 29.1**

### Property 9: The live region text depends only on the meter state

For any two elapsed times that produce the same `MeterState`, the text inside the `role="status"` element of `MeterPanel` is identical, with `scramble` either true or false.

**Validates: Requirements 28.2, 28.3, 28.4, 28.7**

## Known gaps and not built

Items from the old design that have no shipped equivalent, and the differences between the shipped code and `requirements.md`.

- **No schedule validation and no save-time hook.** `validateMeterSchedule`, `isValidMeterConfig`, `buildAnomalyMeterConfig()`, `scripts/check-anomaly-meter-schedule.ts` and `.kiro/hooks/meter-check.json` were never built, and there is no `check:meter` script. The "exactly 60% at glitch start" invariant holds structurally: the `losing` branch starts from `flushTargetPercent` and `randomSteps` forces its last point to the target, so it cannot drift by itself. What nothing guards is a config edit that makes `dashboardMeterConfig` incompatible with `atmosphereConfig` (for example a `lowReachedAtMs` outside the glitch window, a `stableAtMs` that no longer equals `atmosphereConfig.totalMs`, or a `detectingUntilMs` that no longer equals `darkStartMs`). There is no log, no fallback and no check on save for any of these. REQ-24.6, REQ-29.6 and REQ-31 are not met.
- **The dial was never unified with the bar.** The landing page keeps its analog dial (`components/landing/AnomalyMeter.tsx`, `public/images/anomaly-meter.svg`) with its own random wander. The dashboard has a separate bar meter that matches the Figma dashboard frame. The two never shared a component. The dashboard meter does not use `percentToNeedleDeg`, `formatReading` or `clampPercent` from `lib/anomalyMeter.ts`. REQ-30 cannot be met as written, and REQ-28.6 (hide the dial artwork and needle) has nothing to apply to; the bar is `aria-hidden`.
- **`AnomalyMeterDial` was never extracted.** `components/landing/AnomalyMeter.tsx` was not refactored. It is unchanged and landing-only.
- **No scanning bar.** There is no `ScanningBar`. The Detecting (`start`) state shows `dashboard.unavailable` in place of the number and an empty bar. REQ-23.3 and REQ-23.4 are not met.
- **No label flicker.** The `losing` state shows the single label "Text Scrambling" (scrambled by `ScrambleText`), not a flicker between "Anomalies detected..." and "Text Scrambling". REQ-25.2 is not met as written. REQ-25.8 (at most 3 label changes a second) holds trivially, because the label never changes within a state.
- **The drop never rises.** `randomSteps` uses positive weights, so every drop step is lower than the one before. REQ-25.3's "at least one rise" is not met.
- **No reduced-motion variants of the story.** Calm mode and reduced motion skip the whole opening and show the finished state, so there is no reduced-motion Losing_Control and no 400 ms fade between 18% and 100% (REQ-25.9, REQ-26.9). The only meter-specific reduced-motion rule is `.d-meter-fill { transition: none }`.
- **Announcement text omits the percentage.** The live region contains only the label. REQ-28.2 asks for the label and the percentage on each state change, and REQ-28.5 asks for no percentage in Detecting; the shipped code satisfies the second and not the first.
- **Re-announcement on every tick: not a problem.** See "Screen-reader announcement: investigated". The live region's text is constant within a state, so it speaks once per state change. No fix is needed.
- **First-render announcement.** The live region is present with its text on mount, so an assistive technology may not announce the first state, and under Calm mode or after a reload may not announce "Anomalies flushed". Not fixed.
- **`role="status"` and `aria-live="polite"` together.** `role="status"` already implies a polite live region, so the explicit attribute is redundant. It is harmless.
- **A few literals remain in `lib/meter.ts`.** The weight floor `0.3` and the final percentage `100` are literals, not config. The label strings live in `content/settings.json`, not in `opening.config.ts`.
- **Scrambling relies on `glitch` and `losing` coinciding.** `MeterPanel` does not check its own state before scrambling; it trusts `scramble`. This is correct with the current timings (see "Scrambling and the glitch flag").
- **Contrast of the meter text** (`--d-meter-label`, `--d-meter-pct`) against the panel in both palettes was not measured as part of this reconciliation.
- **Test coverage is inline only.** See Testing Strategy. The Properties above that have no coverage are open work in `tasks.md`.
