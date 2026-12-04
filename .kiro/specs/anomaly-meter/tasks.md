# Implementation Plan: Anomaly Meter

## Overview

The dashboard Anomaly_Meter (REQ-23 to REQ-31) is already built and shipped, in a much smaller form than the original plan. The logic is one pure module, `lib/meter.ts` (`MeterState`, `meterAt`, `buildMeterSchedule`), which generates a seeded step schedule once at module load. The UI is `MeterPanel` in `components/dashboard/Hud.tsx`, a CSS bar with a label, a percentage and a live region. `components/dashboard/DashboardShell.tsx` passes it `atm.elapsedMs` and the `glitch` flag. Timings are in `dashboardMeterConfig` in `config/opening.config.ts`; labels are in `content/settings.json` under `dashboard.meter`.

An earlier version of this file planned an architecture that was never built: `lib/anomalyMeterState.ts` with `meterStateForElapsed`, `percentFromSchedule`, `flickerLabel`, `isValidMeterConfig` and `validateMeterSchedule`; `components/dashboard/AnomalyMeterPanel.tsx` with `useAnnouncedReading`; `components/dashboard/ScanningBar.tsx`; an extracted `components/landing/AnomalyMeterDial.tsx`; `anomalyMeterConfig` and `buildAnomalyMeterConfig()`; `scripts/check-anomaly-meter-schedule.ts`; and `.kiro/hooks/meter-check.json`. A search of the repository outside `.kiro/` finds none of those names. Every task below that matches shipped behaviour is marked `[x]` with a note on what was built instead. A `[x]` on a task labelled **Superseded** means the task is closed: its planned work was never built and will not be, and it must not be implemented. Each superseded task names what replaced it.

Only the tasks under "Open work" are real gaps. They are described under "Known gaps and not built" in `design.md`. The live-region re-announcement question was investigated and is not a gap: the live region's text is constant within a state, so it speaks once per state change.

The meter state names in code (`start`, `detecting`, `losing`, `recovering`, `stable`) match the animation flow map table, not the requirements names (Detecting, Flushing, Losing_Control, Recovering, Stable). `design.md` has the mapping table.

Requirement citations use the form `REQ-24.3`: the criterion number in `requirements.md`, which follows `docs/dev-spec.md`.

## Tasks

### Completed work (historical, no action needed)

- [x] 1. Add meter configuration
  - [x] 1.1 Add the meter timings to `config/opening.config.ts`
    - Built: `dashboardMeterConfig` with `detectingUntilMs` (10 000), `flushTargetPercent` (60), `lowPercent` (18), `lowReachedAtMs` (20 000), `stableAtMs` (30 000), `flushSteps` (3), `dropSteps` (3) and `seed` (4242). Glitch start and recovery start are read from `atmosphereConfig` (`glitchStartMs` 15 000, `recoveryStartMs` 25 000).
    - **Superseded in part:** the planned `SchedulePoint` / `AnomalyMeterConfig` types, the hand-written `flushSchedule` and `dropSchedule` arrays, `losingControlFlickerMs` and the `labels` object were not built. The step points come from the seed and the step counts. The labels are in `content/settings.json` under `dashboard.meter` (`detecting`, `flushing`, `failing`, `restoring`, `flushed`).
    - _Requirements: REQ-23.5, REQ-24.5, REQ-25.7, REQ-26.8, REQ-29.5_

