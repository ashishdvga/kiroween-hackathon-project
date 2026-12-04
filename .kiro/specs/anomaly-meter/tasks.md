# Implementation Plan: Anomaly Meter

## Overview

The dashboard Anomaly_Meter (REQ-23 to REQ-31) is a pure rendering of `{ phase, elapsedMs }` from `usePhaseState()`. Module and file names below match design.md exactly.

New modules:

- `lib/anomalyMeterState.ts`: `meterStateForElapsed`, `percentFromSchedule`, `flickerLabel`, `isValidMeterConfig`, `validateMeterSchedule`, and the `MeterState`, `MeterReading`, `ScheduleCheckFailure` types.
- `components/landing/AnomalyMeterDial.tsx`: the dial SVG extracted from `components/landing/AnomalyMeter.tsx`, driven by a `percent` prop.
- `components/dashboard/AnomalyMeterPanel.tsx` (with the co-located `useAnnouncedReading`) and `components/dashboard/ScanningBar.tsx`.
- `scripts/check-anomaly-meter-schedule.ts` and `.kiro/hooks/meter-check.json` (PostFileSave hook on `config/opening.config.ts`).
- `anomalyMeterConfig` and `buildAnomalyMeterConfig()` added to `config/opening.config.ts`.

Reused as built, unchanged:

- `lib/anomalyMeter.ts` (`percentToNeedleDeg`, `formatReading`, `clampPercent`) and `lib/__tests__/anomalyMeter.property.test.ts`.
- `lib/reducedMotion.ts` (`useReducedMotionMode`) and `lib/flashSafety.ts` (`maxFlashesInAnyWindow`).
- `public/images/anomaly-meter.svg`, `landingMeterConfig`, the `.landing-meter*` CSS and the VCR OSD Mono font.
- Landing wander behaviour in `AnomalyMeter.tsx` (REQ-29.7, REQ-30.3).

Language: TypeScript (strict), Next.js App Router, Vitest and fast-check (already installed). All times, percentages and labels live in `anomalyMeterConfig`; glitch start and duration come from `atmosphereConfig`, never copied.

Dependencies on the atmosphere-sequence spec (not built here): `usePhaseState()` in `lib/phaseState.ts`, `atmosphereConfig` in `config/opening.config.ts`, and `scrambleText` in `lib/scrambleText.ts`. Tasks 1.1, 4.2, 6.2 and 7.1 need them to exist.

## Tasks

- [ ] 1. Add meter configuration
  - [ ] 1.1 Add the `SchedulePoint` and `AnomalyMeterConfig` types and the raw `anomalyMeterConfig` data to `config/opening.config.ts`, next to `landingMeterConfig` (do not change `landingMeterConfig`)
    - Fields: `detectingEndMs` (10 000), `flushingEndMs` (15 000, equal to `atmosphereConfig.phaseStarts.glitch`), `losingControlEndMs` (25 000, equal to `phaseStarts.recovery`), `recoveringEndMs` (30 000, equal to `atmosphereConfig.totalMs`), `lowPointPercent` (18), `lowPointReachMs` (20 000), `losingControlFlickerMs` (500, never below 400)
    - `flushSchedule`: fixed uneven `{ atMs, percent }` points, first 0% at 10 000 ms, last 60% at the glitch start
    - `dropSchedule`: fixed erratic points from 60% at the glitch start to 18% at 20 000 ms, with at least one adjacent rise
    - `labels`: `detecting` ("System warming up"), `flushing` ("Anomalies detected..."), `losingControlFailing` ("Text Scrambling"), `losingControlReduced` ("Text Scrambling"), `recovering` ("Restoring…"), `stable` ("Anomalies flushed")
    - _Requirements: REQ-23.5, REQ-24.5, REQ-25.3, REQ-25.7, REQ-26.8, REQ-29.5, REQ-30.5_

