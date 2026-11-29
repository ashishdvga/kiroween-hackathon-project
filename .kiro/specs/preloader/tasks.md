# Implementation Plan: Preloader

## Overview

The plan is TypeScript (strict) in Next.js App Router, matching the design. Pure logic comes first (reducer, loader, audio gain maths, message rotation) so it can be tested without React. Components are built next and wired into `app/page.tsx` last. Every timing, threshold, message and label is read from `config/opening.config.ts` or `content/settings.json`. Colours are CSS custom properties, and every animation has a `prefers-reduced-motion` / Calm alternative. Requirement references use the REQ-n.m form. "REQ-L.n" refers to the Loading messages section of requirements.md.

## Tasks

- [ ] 1. Set up tooling, config and shared tokens
  - [ ] 1.1 Install and configure test tooling
    - Add Vitest, React Testing Library, jsdom and `fast-check` as dev dependencies, plus a `test` script that runs once (`vitest --run`)
    - Add `vitest.config.ts` and a setup file with `matchMedia`, `sessionStorage` and `AudioContext` stubs
    - _Requirements: REQ-1.5, REQ-35_

  - [ ] 1.2 Create opening config and settings file
    - Create `config/opening.config.ts` exporting `preloaderConfig` with `minTurnOnDurationMs` (2500), `timeoutMs` (15000), `messageRotationIntervalMs`, `rotatingMessages`, `fixedWarningMessage`, `maxFlashesPerSecond` (3), `oneShotMaxDbAboveAmbient` (6) and the turn-on stage durations
    - Create `content/settings.json` with `cta.label` set to "Open Monitor"
    - Do not hardcode any of these values in components or lib code
    - _Requirements: REQ-3.2, REQ-4.3, REQ-5.7, REQ-6.1, REQ-L.3, REQ-34.5_

  - [ ] 1.3 Define preloader CSS custom properties and global styles
    - In `app/globals.css` add `--preloader-bg` (steady, non-saturated red), `--preloader-fg`, warm and dark palette variables, and a phase-class mechanism so a phase change is one class change
    - Add a global `:focus-visible` outline that is visible in both palettes
    - Add a `.tabular` utility using `font-variant-numeric: tabular-nums`
    - Add `@media (prefers-reduced-motion: reduce)` rules that disable keyframe animation for preloader classes
    - Add no keyframe that pulses `--preloader-bg`
    - _Requirements: REQ-2.4, REQ-2.5, REQ-2.6, REQ-4.5, REQ-34.4, REQ-35.3_

