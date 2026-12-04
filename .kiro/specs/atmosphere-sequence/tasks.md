# Implementation Plan: Atmosphere Sequence

## Overview

The atmosphere sequence (REQ-15 to REQ-22, plus the atmosphere parts of REQ-34 and REQ-35) is already built and shipped, in a much smaller form than the original plan. The phase is a pure function in `lib/atmosphere.ts` (`phaseForElapsed`, `visualPhase`). A self-contained polling hook, `useAtmosphere` in `components/dashboard/hooks.ts`, owns the timer. `components/dashboard/DashboardShell.tsx` applies the phase class, owns the glitch lockout and runs the per-phase audio crossfade. The glitch visual is CSS only. `lib/phaseMachine.ts` stayed narrow (`preloader | warm | beige`) and belongs to the preloader spec.

An earlier version of this file planned an architecture that was never built: an extended phase reducer with `TICK`/`TAB_HIDDEN`/`TAB_VISIBLE`/`SKIP_INTRO` events, `lib/atmosphereOverlay.ts`, `ScreenOverlay.tsx`, a seeded `scrambleText`, `usePhaseState()`, a session-storage `openingCompleted` flag, and `lib/atmosphereAudio.ts` with four audio layers. A search of the repository outside `.kiro/` finds none of those names. Every task below that matches shipped behaviour is marked `[x]` with a note on what was built instead. A `[x]` on a task labelled **Superseded** means the task is closed: its planned work was never built and will not be, and it must not be implemented. Each superseded task names what replaced it.

Only the tasks under "Open work" are real gaps. They are described under "Known gaps and not built" in `design.md`.

Requirement citations use the form `REQ-15.4`: the criterion number in `requirements.md`, which follows `docs/dev-spec.md`.

## Tasks

### Completed work (historical, no action needed)

- [x] 1. Extend the opening config
  - [x] 1.1 Add `atmosphereConfig` and the new audio layers to `config/opening.config.ts`
    - Built: `atmosphereConfig` has `warmStartMs: 0`, `darkStartMs: 10_000`, `glitchStartMs: 15_000`, `recoveryStartMs: 25_000`, `totalMs: 30_000`, `recoveryRestoreMs: 4_000` and `darkTransitionMs: 4_000`. These match the animation flow map exactly.
    - **Superseded in part:** the planned `phaseStarts` object, `glitchDurationMs`, `returnToResponsiveMs` and `audioCrossfadeMs` fields were not built. The glitch duration is the gap between `glitchStartMs` and `recoveryStartMs`; the crossfade uses `audioConfig.crossfadeMs`; the return to responsive is immediate.
    - **Superseded in part:** only one new layer ships, `anomalyAudio`, in `audioConfig.layers`, `openingAssets.audio` and `postOpeningAudioLayerIds`. It plays through both the dark and glitch phases. `glitchBursts` and `recoveryHum` were planned and never built; recovery crossfades back to `warmHum`. A separate `darkDrone` layer was built and then removed, because `anomalyAudio` already covered the dark phase.
    - **Superseded:** `validateAtmosphereConfig` / `isValidAtmosphereConfig` and the beige fallback for an invalid config were never built. The config is a static `as const` object.
    - _Requirements: REQ-15.1, REQ-15.2, REQ-17.2_

  - [x] 1.2 Write unit tests for the atmosphere config
    - **Superseded:** no `atmosphereConfig.test.ts` exists. The boundary values are asserted indirectly by `lib/__tests__/dashboard.property.test.ts`, which reads each `atmosphereConfig` start time and checks the phase at that time.

