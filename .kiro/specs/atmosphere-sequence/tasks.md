# Implementation Plan: Atmosphere Sequence

## Overview

Extend the existing `lib/phaseMachine.ts` from the `preloader` → `warm` handoff to the full 120 s sequence (`warm` → `dark` → `glitch` → `recovery` → `beige`). Language: TypeScript (strict). Pure logic lands first (config, reducer, storage, audio mapping, overlay and scramble helpers), then the React/CSS layer and the `DashboardShell` wiring. Each property test is its own file under `lib/__tests__/`, named `<name>.property.test.ts` to match the existing tests. All timings come from `config/opening.config.ts`. Requirement numbers follow `docs/dev-spec.md` (REQ-15 to REQ-22, REQ-34, REQ-35).

## Tasks

- [ ] 1. Extend the opening config
  - [ ] 1.1 Add `atmosphereConfig` and the new audio layers to `config/opening.config.ts`
    - Add `atmosphereConfig` (`totalDurationMs`, `phaseStarts`, `darkTransitionMs`, `recoveryRestoreMs`, `returnToResponsiveMs`, `glitchDurationMs`, `audioCrossfadeMs`) with the values from REQ-15.1
    - Add `darkDrone`, `glitchBursts`, `recoveryHum` to `audioConfig.layers` and `openingAssets.audio`, each with an ogg and an aac path, listed even though the files do not exist yet
    - Add `AtmosphereConfig` type and `validateAtmosphereConfig` / `isValidAtmosphereConfig` (strictly increasing starts, `glitch + glitchDurationMs === recovery`), logging one `console.error` at load if invalid
    - _Requirements: REQ-15.1, REQ-15.2, REQ-15.9, REQ-17.2, REQ-17.10_

  - [ ]* 1.2 Write unit tests for the atmosphere config
    - Create `lib/__tests__/atmosphereConfig.test.ts`
    - Assert the exact REQ-15.1 values, that the four audio layer ids with ogg/aac paths exist, and that `audioCrossfadeMs` is within the crossfade min/max
    - _Requirements: REQ-15.1, REQ-17.2, REQ-17.10_