- [x] 2. Implement the pure meter logic
  - [x] 2.1 Create the pure meter module
    - Built in `lib/meter.ts` (not `lib/anomalyMeterState.ts`): `MeterState` (`start | detecting | losing | recovering | stable`), `MeterReading`, `MeterSchedule`, `buildMeterSchedule(cfg, glitchStartMs)` (seeded `mulberry32`, `randomSteps`) and `meterAt(elapsedMs, schedule, cfg, glitchStartMs, recoveryStartMs)`.
    - Flushing and the drop are step functions that hold the last passed step. Recovering is linear from 18 to 100, rounded. Non-finite and negative input clamps to 0. No timers and no module state beyond the cached `defaultSchedule`.
    - **Superseded in part:** `percentFromSchedule`, `flickerLabel`, `isValidMeterConfig`, the `phase` and `reduced` parameters, and the `beige`/invalid-config shortcut to Stable were not built. Stable under Calm mode, reduced motion or a reload comes from `useAtmosphere` returning `elapsedMs = totalMs`.
    - **Known difference:** the drop never rises, so REQ-25.3's "at least one rise" is not met.
    - _Requirements: REQ-23.1, REQ-23.2, REQ-23.6, REQ-24.1, REQ-24.2, REQ-24.3, REQ-24.4, REQ-25.1, REQ-25.3, REQ-25.4, REQ-25.5, REQ-26.1, REQ-26.2, REQ-26.3, REQ-26.4, REQ-26.5, REQ-26.7, REQ-29.1, REQ-29.2_

  - [x] 2.2 Write property tests for the meter
    - Built in part, as inline assertions in `lib/__tests__/dashboard.property.test.ts` (`describe("meter")`): `percent` is `null` at 0; exactly `flushTargetPercent` at `glitchStartMs`; a fast-check property that flushing never decreases; exactly `lowPercent` at `lowReachedAtMs` and just before `recoveryStartMs`; 100 at `stableAtMs`; `stable` at 500 000 ms.
    - **Superseded:** the twelve per-property files `lib/__tests__/meter*.property.test.ts` were never created. The remaining coverage is open task 9.1.
    - _Requirements: REQ-24.3, REQ-24.4, REQ-25.4, REQ-25.5, REQ-26.3, REQ-26.4, REQ-31.8_

- [x] 3. Checkpoint - Ensure all tests pass
  - Closed. The inline meter tests run with `npm run test` as part of `lib/__tests__/dashboard.property.test.ts`.

- [x] 4. Schedule validation, load-time fallback and config-save hook
  - [x] 4.1 Add `validateMeterSchedule`
    - **Superseded:** never built. No schedule-validation function exists. The exactly-60 reading at the glitch start holds structurally (the `losing` branch starts from `flushTargetPercent`, and `randomSteps` forces its last point to the target). What nothing checks is a config edit that makes `dashboardMeterConfig` inconsistent with `atmosphereConfig`. The only follow-up is the unit test in open task 9.2; no validator, fallback or hook will be added.
    - _Requirements: REQ-31.1 to REQ-31.6 (not met; see `requirements.md` implementation note)_

  - [x] 4.2 Add `buildAnomalyMeterConfig()` and the load-time fallback
    - **Superseded:** never built. `dashboardMeterConfig` is a static `as const` object. There is no `console.error` check and no straight-line fallback for a bad flush end point (REQ-24.6) and no Stable fallback for non-increasing times (REQ-29.6).
    - _Requirements: REQ-24.6, REQ-29.6 (not met)_

  - [x] 4.3 Create `scripts/check-anomaly-meter-schedule.ts` and the save hook
    - **Superseded:** never built. No `scripts/check-anomaly-meter-schedule.ts`, no `.kiro/hooks/meter-check.json`, no `tsx` dependency and no `check:meter` script exist. `.kiro/hooks/` holds other hooks (for example `validate-place.json`) but none for the meter.
    - _Requirements: REQ-31.1, REQ-31.7 (not met)_

  - [x] 4.4 Write property tests for the schedule check (Properties 13 and 14)
    - **Superseded:** there is no schedule check to test. The old Properties 13 and 14 are removed from `design.md`.

  - [x] 4.5 Write unit tests for the config and the check
    - **Superseded:** no `lib/__tests__/anomalyMeterConfig.test.ts` exists. The boundary values are asserted indirectly by the inline meter tests in task 2.2. A direct consistency test is open task 9.2.

- [x] 5. Extract the dial
  - [x] 5.1 Create `components/landing/AnomalyMeterDial.tsx` and refactor the landing meter
    - **Superseded:** never built, and it will not be. The dashboard meter is a CSS bar that matches the Figma dashboard frame, not the analog dial. `components/landing/AnomalyMeter.tsx` and `lib/anomalyMeter.ts` are unchanged and landing-only, and the dashboard meter does not import from them. The two visuals were never unified.
    - _Requirements: REQ-30.1 to REQ-30.5 (not met; see `requirements.md` implementation note)_

  - [x] 5.2 Write unit tests for the dial
    - **Superseded:** there is no extracted dial to test. `lib/__tests__/anomalyMeter.property.test.ts` covers the landing wander meter, a different feature.