- [x] 2. Phase logic
  - [x] 2.1 Add `phaseForElapsed` and the phase types
    - Built in `lib/atmosphere.ts` (not in `lib/phaseMachine.ts`): `AtmospherePhase`, `phaseForElapsed(elapsedMs, cfg = atmosphereConfig)` and `visualPhase(phase)`. Non-finite and negative inputs clamp to `0`.
    - `lib/phaseMachine.ts` was left narrow on purpose (`preloader | warm | beige`; `ACTIVATE_CTA` starts the timer once).
    - **Superseded in part:** `OpeningTimerState` has no `paused` variant, and there is no `PhaseEvent` beyond `ACTIVATE_CTA`.
    - `visualPhase` is now an identity function. The dark-phase flicker was removed in favour of the CSS transition `.dash.phase-dark { --dt: 4s }`.
    - _Requirements: REQ-15.3, REQ-15.4, REQ-15.5, REQ-15.6, REQ-16.3, REQ-20.2, REQ-20.3_

  - [x] 2.2 Write property test for phase as a pure function of elapsed time
    - Built as an inline assertion in `lib/__tests__/dashboard.property.test.ts` (monotonic ordering over 200 runs, plus the five boundary values and the `visualPhase` identity). A dedicated file is open task 10.1.
    - _Requirements: REQ-15.4, REQ-15.5_

  - [x] 2.3 Write property test for invalid config fallback
    - **Superseded:** config validation was never built (see 1.1), so there is nothing to test.

  - [x] 2.4 Implement `phaseReducer` events and `Phase_Change_Event` emission
    - **Superseded:** the dark, glitch and recovery phases are not reducer state. `useAtmosphere` (`components/dashboard/hooks.ts`) is a `setTimeout` polling hook (100 ms) that derives `{ phase, visual, elapsedMs }` from `state.timer.startedAt`. Tab pause and resume are handled inside it with a `visibilitychange` listener and a ref holding `{ total, hiddenAt }`. There is no `Phase_Change_Event` and no `subscribe` export.
    - The timer starts once on `ACTIVATE_CTA` and stays stopped while the phase is `preloader` (built by the preloader spec).
    - _Requirements: REQ-15.3, REQ-15.6, REQ-20.2, REQ-20.3, REQ-22.1, REQ-22.2_

  - [x] 2.5 Write property test for one event per transition
    - **Superseded:** no phase-change events exist.

  - [x] 2.6 Write property test for pause/resume
    - **Superseded:** pause and resume live inside the React hook, not in a pure reducer, so no test exists. See the note on Property 10 in `design.md`.

  - [x] 2.7 Write property test for the beige terminal state
    - **Superseded:** beige is reached by `phaseForElapsed` returning `beige` at or after `totalMs`, and the polling loop stops. There is no absorbing reducer state to test.

  - [x] 2.8 Write property test for Skip intro
    - **Superseded:** Skip intro was never built.

  - [x] 2.9 Write property test for glitch event handling
    - **Superseded:** there are no reducer events to ignore during the glitch.

  - [x] 2.10 Add `isInteractive` and the exempt-controls helper
    - **Superseded:** no `isInteractive`, `isExemptControlEnabled` or `ariaDisabledFor` exports. `DashboardShell` computes `glitch = atm.phase === "glitch"` and passes `locked={glitch}` to `Controls` and `ZoomControls` (native `disabled`) and `interactive={!glitch}` to the globe. There are no exempt controls: the product owner removed the exemption (requirements.md, Requirement 19).
    - _Requirements: REQ-19.1, REQ-19.3, REQ-19.4, REQ-19.5_

  - [x] 2.11 Write property test for the interactivity boolean
    - **Superseded:** see 2.10.

  - [x] 2.12 Write property test for exempt controls
    - **Superseded:** the exemption was removed, so this property no longer applies.

- [x] 3. Opening-completed storage
  - [x] 3.1 Extend `lib/visitStorage.ts` and `resolveMountRoute`
    - **Superseded:** no `openingCompleted` flag, `hasCompletedOpening()` or `markOpeningCompleted()`. The preloader's existing `hasActivatedCta()` / `markCtaActivated()` covers the reload case: `resolveMountRoute` returns `"dashboard"`, `phaseMountState("dashboard")` returns `beigeEndState`, and `useAtmosphere` returns beige when the timer is stopped. A reload during or after the opening therefore lands on beige.
    - _Requirements: REQ-22.5, REQ-22.6_

  - [x] 3.2 Write property test for storage failure
    - **Superseded:** see 3.1. 

  - [x] 3.3 Call `markOpeningCompleted()` once when the phase becomes `beige`
    - **Superseded:** see 3.1.