- [ ] 2. Extend the phase machine
  - [ ] 2.1 Add the extended types and `phaseForElapsed` to `lib/phaseMachine.ts`
    - Extend `Phase` to `preloader | warm | dark | glitch | recovery | beige`
    - Add `OpeningTimerState` (`stopped | running | paused` with `startedAt`, `pausedMs`, `pausedAt`), `PhaseState`, `PhaseEvent`, `PhaseChangeEvent`
    - Implement `elapsedMs(timer, now)` and `phaseForElapsed(elapsed, config)` (latest start not greater than elapsed, `beige` at total duration, `beige` for invalid config)
    - Keep the existing preloader exports working
    - _Requirements: REQ-15.3, REQ-15.4, REQ-15.5, REQ-15.6, REQ-15.9, REQ-20.2, REQ-20.3_

  - [ ]* 2.2 Write property test for phase as a pure function of elapsed time
    - Create `lib/__tests__/phaseForElapsed.property.test.ts`
    - **Property 1: Phase is a pure function of elapsed time**
    - **Validates: Requirements REQ-15.4, REQ-15.5**

  - [ ]* 2.3 Write property test for invalid config fallback
    - Create `lib/__tests__/invalidConfigFallback.property.test.ts`
    - **Property 3: Invalid configuration always falls back to beige**
    - **Validates: Requirements REQ-15.9**

  - [ ] 2.4 Implement `phaseReducer` events and Phase_Change_Event emission
    - Handle `ACTIVATE_CTA` (start timer, enter `warm`), `TICK`, `TAB_HIDDEN`, `TAB_VISIBLE`, `SKIP_INTRO`
    - Pause/resume by accumulating `pausedMs`; never count hidden time
    - Emit exactly one `Phase_Change_Event` `{ previous, next }` per transition; export a `subscribe` function for it
    - `SKIP_INTRO` and reaching total duration set `phase: "beige"` and `timer: { status: "stopped" }`; `beige` is absorbing
    - In `glitch`, ignore every event except `TICK`, `TAB_HIDDEN`, `TAB_VISIBLE`, `SKIP_INTRO` via an explicit `default` branch
    - Keep the timer stopped while the phase is `preloader`
    - _Requirements: REQ-15.3, REQ-15.5, REQ-15.6, REQ-15.8, REQ-15.10, REQ-20.4, REQ-21.3, REQ-21.4, REQ-22.1, REQ-22.2, REQ-22.8, REQ-22.9_

  - [ ]* 2.5 Write property test for one event per transition
    - Create `lib/__tests__/phaseChangeEvents.property.test.ts`
    - **Property 2: Phase changes emit exactly one event per transition, no more, no fewer**
    - **Validates: Requirements REQ-15.8**

  - [ ]* 2.6 Write property test for pause/resume
    - Create `lib/__tests__/timerPauseResume.property.test.ts`
    - **Property 6: Timer pause/resume never loses or gains elapsed time**
    - **Validates: Requirements REQ-22.1, REQ-22.2**

  - [ ]* 2.7 Write property test for the beige terminal state
    - Create `lib/__tests__/beigeAbsorbing.property.test.ts`
    - **Property 7: Beige is an absorbing terminal state**
    - **Validates: Requirements REQ-21.4, REQ-15.5**

  - [ ]* 2.8 Write property test for Skip intro
    - Create `lib/__tests__/skipIntro.property.test.ts`
    - **Property 8: Skip intro always resolves to the beige end state**
    - **Validates: Requirements REQ-22.8, REQ-22.4**
    - The `hasCompletedOpening()` assertion depends on task 3.3

  - [ ]* 2.9 Write property test for glitch event handling
    - Create `lib/__tests__/glitchEventHandling.property.test.ts`
    - **Property 9: Glitch ignores unrelated events but keeps the escape hatches working**
    - **Validates: Requirements REQ-20.4**

  - [ ] 2.10 Add `isInteractive` and the exempt-controls helper
    - Export `isInteractive(phase)` (false only for `glitch`)
    - Export `isExemptControlEnabled(phase)` (always true) and `ariaDisabledFor(phase)` (`!isInteractive(phase)`)
    - _Requirements: REQ-19.1, REQ-19.2, REQ-19.3, REQ-19.5_

  - [ ]* 2.11 Write property test for the interactivity boolean
    - Create `lib/__tests__/interactivityGate.property.test.ts`
    - **Property 10: Interactivity and its assistive-tech signal are driven by one boolean**
    - **Validates: Requirements REQ-19.1, REQ-19.3, REQ-19.5**

  - [ ]* 2.12 Write property test for exempt controls
    - Create `lib/__tests__/exemptControls.property.test.ts`
    - **Property 11: Exempt controls are always enabled regardless of phase**
    - **Validates: Requirements REQ-19.2**

- [ ] 3. Opening-completed storage
  - [ ] 3.1 Extend `lib/visitStorage.ts` and `resolveMountRoute`
    - Add `openingCompleted` to `VisitFlags`, plus `hasCompletedOpening()` / `markOpeningCompleted()` using the existing `readFlag`/`writeFlag` pattern with try/catch and in-memory `Map` fallback
    - Update `resolveMountRoute`: if `openingCompleted`, mount `dashboard` in the beige end state
    - A reload during the opening starts in `beige` with the timer stopped
    - _Requirements: REQ-22.4, REQ-22.5, REQ-22.6, REQ-22.7_

  - [ ]* 3.2 Write property test for storage failure
    - Create `lib/__tests__/openingCompletedStorage.property.test.ts`
    - **Property 17: Session-storage failure never breaks once-per-visit semantics**
    - **Validates: Requirements REQ-22.7**

  - [ ] 3.3 Call `markOpeningCompleted()` once when the phase becomes `beige`
    - In `lib/phaseMachine.ts`, record completion at the transition to `beige` (timer end or `SKIP_INTRO`)
    - _Requirements: REQ-22.4, REQ-22.8_