- [ ] 2. Implement core logic and state machines
  - [ ] 2.1 Implement `lib/preloaderMachine.ts`
    - Define `PreloaderPhase`, `PreloaderState`, `PreloaderEvent`, `initialPreloaderState(skipTurnOn)`, `preloaderReducer`, `computeProgress` and `isCtaVisible`
    - `computeProgress` rounds and clamps to 0-100, and returns 100 when `total === 0`
    - `MIN_DURATION_ELAPSED` goes `turnOn` to `ctaReady` when progress is 100, otherwise to `loading`
    - `LOADER_PROGRESS` updates progress in every phase, including `turnOn`
    - `TIMEOUT_ELAPSED` forces the CTA visible without resetting progress
    - Take timeouts and durations from `preloaderConfig`
    - _Requirements: REQ-1.3, REQ-2.1, REQ-2.2, REQ-2.3, REQ-3.3, REQ-4.1, REQ-6.1, REQ-6.2_

  - [ ]* 2.2 Write property test for progress computation
    - Own file: `lib/__tests__/computeProgress.property.test.ts`
    - **Property 1: Progress is always a valid, correctly computed percentage**
    - **Validates: Requirements REQ-2.1, REQ-2.2**

  - [ ]* 2.3 Write property test for CTA visibility
    - Own file: `lib/__tests__/ctaVisibility.property.test.ts`
    - **Property 3: CTA visibility is exactly the timeout-or-complete decision**
    - **Validates: Requirements REQ-1.3, REQ-4.1, REQ-6.1**

  - [ ]* 2.4 Write property test for turn-on minimum duration hold
    - Own file: `lib/__tests__/turnOnHold.property.test.ts`
    - **Property 4: Turn-on hold respects the minimum duration**
    - **Validates: Requirements REQ-3.2, REQ-3.3**

  - [ ]* 2.5 Write property test that resize and orientation events do not change phase or progress
    - Own file: `lib/__tests__/orientation.property.test.ts`
    - **Property 11: Orientation/resize events never mutate phase or progress**
    - **Validates: Requirements REQ-7.4**

  - [ ] 2.6 Implement `lib/visitStorage.ts` and mount routing
    - Export `hasPlayedTurnOn`, `markTurnOnPlayed`, `hasActivatedCta`, `markCtaActivated`, backed by `sessionStorage` keys `preloader:turnOnPlayed` and `preloader:ctaActivated`
    - Wrap every storage call in try/catch with an in-memory fallback
    - Export a pure `resolveMountRoute(flags)` returning `"turnOn" | "loading" | "dashboard"`
    - A same-Visit reload after CTA activation routes to `dashboard` and does not restart the timer
    - _Requirements: REQ-3.1, REQ-3.4, REQ-3.7_

  - [ ]* 2.7 Write property test for once-per-Visit turn-on
    - Own file: `lib/__tests__/turnOnOncePerVisit.property.test.ts`
    - **Property 5: Turn-on plays at most once per Visit**
    - **Validates: Requirements REQ-3.4**

  - [ ] 2.8 Implement `lib/messageRotation.ts`
    - Export pure `currentMessageIndex(elapsedMs, intervalMs, messageCount)` returning `floor(elapsedMs / intervalMs) % messageCount`
    - Guard against a non-positive interval or zero messages
    - _Requirements: REQ-L.1, REQ-L.3_

  - [ ]* 2.9 Write property test for message rotation index
    - Own file: `lib/__tests__/messageRotation.property.test.ts`
    - **Property 12: Rotating message index is a pure function of elapsed time**
    - **Validates: Requirements REQ-L.1, REQ-L.3**

  - [ ] 2.10 Implement the phase handoff in `lib/phaseMachine.ts`
    - Keep this reducer explicitly minimal. It only handles the `preloader` to `warm` transition on `ACTIVATE_CTA` and starts the Opening_Timer
    - Define only the phases `preloader` and `warm`, plus the `beige` end state used by the `dashboard` mount route, and a timer state
    - `ACTIVATE_CTA` moves `preloader` to `warm` and starts the Opening_Timer exactly once
    - A repeated `ACTIVATE_CTA` is a no-op
    - No other event starts the timer
    - The dark, glitch and recovery phases, their boundaries and the transitions out of `warm` are out of scope here. The atmosphere spec (warm, dark, glitch, recovery) will extend this file later
    - The `dashboard` mount route starts in the beige end state with the timer stopped
    - _Requirements: REQ-4.2, REQ-4.6, REQ-3.7, REQ-34.4_

  - [ ]* 2.11 Write property test that the timer never starts before CTA activation
    - Own file: `lib/__tests__/timerNotStarted.property.test.ts`
    - **Property 7: Opening_Timer never starts before CTA activation**
    - **Validates: Requirements REQ-4.2, REQ-4.6**

  - [ ]* 2.12 Write property test for CTA activation idempotence
    - Own file: `lib/__tests__/ctaActivation.property.test.ts`
    - **Property 8: CTA activation transitions phase and starts the timer exactly once**
    - **Validates: Requirements REQ-4.6**