- [x] 4. Per-phase audio wiring
  - [x] 4.1 Create `lib/atmosphereAudio.ts`
    - **Superseded:** the file was never created. The `layerForPhase` map (`warm: warmHum`, `dark: anomalyAudio`, `glitch: anomalyAudio`, `recovery: warmHum`) and the crossfade `useEffect` live inline in `DashboardShell.tsx`. `anomalyAudio` crossfades in at dark start and keeps playing through the glitch with no second crossfade, since the layer does not change. A ref tracks the previous layer so a non-adjacent jump still fades from what was actually playing. A mount effect preloads `anomalyAudio` so a cold fetch cannot swallow the dark and glitch windows. A separate effect applies the Sound control with `setMuted`.
    - The crossfade uses `audioConfig.crossfadeMs` (3000), clamped to 2000-4000 ms by the engine. Engine calls already fail silently for a missing file or a blocked `AudioContext`.
    - **Planned, never built:** pausing ambient audio on tab hide (open task 11), a Skip crossfade path, and `glitchBursts` / `recoveryHum`.
    - **Built, then removed:** a separate `darkDrone` layer. The dark phase now uses `anomalyAudio`, so no `dark-drone` layer, config entry or asset exists.
    - _Requirements: REQ-17.1, REQ-17.3, REQ-17.4, REQ-17.5, REQ-17.6, REQ-17.9_

  - [x] 4.2 Write property test for crossfade clamping
    - **Superseded:** `clampCrossfadeMs` belongs to `lib/audioEngine.ts` and belongs to the audio engine and is outside this spec.

  - [x] 4.3 Write property test for the one-shot gain cap
    - **Superseded:** `clampOneShotGain` also belongs to the audio engine. No atmosphere layer is a one-shot, so there is no glitch-burst cap to test.

  - [x] 4.4 Write property test for failing audio
    - **Superseded:** see 4.1. Silent failure is a property of the engine, outside this spec.

- [x] 5. Overlay, reduced motion and text scramble
  - [x] 5.1 Create `lib/atmosphereOverlay.ts`
    - **Superseded:** the file was never created. The glitch visual is CSS: `.glitch-overlay` (three bars animated with `steps()` keyframes `d-bar`, plus a scanline `::before`) and `.dash.is-glitch .d-jit` (1 px jitter and a red/cyan `text-shadow` split) in `app/dashboard.css`. It moves position only and never changes brightness. There is no canvas, no `overlayForPhase` and no dashboard grain or vignette.
    - _Requirements: REQ-18.2, REQ-18.6_

  - [x] 5.2 Extend `getMotionVariant` in `lib/reducedMotion.ts`
    - **Superseded:** `getMotionVariant` still covers preloader phases only. Reduced motion and Calm mode are handled by `useAtmosphere`'s `off` parameter, which collapses straight to the beige end state, so the atmosphere phases do not run at all.
    - _Requirements: REQ-35.1, REQ-35.4_

  - [x] 5.3 Write property test for reduced-motion variants
    - **Superseded:** see 5.2.

  - [x] 5.4 Write property test for reduced motion and timing
    - **Superseded:** reduced motion intentionally skips the phase sequence, so "identical timing" no longer applies. See the implementation note under Requirement 35 in `requirements.md`.

  - [x] 5.5 Create `lib/scrambleText.ts`
    - Built with a different signature: `scrambleText(text, rand = Math.random)`. It replaces letters and digits (about 55%) from a fixed pool and keeps length and non-alphanumeric characters. It is not seeded and has no `scrambling` argument. `useScrambled(text, active)` in `hooks.ts` refreshes it every 110 ms while `active`.
    - _Requirements: REQ-18.1, REQ-18.3_

  - [x] 5.6 Write property test for Scramble_Text
    - Built in part: `lib/__tests__/dashboard.property.test.ts` asserts length preservation for arbitrary strings. A dedicated file covering the non-alphanumeric and determinism cases is open task 10.3.
    - _Requirements: REQ-18.1_

  - [x] 5.7 Add the glitch flash timeline and load-time safety validation
    - **Superseded:** no flash timeline. The glitch effect is positional (`steps()` keyframes), with no brightness change, so there is no flash to count. `lib/flashSafety.ts` belongs to the preloader and is not used by the dashboard.
    - _Requirements: REQ-18.6_

  - [x] 5.8 Write property test for glitch flash safety
    - **Superseded:** see 5.7.

- [x] 6. Checkpoint - Ensure all tests pass
  - Historical. Tests pass today with the shipped code.