- [ ] 4. Per-phase audio wiring
  - [ ] 4.1 Create `lib/atmosphereAudio.ts`
    - Add `layerForPhase` (`warm→warmHum`, `dark→darkDrone`, `glitch→glitchBursts`, `recovery→recoveryHum`, `beige→warmHum`) and `onPhaseChange(previous, next, engine)` using `engine.crossfade` / `engine.playLayer` with `atmosphereConfig.audioCrossfadeMs`
    - Wrap engine calls so a throw never blocks a phase change
    - Add `pauseAmbient` / `resumeAmbient` helpers using `setAmbientGain` for tab pause, and a Skip crossfade request path using the same 2-4 s clamp
    - Expose mute and volume hooks for the Sound and Calm mode specs without implementing those controls
    - Reuse `clampCrossfadeMs`, `clampOneShotGain` from `lib/audioEngine.ts` unchanged
    - _Requirements: REQ-17.1, REQ-17.3, REQ-17.4, REQ-17.5, REQ-17.6, REQ-17.7, REQ-17.8, REQ-17.9, REQ-22.3_

  - [ ]* 4.2 Write property test for crossfade clamping
    - Create `lib/__tests__/crossfadeClamp.property.test.ts`
    - **Property 12: Audio crossfade duration is always clamped into the safe window**
    - **Validates: Requirements REQ-17.3, REQ-17.8**

  - [ ]* 4.3 Write property test for the one-shot gain cap
    - Create `lib/__tests__/glitchBurstGainCap.property.test.ts`
    - **Property 13: One-shot and glitch-burst gain never exceeds the ambient cap**
    - **Validates: Requirements REQ-17.7**

  - [ ]* 4.4 Write property test for failing audio
    - Create `lib/__tests__/audioFailureNeverBlocks.property.test.ts`
    - **Property 14: A missing or failing audio layer never blocks a phase transition**
    - **Validates: Requirements REQ-17.5, REQ-17.6**

- [ ] 5. Overlay, reduced motion and text scramble
  - [ ] 5.1 Create `lib/atmosphereOverlay.ts`
    - Implement `OverlayParams` and `overlayForPhase(phase, reduced)`: light grain and vignette for warm/recovery/beige/preloader, heavy for dark, glitch effects for non-reduced `glitch`, `signalLost: true` with static grain for reduced `glitch`
    - _Requirements: REQ-16.4, REQ-16.5, REQ-16.7, REQ-18.2, REQ-18.7, REQ-35.1_

  - [ ] 5.2 Extend `getMotionVariant` in `lib/reducedMotion.ts`
    - Add `warm`, `dark`, `glitch`, `recovery`, `beige`; reduced variants are `fade` (duration no longer than the full-motion duration, read from `atmosphereConfig`) or `none`
    - Reduced motion must not change phase timing
    - _Requirements: REQ-16.7, REQ-21.5, REQ-35.2, REQ-35.4_

  - [ ]* 5.3 Write property test for reduced-motion variants
    - Create `lib/__tests__/reducedMotionVariants.property.test.ts`
    - **Property 5: Every phase has a defined reduced-motion variant**
    - **Validates: Requirements REQ-16.7, REQ-18.7, REQ-21.5, REQ-35.1, REQ-35.4**

  - [ ]* 5.4 Write property test for reduced motion and timing
    - Create `lib/__tests__/reducedMotionTiming.property.test.ts`
    - **Property 4: Reduced motion never changes phase timing or event order**
    - **Validates: Requirements REQ-35.2**

  - [ ] 5.5 Create `lib/scrambleText.ts`
    - Implement `scrambleText(text, scrambling, seed)`: identity when `scrambling` is false; otherwise a deterministic seeded replacement from a fixed charset that preserves length and whitespace positions
    - _Requirements: REQ-18.1, REQ-18.3, REQ-18.5_

  - [ ]* 5.6 Write property test for Scramble_Text
    - Create `lib/__tests__/scrambleText.property.test.ts`
    - **Property 15: Scramble_Text is the identity function outside active glitching, and length-preserving inside it**
    - **Validates: Requirements REQ-18.1, REQ-18.3, REQ-18.5**

  - [ ] 5.7 Add the glitch flash timeline and load-time safety validation
    - In `lib/atmosphereOverlay.ts`, build a `{ atMs, colour }[]` timeline from the glitch sub-timing in config and validate it at module load with `maxFlashesInAnyWindow` and `isSaturatedRed` from `lib/flashSafety.ts`
    - _Requirements: REQ-18.6, REQ-34.1, REQ-34.2_

  - [ ]* 5.8 Write property test for glitch flash safety
    - Create `lib/__tests__/glitchFlashSafety.property.test.ts`
    - **Property 16: The glitch flash timeline always stays within the flash-safety budget**
    - **Validates: Requirements REQ-18.6, REQ-34.1, REQ-34.2**