- [ ] 2. Implement the pure meter logic in `lib/anomalyMeterState.ts`
  - [ ] 2.1 Create `lib/anomalyMeterState.ts` with the core functions
    - Export `MeterState`, `MeterReading`, `percentFromSchedule` (linear interpolation between bracketing points), `isValidMeterConfig` (boundaries strictly increasing), `flickerLabel` (deterministic in `elapsedMs`, alternates `labels.flushing` and `labels.losingControlFailing` every `losingControlFlickerMs`) and `meterStateForElapsed(elapsedMs, phase, config, reduced)`
    - `beige` phase or an invalid config returns Stable at 100%. Detecting returns `percent: null`. Losing_Control uses `dropSchedule` until `lowPointReachMs`, then `lowPointPercent`. Recovering interpolates from `lowPointPercent` to 100 as a two-point schedule. Reduced motion uses `labels.losingControlReduced`
    - Reuse `clampPercent` from `lib/anomalyMeter.ts` so a bad schedule cannot produce a value outside 0 to 100. No timers, no module-level state
    - _Requirements: REQ-23.1, REQ-23.2, REQ-23.6, REQ-24.1, REQ-24.3, REQ-25.1, REQ-25.2, REQ-25.3, REQ-25.4, REQ-25.5, REQ-25.8, REQ-25.9, REQ-26.1, REQ-26.2, REQ-26.3, REQ-26.4, REQ-26.5, REQ-29.1, REQ-29.2, REQ-29.6_

  - [ ]* 2.2 Write property test for Property 1
    - Create `lib/__tests__/meterPureFunction.property.test.ts`
    - **Property 1: The reading is a pure, deterministic function of elapsed time, phase and config**
    - **Validates: Requirements 29.1, 29.3, 29.4**

  - [ ]* 2.3 Write property test for Property 2
    - Create `lib/__tests__/meterPercentRange.property.test.ts`
    - **Property 2: Meter percentage always lies within 0 and 100**
    - **Validates: Requirements 23.2, 31.8**

  - [ ]* 2.4 Write property test for Property 3
    - Create `lib/__tests__/meterPercentAtGlitchStart.property.test.ts`
    - **Property 3: Percentage is exactly 60 at the glitch start**
    - **Validates: Requirements 24.4, 25.1, 31.8**

  - [ ]* 2.5 Write property test for Property 4
    - Create `lib/__tests__/meterFlushingMonotonic.property.test.ts`
    - **Property 4: Flushing percentage never decreases as elapsed time increases**
    - **Validates: Requirements 24.3, 31.8**

  - [ ]* 2.6 Write property test for Property 5
    - Create `lib/__tests__/meterLowPointHold.property.test.ts`
    - **Property 5: The percentage is held at exactly 18 from 20 s to the end of Losing_Control**
    - **Validates: Requirements 25.4, 25.5, 25.9**

  - [ ]* 2.7 Write property test for Property 6
    - Create `lib/__tests__/meterStableHold.property.test.ts`
    - **Property 6: The percentage is held at exactly 100 from the Recovering end time onward**
    - **Validates: Requirements 26.3, 26.4**

  - [ ]* 2.8 Write property test for Property 7
    - Create `lib/__tests__/meterRecoveringCurve.property.test.ts`
    - **Property 7: Recovering percentage is monotonic and continuous between its endpoints**
    - **Validates: Requirements 26.2**

  - [ ]* 2.9 Write property test for Property 8
    - Create `lib/__tests__/meterLabelMatchesState.property.test.ts`
    - **Property 8: The label matches the Meter_State for every elapsed time**
    - **Validates: Requirements 23.1, 24.1, 25.2, 25.9, 26.1, 26.3**

  - [ ]* 2.10 Write property test for Property 9
    - Create `lib/__tests__/meterLabelFlickerRate.property.test.ts`
    - **Property 9: Label flicker during Losing_Control changes no more than 3 times per second**
    - Use `maxFlashesInAnyWindow` from `lib/flashSafety.ts` where it fits
    - **Validates: Requirements 25.8, 34**

  - [ ]* 2.11 Write property test for Property 10
    - Create `lib/__tests__/meterReducedMotionLosingControl.property.test.ts`
    - **Property 10: Reduced motion in Losing_Control removes flicker, jumps and scrambling**
    - **Validates: Requirements 25.9**

  - [ ]* 2.12 Write property test for Property 11
    - Create `lib/__tests__/meterInvalidConfigStable.property.test.ts`
    - **Property 11: An invalid configuration always yields the Stable reading**
    - **Validates: Requirements 29.6**

  - [ ]* 2.13 Write property test for Property 12
    - Create `lib/__tests__/meterBeigeStable.property.test.ts`
    - **Property 12: Beige phase always yields the Stable reading regardless of elapsed time**
    - **Validates: Requirements 26.5, 26.6, 26.7**