- [x] 7. UI layer and DashboardShell wiring
  - [x] 7.1 Add phase palettes and overlay CSS
    - Built in `app/dashboard.css` (not `app/globals.css`): the warm palette on `.dash, .dash.phase-warm, .dash.phase-recovery, .dash.phase-beige`, the dark palette on `.dash.phase-dark, .dash.phase-glitch`, every `--d-*` registered with `@property` so it animates, and `transition-duration: var(--dt, 0s)` with `.dash.phase-dark { --dt: 4s }` and `.dash.phase-recovery { --dt: 4s }`. A `@media (prefers-reduced-motion: reduce)` block removes the glitch animations.
    - **Not built:** a "SIGNAL LOST" frame. The `--dt` values are literals, not read from config (open task 12).
    - _Requirements: REQ-16.1, REQ-16.2, REQ-16.3, REQ-21.2_

  - [x] 7.2 Create `lib/phaseState.ts` with `usePhaseState()`
    - **Superseded:** replaced by `useAtmosphere(state, off)` in `components/dashboard/hooks.ts`, which returns `{ phase, visual, elapsedMs }`. It uses `setTimeout` polling and `useMemo`, not `useSyncExternalStore` or `requestAnimationFrame`, and does not return `timerStatus` or `isInteractive`.
    - _Requirements: REQ-15.7_

  - [x] 7.3 Create `components/dashboard/ScrambleText.tsx`
    - Built. `<ScrambleText text active />` renders an `aria-hidden` scrambled span and an `sr-only` span with the real text while `active`, and the plain text otherwise. `Hud.tsx` wraps readout labels and values, the clock, the meter label and percentage; `DashboardShell` wraps the instruction line, all with `active={glitch}`.
    - _Requirements: REQ-18.1, REQ-18.3, REQ-18.4, REQ-18.5_

  - [x] 7.4 Create `components/dashboard/ScreenOverlay.tsx`
    - **Superseded:** replaced by the conditional `.glitch-overlay` JSX inside `DashboardShell.tsx` (see 5.1). There is no component, no canvas and no Signal_Lost_Frame.
    - _Requirements: REQ-18.2_

  - [x] 7.5 Wire the sequence into `components/dashboard/DashboardShell.tsx`
    - Built: `DashboardShell` calls `useAtmosphere(state, reduced)`, sets `phase-${atm.visual}` on `.dash` (the only DOM change per phase), derives `glitch`, `dark` and `flushing`, and passes `locked={glitch}` to `Controls` and `ZoomControls` and `interactive={!glitch}` to the globe. A `.glitch-lock-capture` div catches pointer attempts while `glitch` and sets `lockedAttempt`, which swaps the instruction to "You are no longer in control." until the phase ends. Tab pause and resume is inside `useAtmosphere`. A reload goes straight to beige through `phaseMountState`.
    - **Superseded in part:** no Skip intro event, no `Phase_Change_Event` subscription, no exempt-controls subtree, no `ScreenOverlay` and no live re-read of Calm mode (the hook re-derives `off` on the next render, which satisfies REQ-35.3 without a dedicated path).
    - **Not built:** keyboard presses reaching the lock-capture div (tracked as `dashboard-layout/tasks.md` task 6) and pausing audio on tab hide (open task 11).
    - _Requirements: REQ-15.3, REQ-16.2, REQ-17.3, REQ-19.1, REQ-19.2, REQ-19.4, REQ-19.5, REQ-21.1, REQ-21.2, REQ-21.3, REQ-22.1, REQ-22.2, REQ-22.5, REQ-22.6, REQ-35.3_

  - [x] 7.6 Write unit tests for the UI layer
    - **Superseded:** no UI-layer unit tests exist, and the repo has no component-test setup (no `@testing-library/react`, no jsdom).

- [x] 8. Checkpoint - Ensure all tests pass
  - Historical.

- [x] 9. Follow-up: source the audio layer files
  - [x] 9.1 Create `public/CREDITS.md`
    - Built. `public/CREDITS.md` exists and records `anomaly-audio.mp3` as "Creepy choir music" by crumblingstatue, CC0.
    - _Requirements: REQ-17.12_

  - [x] 9.2 Add the four audio layer files under `public/audio/`
    - **Superseded in part:** only `anomalyAudio` ships as a real file (`public/audio/anomaly-audio.mp3`, which serves both dark and glitch). The planned `glitch-bursts` and `recovery-hum` files were never built, and `glitchBursts` and `recoveryHum` were dropped from the design. The `dark-drone` recipe and its `CREDITS.md` row were built and then removed, because `anomalyAudio` already covered the dark phase; nothing is left to generate.
    - _Requirements: REQ-17.2, REQ-17.11, REQ-17.12_

### Open work (real gaps)