- [ ] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 7. UI layer and DashboardShell wiring
  - [ ] 7.1 Add phase palettes and overlay CSS to `app/globals.css`
    - Confirm `.phase-warm`, `.phase-dark`, `.phase-glitch`, `.phase-recovery`, `.phase-beige` custom property sets exist (all colours as variables, one class per phase)
    - Add the colour transition using `--dark-transition-ms` and `--recovery-restore-ms` set from config, the Signal_Lost_Frame style, and `prefers-reduced-motion` rules that turn transitions into fades and keep grain static
    - Keep text contrast at least 4.5:1 and a visible focus outline in both palettes
    - _Requirements: REQ-16.1, REQ-16.2, REQ-16.3, REQ-16.6, REQ-16.7, REQ-18.8, REQ-21.2, REQ-21.5_

  - [ ] 7.2 Create `lib/phaseState.ts` with `usePhaseState()`
    - Use `useSyncExternalStore` over the reducer state; drive `TICK` with `requestAnimationFrame` while `timer.status === "running"`
    - Return `{ phase, elapsedMs, timerStatus, isInteractive }`
    - _Requirements: REQ-15.7, REQ-15.10, REQ-19.3_

  - [ ] 7.3 Create `components/dashboard/ScrambleText.tsx`
    - Render the scrambled string `aria-hidden="true"` plus a visually hidden node with the real text; `scrambling = phase === "glitch" && !reducedMotion`
    - _Requirements: REQ-18.1, REQ-18.3, REQ-18.4, REQ-18.5, REQ-18.7_

  - [ ] 7.4 Create `components/dashboard/ScreenOverlay.tsx`
    - Render the CSS / canvas 2D overlay from `overlayForPhase(phase, reduced)`; draw nothing on canvas when `glitch` is null or reduced
    - Render the Signal_Lost_Frame ("SIGNAL LOST", OSD monospace) for the whole glitch window under reduced motion and remove it on `recovery`
    - _Requirements: REQ-16.4, REQ-16.5, REQ-18.2, REQ-18.6, REQ-18.7, REQ-18.8, REQ-18.9, REQ-35.1_

  - [ ] 7.5 Wire the sequence into `components/dashboard/DashboardShell.tsx`
    - Apply the phase class on the Root_Element as the only DOM change per phase
    - Subscribe to `Phase_Change_Event` and call `onPhaseChange`; pause and restore ambient gain on tab hide/show
    - Dispatch `TAB_HIDDEN` / `TAB_VISIBLE` from `visibilitychange` (no-op if unavailable) and accept the Skip intro event via `dispatch({ type: "SKIP_INTRO", at })` without rendering a Skip control
    - Gate interactivity: block pointer events and set `aria-disabled` on Interactive_Elements while `glitch`, keep the Exempt_Controls subtree outside the blocked wrapper with focus order and outlines intact; restore within `returnToResponsiveMs` on `recovery`
    - Mount `ScreenOverlay`; wrap dashboard numbers and labels in `ScrambleText`
    - Re-read `prefers-reduced-motion` / Calm mode on change and apply within 1 s
    - Start in `beige` with the timer stopped when `resolveMountRoute` reports opening completed
    - _Requirements: REQ-15.3, REQ-15.8, REQ-15.10, REQ-16.2, REQ-17.3, REQ-19.1, REQ-19.2, REQ-19.4, REQ-19.5, REQ-21.1, REQ-21.2, REQ-21.3, REQ-22.1, REQ-22.2, REQ-22.3, REQ-22.5, REQ-22.6, REQ-22.9, REQ-35.3_

  - [ ]* 7.6 Write unit tests for the UI layer
    - Create `lib/__tests__/atmospherePalette.test.ts`: warm/dark/beige foreground and background pairs at 4.5:1 or above, and Signal_Lost_Frame contrast
    - Create `lib/__tests__/resolveMountRoute.test.ts` additions or a new file: `openingCompleted` mounts `dashboard` in beige
    - Assert a phase change touches only the root element `className`
    - _Requirements: REQ-16.1, REQ-16.2, REQ-16.6, REQ-18.8, REQ-22.5_