- [ ] 3. Implement the asset loader
  - [ ] 3.1 Implement `lib/assetLoader.ts`
    - Export `buildManifest()`, which includes fonts, screen-texture overlays, globe textures, globe geometry, `places.json` and every opening audio file, and excludes post-opening assets
    - Export `loadAssets(manifest, onSettle)`. Each fetch resolves to `{ url, ok }` and never rejects
    - `onSettle` fires once per file with a strictly increasing settled count
    - Add a module-level asset cache so late-arriving assets are available to the dashboard without restarting the Preloader
    - For audio, choose the Opus/OGG URL, with the AAC URL for Safari
    - _Requirements: REQ-1.1, REQ-1.2, REQ-1.4, REQ-1.6, REQ-2.2, REQ-2.3, REQ-5.8, REQ-6.5_

  - [ ]* 3.2 Write property test for settle behaviour with failures
    - Own file: `lib/__tests__/assetLoader.property.test.ts`
    - **Property 2: Failed assets still settle and loading continues**
    - **Validates: Requirements REQ-1.6**

  - [ ] 3.3 Add a build-time asset budget check
    - Create `scripts/check-asset-budget.ts` and an npm script
    - It sums the manifest files and fails if the total exceeds 8 MB, audio exceeds 3 MB or the globe texture exceeds 1 MB
    - _Requirements: REQ-1.5_

  - [ ]* 3.4 Write unit tests for the asset loader
    - Own file: `lib/__tests__/assetLoader.test.ts`
    - Manifest excludes a post-opening fixture and has one or more entries per category (REQ-1.2, REQ-1.4)
    - An asset resolving after the timeout is stored in the cache without a Preloader remount (REQ-6.5)
    - _Requirements: REQ-1.2, REQ-1.4, REQ-6.5_

  - [ ] 3.5 Create placeholder opening assets and credits file
    - This task must be done before 3.1, 3.3 and 3.4, because the loader and the budget check need real files to load and measure. The dependency graph schedules it first
    - Fonts: add a small open-licence monospace font to `public/fonts/`, or record a system-font fallback in the credits file and leave the manifest font list empty
    - Screen-texture overlays: add one or more small original or CC0 images (grain, scanlines) to `public/textures/`
    - Globe texture: add one original or CC0 image of 1 MB or less to `public/textures/`
    - Globe geometry: add minimal geometry only if the globe needs a file, otherwise record that it is generated in code
    - Places: add a stub compiled `public/places.json` built from two or three sample files in `content/places/`, each one JSON per place
    - Audio: add placeholders in `public/audio/` for the Static_Hiss, the CRT click and the warm-phase layer, each as Opus/OGG with an AAC fallback, totalling 3 MB or less and normalised to the same loudness
    - Record the source and licence of every file in `public/CREDITS.md`
    - Define the preload manifest paths in `config/opening.config.ts` from these files, so `buildManifest()` in 3.1 reads them and no component hardcodes a path
    - All opening assets together must total 8 MB or less
    - _Requirements: REQ-1.1, REQ-1.2, REQ-1.5, REQ-5.8_

- [ ] 4. Implement the audio engine
  - [ ] 4.1 Implement `lib/audioEngine.ts`
    - `AudioEngine` with one GainNode per layer, `startStaticHiss`, `unlock`, `playLayer`, `stopLayer`, `crossfade`, `setAmbientGain` and `playOneShot`
    - Export pure `clampOneShotGain(ambientGain, requestedGain, maxDb)` and use it in `playOneShot` with `oneShotMaxDbAboveAmbient` from config
    - The pre-click hiss uses a looping `HTMLAudioElement`. A rejected `play()` is swallowed with no UI error
    - `unlock()` creates or resumes the AudioContext and is called synchronously inside the CTA click and touch handler
    - On CTA activation: stop the hiss, play the CRT click, then start the warm layer
    - `playLayer` on a missing or failed layer is a silent no-op
    - If `new AudioContext()` throws, the engine becomes a no-op with the same interface
    - Crossfades use gain ramps over 2-4 s with no clicks
    - _Requirements: REQ-5.1, REQ-5.2, REQ-5.3, REQ-5.4, REQ-5.5, REQ-5.6, REQ-5.7, REQ-5.8, REQ-6.3, REQ-6.4, REQ-7.5_

  - [ ]* 4.2 Write property test for one-shot gain clamp
    - Own file: `lib/__tests__/clampOneShotGain.property.test.ts`
    - **Property 9: One-shot gain never exceeds the configured headroom**
    - **Validates: Requirements REQ-5.7**

  - [ ]* 4.3 Write property test for missing audio layers
    - Own file: `lib/__tests__/missingLayers.property.test.ts`
    - **Property 10: Missing audio layers never throw and never play**
    - **Validates: Requirements REQ-6.3**

  - [ ]* 4.4 Write unit tests for the audio engine
    - Own file: `lib/__tests__/audioEngine.test.ts`
    - A rejected hiss `play()` produces no throw and no UI state (REQ-5.2)
    - On CTA activation, `unlock` runs first, then hiss stop, click and warm layer in that order (REQ-5.3 to REQ-5.6)
    - A throwing AudioContext constructor leaves every method callable (REQ-6.4)
    - A touch event on the CTA calls `unlock` in the same handler (REQ-7.5)
    - _Requirements: REQ-5.2, REQ-5.3, REQ-5.4, REQ-5.5, REQ-5.6, REQ-6.4, REQ-7.5_