- [x] 6. Build the dashboard panel
  - [x] 6.1 Create `components/dashboard/ScanningBar.tsx`
    - **Superseded:** never built. The Detecting (`start`) state shows `dashboard.unavailable` in place of the number and an empty fill. REQ-23.3 and REQ-23.4 are not met.

  - [x] 6.2 Create the dashboard meter panel
    - Built as `MeterPanel({ elapsedMs, scramble })` in `components/dashboard/Hud.tsx`, not `AnomalyMeterPanel.tsx`. It calls `meterAt(elapsedMs)`, maps the state to a label key with the `METER_LABEL` record (`start → detecting`, `detecting → flushing`, `losing → failing`, `recovering → restoring`, `stable → flushed`), and renders the label, the percentage (both inside `ScrambleText`), the `.d-meter-track` / `.d-meter-fill` bar and a `sr-only` live region. It creates no timer.
    - **Superseded in part:** no `useAnnouncedReading` hook. The live region contains only the label, which is constant within a state, so it announces once per state change (investigated; no fix needed). It does not include the percentage.
    - **Superseded in part:** no label flicker. The `losing` state shows the single label "Text Scrambling", scrambled by `ScrambleText`. Scrambling is switched by the `glitch` flag, which coincides with the `losing` window.
    - _Requirements: REQ-23.1, REQ-23.2, REQ-25.6, REQ-26.5, REQ-26.7, REQ-28.1, REQ-28.3, REQ-28.4, REQ-28.5, REQ-28.7, REQ-29.1, REQ-29.2_

  - [x] 6.3 Add panel styles
    - Built in `app/dashboard.css`, not `app/globals.css`: `.d-meter` (448 px desktop, 446 px tablet, 100% mobile), `.d-meter-row`, `.d-meter-label`, `.d-meter-pct`, `.d-meter-track`, `.d-meter-fill` (`transition: width 0.35s steps(6, end)`, `none` under reduced motion), `.d-meter-segments`, and the per-phase `--d-meter-label` / `--d-meter-pct` custom properties. The percentage uses the shared `tabular` class.
    - **Superseded:** the planned Scanning_Bar keyframes and the `.landing-meter*` reuse were not built.
    - _Requirements: REQ-26.9 (not met), REQ-27.1, REQ-27.2, REQ-27.3_

  - [x] 6.4 Write property tests for the live region (Properties 15, 16 and 17)
    - **Superseded:** these properties were written for `useAnnouncedReading`, which was never built. They are replaced by the new Property 9 in `design.md`; the test for it is open task 10.1.

- [x] 7. Wire into the dashboard
  - [x] 7.1 Mount the meter in `DashboardShell.tsx`
    - Built: `<MeterPanel elapsedMs={atm.elapsedMs} scramble={glitch} />` inside `.d-area-side > .d-area-meter`, below the instruction prompt, inside the `phase-*` root so the phase class changes its colours. `glitch` is `atm.phase === "glitch"`.
    - _Requirements: REQ-23.1, REQ-26.5, REQ-29.1_

  - [x] 7.2 Write integration tests for the panel
    - **Superseded:** no `components/dashboard/__tests__/AnomalyMeterPanel.test.tsx` exists, and no `MeterPanel` rendering test exists anywhere. A replacement is open task 10.1.

- [x] 8. Final checkpoint
  - **Superseded:** there is no `check:meter` script. `npm run test` is the only check.

### Open work (real gaps)