- [ ] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Schedule validation, load-time fallback and config-save hook
  - [ ] 4.1 Add `ScheduleCheckFailure` and `validateMeterSchedule(config, atmosphere)` to `lib/anomalyMeterState.ts`
    - Rules: `flush-ends-at-60-on-glitch`, `glitch-duration-10s`, `low-point-18-at-20s`, `flush-schedule-non-decreasing`
    - Returns a list of `{ rule, detail }`; an empty list means pass. Read the glitch start and `glitchDurationMs` from `atmosphereConfig`
    - _Requirements: REQ-24.5, REQ-31.2, REQ-31.3, REQ-31.4, REQ-31.5, REQ-31.6_

  - [ ] 4.2 Add `buildAnomalyMeterConfig()` to `config/opening.config.ts` and export the result as `anomalyMeterConfig`
    - Run `validateMeterSchedule` against the real `atmosphereConfig` once at module load and log each failure with `console.error`
    - If `flush-ends-at-60-on-glitch` failed, replace `flushSchedule` with a straight line from 0% at `detectingEndMs` to 60% at the glitch start (REQ-24.6)
    - Enforce `losingControlFlickerMs >= 400`; freeze the exported config
    - _Requirements: REQ-24.6, REQ-25.8, REQ-29.5, REQ-29.6_

  - [ ] 4.3 Create `scripts/check-anomaly-meter-schedule.ts` and the config-save hook
    - The script imports `anomalyMeterConfig` and `atmosphereConfig`, calls `validateMeterSchedule`, prints each `{ rule, detail }`, and exits non-zero on any failure
    - Create `.kiro/hooks/meter-check.json` (v1 hook file): trigger `PostFileSave`, matcher `config/opening\.config\.ts$`, command action `npx tsx scripts/check-anomaly-meter-schedule.ts`. Add `tsx` as a devDependency if it is not installed. Do not add `.kiro/` to `.gitignore`
    - Add a `"check:meter"` entry to `package.json` that runs the same script
    - _Requirements: REQ-31.1, REQ-31.7_

  - [ ]* 4.4 Write property test for Property 13
    - Create `lib/__tests__/meterFlushEndPointCheck.property.test.ts`
    - **Property 13: Schedule validation correctly flags and clears a bad Flush_Schedule end point**
    - **Validates: Requirements 24.5, 24.6, 31.2**

  - [ ]* 4.5 Write property test for Property 14
    - Create `lib/__tests__/meterFlushDecreasingCheck.property.test.ts`
    - **Property 14: Schedule validation correctly flags any decreasing step in the Flush_Schedule**
    - **Validates: Requirements 31.6**

  - [ ]* 4.6 Write unit tests for the config and the check
    - Create `lib/__tests__/anomalyMeterConfig.test.ts`
    - Boundaries are 10 s, 15 s, 25 s, 30 s; low point is 18% at 20 s; the Flush_Schedule starts at 0% at 10 s and ends at 60% at the glitch start; the Drop_Schedule has at least one adjacent rise; `validateMeterSchedule` on the checked-in config returns no failures; a glitch duration of 25 000 ms reports `glitch-duration-10s`
    - _Requirements: REQ-24.5, REQ-25.3, REQ-31.2, REQ-31.3, REQ-31.7_

- [ ] 5. Extract the dial
  - [ ] 5.1 Create `components/landing/AnomalyMeterDial.tsx` and refactor `components/landing/AnomalyMeter.tsx` to use it
    - Move the SVG body (artwork `img`, needle, shadow, pivot, reading text) into `<AnomalyMeterDial percent readingText ariaHidden />`. Use `percentToNeedleDeg` for the needle
    - `AnomalyMeter.tsx` keeps its wander `useEffect` and `reducedMotionPercent` logic and renders `<AnomalyMeterDial percent={shown} />`. Landing behaviour, `role="img"` and `aria-label` stay as today
    - `ariaHidden` hides the artwork, needle and pivot from assistive technology
    - Reuse `public/images/anomaly-meter.svg` and the `.landing-meter*` classes; do not redraw the artwork
    - _Requirements: REQ-28.6, REQ-29.7, REQ-30.1, REQ-30.2, REQ-30.3, REQ-30.4_

  - [ ]* 5.2 Write unit tests for the dial
    - Create `components/landing/__tests__/AnomalyMeterDial.test.tsx` (React Testing Library, jsdom)
    - `percent={60}` gives the needle `rotate(108.00 100 103)`; `ariaHidden` hides the image, needle and pivot; the landing `AnomalyMeter` still renders without a new prop
    - _Requirements: REQ-30.2, REQ-30.3, REQ-28.6_