- [ ] 5. Implement flash safety and reduced-motion helpers
  - [ ] 5.1 Implement `lib/flashSafety.ts`
    - Export a function that builds the luminance-flash timeline from the turn-on stage durations in `preloaderConfig`
    - Export `maxFlashesInAnyWindow(timeline, windowMs)`
    - Export a dev and build assertion that the result is at most `maxFlashesPerSecond`
    - The timeline contains no saturated red flash
    - _Requirements: REQ-3.6, REQ-34.1, REQ-34.2_

  - [ ]* 5.2 Write property test for flash budget
    - Own file: `lib/__tests__/flashSafety.property.test.ts`
    - **Property 6: No animation timeline exceeds the flash-safety budget**
    - **Validates: Requirements REQ-3.6, REQ-34.1**

  - [ ] 5.3 Implement `lib/reducedMotion.ts`
    - Export `useReducedMotionMode()`. It is true when `prefers-reduced-motion: reduce` matches or Calm mode is on
    - Treat a missing `matchMedia` as false
    - Export `getMotionVariant(phase, reduced)` mapping `turnOn`, message rotation and `ctaReady` entrance to a defined non-animated or fade variant
    - _Requirements: REQ-3.5, REQ-L.4, REQ-35.3_

  - [ ]* 5.4 Write property test for reduced-motion coverage
    - Own file: `lib/__tests__/reducedMotion.property.test.ts`
    - **Property 13: Every phase has a defined Reduced_Motion_Mode alternative**
    - **Validates: Requirements REQ-3.5, REQ-L.4, REQ-35.3**

- [ ] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 7. Build preloader components
  - [ ] 7.1 Implement `components/preloader/TurnOnSequence.tsx`
    - Play black, thin centre line, vertical expand, static noise, then stabilise into the Loading_Screen, with durations from `preloaderConfig`
    - Start the Static_Hiss when static first appears, through the audio engine, with the visual independent of audio success
    - Call `markTurnOnPlayed()` once it has played
    - Under reduced motion, render a fade from black to the Loading_Screen background instead
    - _Requirements: REQ-3.1, REQ-3.2, REQ-3.5, REQ-3.6, REQ-5.1, REQ-5.2, REQ-7.1, REQ-35.3_

  - [ ] 7.2 Implement `components/preloader/LoadingScreen.tsx`
    - Show Progress_Value with `.tabular`, derived only from loader progress
    - Use the steady `--preloader-bg` background with no animation
    - Show one rotating message via `currentMessageIndex` and the fixed content-warning line without rotation, all text from `preloaderConfig`
    - Under reduced motion, swap messages with no transition
    - Keep the progress value at the value reached when the timeout fires
    - _Requirements: REQ-2.1, REQ-2.3, REQ-2.4, REQ-2.5, REQ-2.6, REQ-6.2, REQ-L.1, REQ-L.2, REQ-L.3, REQ-L.4_

  - [ ] 7.3 Implement `components/preloader/Cta.tsx`
    - Use a native `<button>` with its label from `content/settings.json`
    - Move focus to it on mount
    - Use a visible `:focus-visible` outline and a hit target of at least 44 by 44 CSS px
    - Operable by mouse, touch and keyboard
    - The click handler calls `audioEngine.unlock()` synchronously first, then dispatches `CTA_ACTIVATED`
    - Use the reduced-motion variant for its entrance
    - _Requirements: REQ-4.3, REQ-4.4, REQ-4.5, REQ-4.7, REQ-5.3, REQ-7.2, REQ-7.5_

  - [ ] 7.4 Implement `components/preloader/Preloader.tsx`
    - Read `visitStorage` in a `useState` initializer using `resolveMountRoute`, to avoid a wrong-phase flash
    - Own `useReducer(preloaderReducer)`
    - Start `loadAssets` and the timeout timer on mount, using durations from config
    - Fire `MIN_DURATION_ELAPSED`, `LOADER_PROGRESS` and `TIMEOUT_ELAPSED`
    - Render the sub-component for the current phase and show the CTA only when `isCtaVisible`
    - On `CTA_ACTIVATED`: call `markCtaActivated()`, dispatch `ACTIVATE_CTA` to the phase machine, stop the hiss, play the CRT click, start the warm layer, then cut to the dashboard
    - In the `dashboard` route, skip the turn-on, loading screen and CTA, load assets in the background and leave audio off
    - Orientation and resize must not restart the sequence or reset progress
    - _Requirements: REQ-1.1, REQ-1.3, REQ-3.3, REQ-3.4, REQ-3.7, REQ-4.1, REQ-4.2, REQ-4.6, REQ-5.4, REQ-5.5, REQ-5.6, REQ-6.1, REQ-6.4, REQ-7.4_

  - [ ]* 7.5 Write unit tests for preloader components
    - Own file: `components/preloader/__tests__/preloader.test.tsx`
    - Use `describe.each(["normal", "reduced"])` so the calm alternative is covered
    - Mount routing: first Visit shows turn-on, turn-on-played shows loading, CTA-activated shows dashboard with timer stopped and audio off (REQ-3.1, REQ-3.4, REQ-3.7)
    - Turn-on stage order and minimum duration, using fake timers (REQ-3.1, REQ-3.2)
    - The fixed warning is always present and never rotates, and progress uses tabular figures (REQ-2.4, REQ-L.2)
    - The CTA is hidden until the CTA condition holds, gets focus on mount, uses the label from settings and is at least 44 by 44 px (REQ-4.1, REQ-4.3, REQ-4.7, REQ-7.2)
    - The timeout reveals the CTA at the progress reached (REQ-6.1, REQ-6.2)
    - _Requirements: REQ-2.4, REQ-3.1, REQ-3.2, REQ-3.4, REQ-3.5, REQ-3.7, REQ-4.1, REQ-4.3, REQ-4.7, REQ-6.1, REQ-6.2, REQ-7.2, REQ-L.2, REQ-35.3_

  - [ ]* 7.6 Write contrast test for preloader palette
    - Own file: `components/preloader/__tests__/contrast.test.ts`
    - Compute the WCAG contrast ratio between `--preloader-bg` and `--preloader-fg` from `app/globals.css` and assert at least 4.5:1
    - Assert the same for the warm palette and the dark palette text and background variables
    - Assert that no keyframe animates `--preloader-bg`
    - _Requirements: REQ-2.5, REQ-2.6_