- [ ] 8. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 9. Follow-up: source the audio layer files
  - [ ] 9.1 Create `public/CREDITS.md`
    - Add a table with columns: layer, file, source, author, licence, URL, date obtained
    - One row per layer (warm hum, dark drone, glitch bursts, recovery hum), filled in as each file is added
    - _Requirements: REQ-17.12_

  - [ ] 9.2 Add the four audio layer files under `public/audio/`
    - Source `warm-hum`, `dark-drone`, `glitch-bursts`, `recovery-hum` as original, CC0 or licensed audio; each as Opus/OGG plus AAC fallback, normalised to the same loudness
    - Total audio at most 3 MB; paths must match `openingAssets.audio`; seamless loops (no click at the loop point)
    - Record each file's source and licence in `public/CREDITS.md`
    - _Requirements: REQ-17.2, REQ-17.10, REQ-17.11, REQ-17.12_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Property tests each live in their own file under `lib/__tests__/` and run at least 100 iterations, tagged `Feature: atmosphere-sequence, Property {n}: {title}`.
- Task 4.1 puts the phase-to-layer mapping in `lib/atmosphereAudio.ts` rather than inline in `DashboardShell`, so Property 14 can test it without React.
- The config consistency hook was left out on purpose. The "glitch lasts 30 s" half is already enforced by `validateAtmosphereConfig` (REQ-15.9) and covered by Property 3. The "meter reaches 60% at glitch start" half belongs to the Anomaly_Meter spec (REQ-23 to REQ-28), which this spec excludes. Add the hook there.
- Task 9 needs a human to choose and download or record the audio. A coding agent can create `CREDITS.md` and wire the paths.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1", "3.1", "5.5"] },
    { "id": 2, "tasks": ["2.2", "2.3", "2.4", "3.2", "4.1", "5.1", "5.6"] },
    { "id": 3, "tasks": ["2.5", "2.6", "2.7", "2.8", "2.9", "2.10", "4.2", "4.3", "4.4", "5.2", "5.7"] },
    { "id": 4, "tasks": ["2.11", "2.12", "3.3", "5.3", "5.4", "5.8"] },
    { "id": 5, "tasks": ["6"] },
    { "id": 6, "tasks": ["7.1", "7.2", "7.3", "7.4"] },
    { "id": 7, "tasks": ["7.5"] },
    { "id": 8, "tasks": ["7.6"] },
    { "id": 9, "tasks": ["8"] },
    { "id": 10, "tasks": ["9.1"] },
    { "id": 11, "tasks": ["9.2"] }
  ]
}
```