- [ ] 6. Build the dashboard panel
  - [ ] 6.1 Create `components/dashboard/ScanningBar.tsx`
    - `<ScanningBar reduced />`: a sweeping bar, or a static bar when `reduced` is true
    - _Requirements: REQ-23.3, REQ-23.4_

  - [ ] 6.2 Create `components/dashboard/AnomalyMeterPanel.tsx` with the co-located `useAnnouncedReading`
    - Read `{ phase, elapsedMs }` from `usePhaseState()` and `reduced` from `useReducedMotionMode()`; compute the reading with `meterStateForElapsed`. Create no interval, timeout or clock
    - Render `<AnomalyMeterDial>` (aria-hidden) with `percent ?? 0` and a placeholder reading when `percent` is `null`; render `<ScanningBar>` in Detecting; render the visible label with `aria-hidden`
    - In Losing_Control with `reduced` off, pass the label and reading through `scrambleText` from `lib/scrambleText.ts`
    - `useAnnouncedReading(reading)` sets the announcement in an effect keyed only on `reading.state`, built from the true label and `formatReading(percent)`; Detecting omits the percentage. Render it in a `sr-only` `aria-live="polite"` element. Export the hook so tests can reach it
    - _Requirements: REQ-23.1, REQ-23.2, REQ-25.6, REQ-25.9, REQ-26.6, REQ-26.7, REQ-28.1, REQ-28.2, REQ-28.3, REQ-28.4, REQ-28.5, REQ-28.7, REQ-29.1, REQ-29.2, REQ-30.1_

  - [ ] 6.3 Add panel styles to `app/globals.css`
    - Fixed-width reading with `font-variant-numeric: tabular-nums` in the VCR OSD Mono stack; reading space reserved in Detecting
    - Label colours from the phase CSS custom properties, at least 4.5:1 in both palettes
    - Scanning_Bar sweep keyframes with a `prefers-reduced-motion` static alternative; bottom-right placement under the instruction prompt, 24 px from the corner (16 px at 480 px and below)
    - Reuse the `.landing-meter*` classes without changing their landing values
    - _Requirements: REQ-23.3, REQ-23.4, REQ-26.9, REQ-27.1, REQ-27.2, REQ-27.3, REQ-27.4_

  - [ ]* 6.4 Write property test for Property 15
    - Create `lib/__tests__/meterAnnouncementOncePerState.property.test.ts`
    - **Property 15: The live region announces exactly once per Meter_State transition**
    - Drive `useAnnouncedReading` with `renderHook` over increasing elapsed-time samples
    - **Validates: Requirements 28.2, 28.3, 28.4, 28.7**

  - [ ]* 6.5 Write property test for Property 16
    - Create `lib/__tests__/meterDetectingAnnouncement.property.test.ts`
    - **Property 16: Detecting announcements never include a percentage**
    - **Validates: Requirements 28.5**

  - [ ]* 6.6 Write property test for Property 17
    - Create `lib/__tests__/meterScrambleAnnouncement.property.test.ts`
    - **Property 17: Scrambled display never changes the announced or assistive-tech label**
    - Render `AnomalyMeterPanel` with a mocked `usePhaseState` and random scramble seeds
    - **Validates: Requirements 25.6, 28.7**

- [ ] 7. Wire into the dashboard
  - [ ] 7.1 Mount `AnomalyMeterPanel` in `components/dashboard/DashboardShell.tsx`
    - Bottom right under the instruction prompt, inside the atmosphere phase wrapper so the phase class changes its colours. Do not touch the landing use of `AnomalyMeter`
    - _Requirements: REQ-23.1, REQ-26.5, REQ-29.1, REQ-29.7_

  - [ ]* 7.2 Write integration tests for the panel
    - Create `components/dashboard/__tests__/AnomalyMeterPanel.test.tsx`
    - Mock `usePhaseState`. `preloader` shows Detecting with the scanning bar and no percentage; `beige` shows the Stable label and 100% on first render; the live region has `aria-live="polite"`; during `glitch` the live region holds the true label; the source of `AnomalyMeterPanel.tsx` has no `setInterval` or `setTimeout`; `ScanningBar` is static under `reduced`
    - _Requirements: REQ-23.4, REQ-23.6, REQ-26.5, REQ-26.7, REQ-28.1, REQ-28.7, REQ-29.2, REQ-29.3_

- [ ] 8. Final checkpoint - Ensure all tests pass
  - Run `npm run test` and `npm run check:meter`. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP.
- Property numbers and titles match the 17 Correctness Properties in design.md. Each property test lives in its own file under `lib/__tests__/` and follows the fast-check style of `lib/__tests__/anomalyMeter.property.test.ts`, with at least 100 iterations and the tag `Feature: anomaly-meter, Property {n}: {title}`.
- Requirement numbers are the dev-spec REQ numbers (REQ-23 to REQ-28) plus REQ-29 to REQ-31 added in requirements.md.
- Hook note: the hook runs the schedule check on saving `config/opening.config.ts`. It fails unless the meter is exactly 60% at glitch start and the glitch lasts 10 s.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "2.4", "2.5", "2.6", "2.7", "2.8", "2.9", "2.10", "2.11", "2.12", "2.13"] },
    { "id": 3, "tasks": ["3"] },
    { "id": 4, "tasks": ["4.1", "5.1", "6.1"] },
    { "id": 5, "tasks": ["4.2", "5.2", "6.2"] },
    { "id": 6, "tasks": ["4.3", "4.4", "4.5", "4.6", "6.3", "6.4", "6.5", "6.6", "7.1"] },
    { "id": 7, "tasks": ["7.2"] },
    { "id": 8, "tasks": ["8"] }
  ]
}
```