- [ ] 10. Add dedicated property tests for the atmosphere logic
  - `lib/__tests__/dashboard.property.test.ts` holds the only atmosphere assertions today. Add one file per property under `lib/__tests__/`, using `fast-check` with at least 100 runs, each tagged `Feature: atmosphere-sequence, Property {n}: {title}`, matching the repo's `<name>.property.test.ts` naming. Do not change any source file.
  - [ ]* 10.1 Write property tests for `phaseForElapsed` and `visualPhase`
    - Create `lib/__tests__/phaseForElapsed.property.test.ts`
    - **Property 1: Phase is monotonic in elapsed time**
    - **Property 2: Phase boundaries match the configured start times** (include "strictly before a boundary is the previous phase")
    - **Property 3: The visual phase equals the real phase**
    - **Validates: Requirements 15.1, 15.4, 15.5, 16.3, 20.2, 20.3**
  - [ ]* 10.2 Write a property test for non-finite and negative input
    - Create `lib/__tests__/phaseForElapsedTotality.property.test.ts`
    - **Property 4: Phase is total and safe on any numeric input** (include `NaN`, `Infinity`, `-Infinity` and negatives via `fc.double({ noNaN: false })`)
    - **Validates: Requirements 15.4, 15.5**
  - [ ]* 10.3 Write a property test for `scrambleText`
    - Create `lib/__tests__/scrambleText.property.test.ts`
    - **Property 5: Scrambling preserves length and non-alphanumeric characters** (inject a seeded `rand` so the run is reproducible, and also check the default `Math.random` path preserves length)
    - **Validates: Requirements 18.1**

- [ ] 11. Pause ambient audio while the tab is hidden
  - The opening timer pauses on `visibilitychange`, but the active audio layer keeps playing, so the soundtrack and the phase drift apart across a pause (REQ-22.3).
  - In `components/dashboard/DashboardShell.tsx`, add an effect that listens to `visibilitychange` and silences the active layer when the tab hides and restores its configured gain when it shows. Use the existing shared engine (`getSharedAudioEngine()`); respect the Sound-off state, so a visitor who muted does not hear audio return on resume. Do not add a new module.
  - If `AudioEngine` has no suitable pause or ambient-gain method, add the smallest one to `lib/audioEngine.ts` rather than reaching into the Web Audio nodes from the component.
  - Update the "Audio does not pause when the tab is hidden" entry in `design.md`.
  - _Requirements: REQ-22.3_

- [ ] 12. Read the 4 s fade lengths and the 100 ms tick from config
  - `app/dashboard.css` hardcodes `--dt: 4s` for `.dash.phase-dark` and `.dash.phase-recovery`, and `useAtmosphere` hardcodes `100` in its `setTimeout`. Requirement 15, criterion 2 says no phase timing is hardcoded outside `config/opening.config.ts`.
  - In `config/opening.config.ts`, add a named field for the tick interval next to `atmosphereConfig` (keep it at 100 ms). Read it in `components/dashboard/hooks.ts`.
  - In `components/dashboard/DashboardShell.tsx`, set `--dt` from `atmosphereConfig.darkTransitionMs` (dark) and `atmosphereConfig.recoveryRestoreMs` (recovery) through an inline style on `.dash`, and remove the two literal `--dt` rules from `app/dashboard.css`. Keep the values at 4000 ms. Do not change behaviour.
  - Update the "Known gaps" entries in `design.md`.
  - _Requirements: REQ-15.2, REQ-16.3, REQ-21.2_

## Notes

- Tasks 1 to 9 under "Completed work" are a record of what was planned and what was built instead. They have no work left and do not appear in the dependency graph. Tasks marked **Superseded** must not be implemented.
- Only the tasks under "Open work" (10 to 12) are open.
- A former open task to generate `darkDrone` audio files was closed without work: the `darkDrone` layer was removed and `anomalyAudio` now covers the dark and glitch phases, so there is nothing to generate.
- Tasks 11 and 12 both edit `components/dashboard/DashboardShell.tsx`, so they are in separate waves.
- Not tracked here because it is tracked elsewhere: making `.glitch-lock-capture` keyboard-reachable is `dashboard-layout/tasks.md` task 6.
- Not tracked because they are not planned: Skip intro, `Phase_Change_Event`, `usePhaseState()`, a canvas overlay and "SIGNAL LOST" frame, an `openingCompleted` flag, and config validation. See "Known gaps and not built" in `design.md`.
- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Component tests (Properties 6 to 10 in `design.md`) need `@testing-library/react` and a jsdom environment, which the repo does not configure. That is a separate decision and is not tracked here.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["10.1", "10.2", "10.3", "11"] },
    { "id": 1, "tasks": ["12"] }
  ]
}
```