- [ ] 9. Dedicated tests for `lib/meter.ts`
  - [ ] 9.1 Add property tests for `meterAt` and `buildMeterSchedule`
    - Create `lib/__tests__/meter.property.test.ts` in the fast-check style of `lib/__tests__/dashboard.property.test.ts`, with at least 100 iterations per property and the tag `Feature: anomaly-meter, Property {n}: {title}`.
    - Cover Property 1 (pure, no schedule mutation), Property 2 (null only before `detectingUntilMs`, otherwise an integer from 0 to 100), Property 3 (flush non-decreasing, exactly 60 at the glitch start, for any seed), Property 4 (exactly 18 from `lowReachedAtMs` to `recoveryStartMs`, drop non-increasing between 60 and 18), Property 5 (recovery monotonic, 18 at the start, 100 from `stableAtMs`), Property 7 (same seed gives an equal schedule; last flush step is `(glitchStartMs, flushTargetPercent)`; last drop step is `(lowReachedAtMs, lowPercent)`) and Property 8 (negative, `NaN` and infinite input equal `meterAt(0)`).
    - Pass a generated `cfg` and `schedule` to `meterAt` and `buildMeterSchedule` to vary the seed and step counts; both functions already take them as arguments.
    - _Requirements: REQ-23.2, REQ-24.2, REQ-24.3, REQ-24.4, REQ-25.1, REQ-25.3, REQ-25.4, REQ-25.5, REQ-26.2, REQ-26.4, REQ-29.1, REQ-31.8_

  - [ ] 9.2 Add a unit test that `dashboardMeterConfig` agrees with `atmosphereConfig`
    - Create `lib/__tests__/meter.config.test.ts`. Assert that `detectingUntilMs` equals `atmosphereConfig.darkStartMs`, that `atmosphereConfig.glitchStartMs < dashboardMeterConfig.lowReachedAtMs < atmosphereConfig.recoveryStartMs`, that `stableAtMs` equals `atmosphereConfig.totalMs`, that `flushTargetPercent > lowPercent`, and that every `content/settings.json` `dashboard.meter` key used by `METER_LABEL` is a non-empty string.
    - This replaces the never-built validator, hook and script as the only guard against a config edit that breaks the story. It is a test, not a runtime check, and adds no hook.
    - _Requirements: REQ-24.5, REQ-25.7, REQ-26.8, REQ-29.5, REQ-31.2, REQ-31.3_

- [ ] 10. Render test for `MeterPanel`
  - [ ] 10.1 Test the label mapping and the live region
    - Create `components/dashboard/__tests__/MeterPanel.test.tsx` (React Testing Library, jsdom; both are already devDependencies). Render `MeterPanel` for one `elapsedMs` per state and assert: Property 6 (each state shows its `dashboard.meter` label); `start` shows `dashboard.unavailable` and an empty fill; Property 9 (the `role="status"` text is identical for every `elapsedMs` inside one state, with `scramble` true and false, and never contains a percentage or scrambled characters); and `scramble` true puts the true label in an `sr-only` span.
    - This pins the investigated behaviour: a future change that puts the percentage or the scrambled text inside the live region would make it announce on every tick.
    - _Requirements: REQ-23.1, REQ-23.2, REQ-28.1, REQ-28.3, REQ-28.4, REQ-28.7_

- [ ] 11. Decide whether the announcement should include the percentage
  - [ ] 11.1 Add the percentage to the live region on state change, or record the decision to leave it out
    - REQ-28.2 asks for the label and the percentage on each state change. The shipped live region has the label only. Adding the percentage to the live region would make it announce on every tick, so the change must announce the percentage once per state change (for example by capturing the value on a state transition with `useRef`/`useEffect` keyed on the state, as the old design's `useAnnouncedReading` did), not render the live percentage.
    - If the product owner prefers the label-only announcement, close this task by updating the implementation note under Requirement 28 in `requirements.md` and delete the task; no code change is needed.
    - Whichever way it is decided, update the matching Known gaps entry in `design.md` and the test in task 10.1.
    - _Requirements: REQ-28.2, REQ-28.5_

## Notes

- Tasks 1 to 8 are closed history. Tasks 9 to 11 are the only open work.
- Tasks under "Completed work" marked **Superseded** record planned work that was never built and must not be implemented. The never-built schedule validation, save hook, extracted dial, scanning bar and label flicker are not reopened by this plan.
- The old Properties 1 to 17 in the earlier design were written for modules that do not exist. `design.md` now lists nine properties for the shipped code; tasks 9.1 and 10.1 turn them into tests.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["9.1", "9.2", "10.1"] },
    { "id": 1, "tasks": ["11.1"] }
  ]
}
```