- [ ] 8. Wire into the app
  - [ ] 8.3 Implement `components/dashboard/DashboardShell.tsx`
    - This task must be done before 8.1, which imports the shell. The dependency graph schedules it first
    - Build a minimal shell that the CTA click cuts to
    - Apply the phase class on the root element: `warm` after CTA activation, and the beige end state for the same-Visit reload route
    - Read the phase and timer state from `lib/phaseMachine.ts`
    - Render an empty placeholder area for the globe and another for the meter, which later specs fill in
    - The shell must not start the Opening_Timer itself and must not restart it on reload
    - Add no globe, no atmosphere phases and no meter logic
    - _Requirements: REQ-4.6, REQ-5.6, REQ-3.7_

  - [ ] 8.1 Wire the Preloader into `app/page.tsx` and `app/layout.tsx`
    - Render `<Preloader>` as the first screen and hand off to `DashboardShell` (from `components/dashboard/DashboardShell.tsx`) on `ACTIVATE_CTA`
    - Apply the phase class on the root element so a phase change is one class change
    - Keep post-opening assets out of the preload manifest
    - Ensure the preloader renders at 320 px width and above
    - _Requirements: REQ-1.4, REQ-3.7, REQ-4.6, REQ-7.1, REQ-34.4_

  - [ ]* 8.2 Write integration tests for the full preloader flow
    - Own file: `app/__tests__/preloaderFlow.test.tsx`
    - Complete loading, then turn-on minimum, then CTA, then click: assert the order unlock, hiss stop, click and warm layer, and that the phase becomes `warm` with the timer started
    - Slow loading: the CTA appears at the timeout with the partial progress shown
    - Failed audio and a blocked AudioContext: the flow still completes with no visible error
    - Reload after activation: no turn-on, no loading screen, no CTA
    - _Requirements: REQ-3.7, REQ-4.6, REQ-5.3, REQ-5.4, REQ-5.5, REQ-5.6, REQ-6.1, REQ-6.3, REQ-6.4_

- [ ] 9. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability. Cite REQ numbers in commit messages too
- Property tests each live in their own file so they can run in parallel waves
- The CTA label is "Open Monitor", resolved in design.md and stored in `content/settings.json`

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["2.1", "2.6", "2.8", "2.10", "3.5", "4.1", "5.1", "5.3"] },
    { "id": 3, "tasks": ["3.1", "2.2", "2.3", "2.4", "2.5", "2.7", "2.9", "2.11", "2.12", "4.2", "4.3", "4.4", "5.2", "5.4"] },
    { "id": 4, "tasks": ["3.2", "3.3", "3.4"] },
    { "id": 5, "tasks": ["6"] },
    { "id": 6, "tasks": ["7.1", "7.2", "7.3", "8.3"] },
    { "id": 7, "tasks": ["7.4"] },
    { "id": 8, "tasks": ["7.5", "7.6", "8.1"] },
    { "id": 9, "tasks": ["8.2"] },
    { "id": 10, "tasks": ["9"] }
  ]
}
```
