# Implementation Plan: Preloader

## Overview

The plan is TypeScript (strict) in Next.js App Router, matching the revised requirements.md and design.md and the built code. The Preloader is a steady red Loading_Screen with a paced Counter, three rotating Subtitles and a looping `preloaderMusic` layer. It cuts to the dashboard automatically. There is no turn-on animation, no CTA and no Jingle. Every timing, threshold, message and label is read from `config/opening.config.ts` or `content/settings.json`. Colours are CSS custom properties, and every animation has a `prefers-reduced-motion` / Calm alternative. Requirement references use the REQ-n.m form. "REQ-L.n" refers to the Loading messages section and "Mount routes n" to the Mount routes section of requirements.md.

Tasks 1 to 9 are the original build. Tasks 10 and 11 record what was later built and what is still open. A `[x]` on a task labelled **Superseded** means the task is closed. Its work was built and then replaced, or it will never be built, and it must not be implemented or re-run. Each superseded task names its replacement.

## Tasks

- [x] 1. Set up tooling, config and shared tokens
  - [x] 1.1 Install and configure test tooling
    - Add Vitest, React Testing Library, jsdom and `fast-check` as dev dependencies, plus a `test` script that runs once (`vitest --run`)
    - Add `vitest.config.ts` and a setup file with `matchMedia`, `sessionStorage` and `AudioContext` stubs
    - _Requirements: REQ-1.5, REQ-35_

  - [x] 1.2 Create opening config and settings file
    - Created `config/opening.config.ts` with `preloaderConfig` and `content/settings.json`
    - **Superseded in part:** the 15 s `timeoutMs`, `minTurnOnDurationMs`, the turn-on stage durations, `fixedWarningMessage` and the `cta.label` setting. The config now holds `timeoutMs` 45000, `loadingMinDurationMs`, `holdPercent`, `loadPacing`, `finishDurationMs`, three `rotatingMessages` and `messageRotationIntervalMs` (see 10.1). Unused turn-on and CTA values are removed in 13.3
    - _Requirements: REQ-6.2, REQ-L.3, REQ-34.5_

  - [x] 1.3 Define preloader CSS custom properties and global styles
    - In `app/globals.css`: `--preloader-bg`, `--preloader-fg`, warm and dark palette variables, the phase-class mechanism, a global `:focus-visible` outline, the `.tabular` utility and reduced-motion rules for preloader classes
    - No keyframe pulses `--preloader-bg`
    - _Requirements: REQ-2.7, REQ-2.8, REQ-34.4, REQ-35.3_

- [x] 2. Implement core logic and state machines
  - [x] 2.1 Implement `lib/preloaderMachine.ts`
    - Built with `computeProgress`, `preloaderReducer`, `initialPreloaderState`
    - **Superseded in part:** the `turnOn` phase, `MIN_DURATION_ELAPSED` and `isCtaVisible` are no longer used by the Preloader. `Preloader` calls `initialPreloaderState(true)`, and `LOADER_PROGRESS` at 100 or `TIMEOUT_ELAPSED` moves `loading` to `ctaReady`, which now means "enter the dashboard". The unused parts are removed in 13.3
    - _Requirements: REQ-2.1, REQ-4.1, REQ-6.1_

  - [x] 2.2 Write property test for progress computation
    - Own file: `lib/__tests__/computeProgress.property.test.ts`
    - **Property 1: Progress mapping is a valid percentage**
    - **Validates: Requirements REQ-2.1**

  - [x] 2.3 Write property test for CTA visibility
    - Own file: `lib/__tests__/ctaVisibility.property.test.ts`
    - **Superseded (old Property 3 wording):** the test checks `isCtaVisible`, which the component no longer calls. Replaced by 13.1, which rewrites it as the new Property 3

  - [x] 2.4 Write property test for turn-on minimum duration hold
    - Own file: `lib/__tests__/turnOnHold.property.test.ts`
    - **Superseded (old Property 4, removed):** REQ-3 (turn-on) is removed. The minimum time on screen is covered by Property 16 in `loadProgress.property.test.ts`. The test file is deleted in 13.2

  - [x] 2.5 Write property test that resize and orientation events do not change phase or progress
    - **Superseded:** moved to 12.5, which keeps the same property against the current reducer

  - [x] 2.6 Implement `lib/visitStorage.ts` and mount routing
    - Built with `hasActivatedCta`, `markCtaActivated`, `resolveMountRoute` and the in-memory fallback
    - **Superseded in part:** `hasPlayedTurnOn`, `markTurnOnPlayed` and the `"turnOn"` route result are unused. They are removed in 13.3. The route behaviour is covered by 12.8
    - _Requirements: Mount routes 3, Mount routes 4_

  - [x] 2.7 Write property test for once-per-Visit turn-on
    - Own file: `lib/__tests__/turnOnOncePerVisit.property.test.ts`
    - **Superseded (old Property 5, removed):** once-per-Visit entry is Property 14 (12.8). The test file is deleted in 13.2

  - [x] 2.8 Implement `lib/messageRotation.ts`
    - Pure `currentMessageIndex(elapsedMs, intervalMs, messageCount)`
    - _Requirements: REQ-L.1, REQ-L.3_

  - [x] 2.9 Write property test for message rotation index
    - **Superseded:** moved to 12.6

  - [x] 2.10 Implement the phase handoff in `lib/phaseMachine.ts`
    - Minimal reducer: `ACTIVATE_CTA` moves `preloader` to `warm` and starts the Opening_Timer exactly once
    - The event name `ACTIVATE_CTA` is historical and now means "enter the dashboard"
    - _Requirements: REQ-4.3, REQ-4.4_

  - [x] 2.11 Write property test that the timer never starts before dashboard entry
    - Own file: `lib/__tests__/timerNotStarted.property.test.ts`
    - **Property 7: Opening_Timer never starts before Dashboard_Entry**
    - Still valid. Wording and mount-route coverage are refreshed in 13.1
    - **Validates: Requirements REQ-4.4, Mount routes 6**

  - [x] 2.12 Write property test for CTA activation idempotence
    - **Superseded:** moved to 12.3 (Property 8, entry transitions once)

- [x] 3. Implement the asset loader
  - [x] 3.1 Implement `lib/assetLoader.ts`
    - Built `buildManifest()`, `loadAssets()` and the module-level cache. Failed fetches settle
    - _Requirements: REQ-1.2, REQ-1.3, REQ-1.5, REQ-1.6, REQ-6.4_

  - [x] 3.2 Write property test for settle behaviour with failures
    - **Superseded:** moved to 12.9

  - [x] 3.3 Add a build-time asset budget check
    - `scripts/check-asset-budget.ts` and an npm script assert the 8 MB, 3 MB and 1 MB budgets
    - _Requirements: REQ-1.4_

  - [x] 3.4 Write unit tests for the asset loader
    - **Superseded:** moved to 12.9

  - [x] 3.5 Create placeholder opening assets and credits file
    - Fonts, textures, the stub `places.json`, audio placeholders and `public/CREDITS.md`
    - **Superseded in part:** the Static_Hiss and CRT-click placeholders stay. The Jingle placeholder planned in old 10.3 is never built
    - _Requirements: REQ-1.2, REQ-1.4_

- [x] 4. Implement the audio engine
  - [x] 4.1 Implement `lib/audioEngine.ts`
    - Built `AudioEngine`, `clampOneShotGain`, layer handling with one GainNode per layer, and silent failure
    - **Superseded in part:** the `HTMLAudioElement` pre-click hiss and the CTA-time `unlock()`. The engine is now created and unlocked in the Landing_Click (see 10.4)
    - _Requirements: REQ-5.1, REQ-5.6, REQ-5.8, REQ-5.9_

  - [x] 4.2 Write property test for one-shot gain clamp
    - Own file: `lib/__tests__/clampOneShotGain.property.test.ts`
    - **Property 9: One-shot gain never exceeds the configured headroom**
    - **Validates: Requirements REQ-5.6**

  - [x] 4.3 Write property test for missing audio layers
    - **Superseded:** moved to 12.4

  - [x] 4.4 Write unit tests for the audio engine
    - **Superseded:** the old cases (rejected hiss `play()`, CTA unlock) no longer apply. Music lifecycle cases are in 12.10

- [x] 5. Implement flash safety and reduced-motion helpers
  - [x] 5.1 Implement `lib/flashSafety.ts`
    - **Superseded (old Property 6, removed):** the turn-on timeline no longer exists. The Loading_Screen background is steady (REQ-2.8). The file stays unused until 13.3 deletes it

  - [x] 5.2 Write property test for flash budget
    - **Superseded:** not built and not needed. The Loading_Screen has no animated luminance

  - [x] 5.3 Implement `lib/reducedMotion.ts`
    - `useReducedMotionMode()` and `getMotionVariant`
    - _Requirements: REQ-L.4, REQ-35.3_

  - [x] 5.4 Write property test for reduced-motion coverage
    - **Superseded:** moved to 12.7

- [x] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Build preloader components
  - [x] 7.1 Implement `components/preloader/TurnOnSequence.tsx`
    - **Superseded (REQ-3 removed):** built, then unused by the Preloader. The file is deleted in 13.3

  - [x] 7.2 Implement `components/preloader/LoadingScreen.tsx`
    - Built and later reworked for the Figma layout (see 10.2 and 10.3)
    - _Requirements: REQ-2.1, REQ-2.7, REQ-L.1_

  - [x] 7.3 Implement `components/preloader/Cta.tsx`
    - **Superseded (REQ-4 CTA removed):** the component is not built in the current code. Replaced by the auto-cut in 10.6

  - [x] 7.4 Implement `components/preloader/Preloader.tsx`
    - Built, then reworked. The current behaviour is recorded in 10.2 to 10.7
    - _Requirements: REQ-4.1, REQ-4.3, REQ-6.1_

  - [x] 7.5 Write unit tests for preloader components
    - **Superseded:** the old cases (turn-on stages, CTA focus, 15 s timeout) no longer apply. Replaced by 12.10

  - [x] 7.6 Write contrast test for preloader palette
    - **Superseded:** replaced by 16.1, which carries the Figma glow exception

- [x] 8. Wire into the app
  - [x] 8.3 Implement `components/dashboard/DashboardShell.tsx`
    - Minimal shell with the phase class, globe and meter placeholders, and no timer logic of its own
    - _Requirements: REQ-4.4, Mount routes 4_

  - [x] 8.1 Wire the Preloader into `app/page.tsx` and `app/layout.tsx`
    - Built. `app/page.tsx` now mounts `LandingGate` client-only. See 10.7
    - _Requirements: REQ-1.3, REQ-7.1, REQ-34.4_

  - [x] 8.2 Write integration tests for the full preloader flow
    - **Superseded:** moved to 12.11 with the current flow

- [x] 9. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Revised Preloader (already built, matches requirements.md and design.md)
  - [x] 10.1 Paced counter model in `lib/loadProgress.ts`
    - `createLoadKnots` builds 7 to 11 random uneven segments from (0, 0) to (9000 ms, 95%). `loadProgressAt` interpolates, holds at 95% until ready and runs the 500 ms Finish_Ramp
    - Config comes from `preloaderConfig` (`loadingMinDurationMs`, `holdPercent`, `loadPacing`, `finishDurationMs`)
    - Property tests in `lib/__tests__/loadProgress.property.test.ts` cover Properties 16, 17 and 18, plus an example check of Property 19 with `readyAtMs = 0`
    - **Validates: Requirements REQ-2.2, REQ-2.3, REQ-2.4, REQ-2.5, REQ-2.6**

  - [x] 10.2 `LoadingScreen` per the Figma frames
    - `.preloader-*` CSS: `.preloader-screen` with `preloader-bg.jpg`, a fixed 450 by 240 px `.preloader-column`, a 150 px Counter in white at 80% opacity with glow, a 20 px `#FFCD62` Subtitle, 90 px and 14 px below 480 px width
    - VCR OSD Mono loaded from `font-files/`, tabular figures, `role="progressbar"`, no background animation
    - _Requirements: REQ-2.7, REQ-2.8, REQ-7.1, REQ-7.2, Loading screen layout 1, 2, 3, 4, 5_

  - [x] 10.3 Three rotating Subtitles every 3 s
    - Texts and the 3 s interval come from `preloaderConfig`. `currentMessageIndex` picks the Subtitle, and the swap is text-only under Reduced_Motion_Mode
    - _Requirements: REQ-L.1, REQ-L.2, REQ-L.3, REQ-L.4_

  - [x] 10.4 Shared audio engine from the Landing_Click
    - `getSharedAudioEngine()` returns one instance. `LandingGate` calls `unlock()` synchronously in the click handler and passes the same engine to the Preloader and the dashboard
    - A blocked or missing `AudioContext` leaves the engine silent with no visible error
    - _Requirements: REQ-5.1, REQ-5.9, REQ-7.5, Mount routes 2_

  - [x] 10.5 `preloaderMusic` layer
    - Looping layer in `audioConfig.layers` (gain 0.3) with its own GainNode, sourced from `public/audio/preloader-music.mp3`. Started on Preloader mount, stopped at Dashboard_Entry before the CRT click and warm hum
    - `stopLayer` clears the wanted flag so a late decode cannot start the music after the cut
    - CREDITS entry added with the licence marked as unconfirmed (see 15.2)
    - _Requirements: REQ-5.2, REQ-5.3, REQ-5.4, REQ-5.5, REQ-5.8_

  - [x] 10.6 Auto-cut to the dashboard without a CTA
    - When the reducer reaches `ctaReady`, `Preloader` calls `handleActivate()` once. It marks the Visit flag, dispatches `ACTIVATE_CTA` and runs `activateFromCta()`. `DashboardShell` then renders in place
    - _Requirements: REQ-4.1, REQ-4.2, REQ-4.3, REQ-4.4_

  - [x] 10.7 Instant appearance and landing-page preloading
    - `PreloaderRoot` and `Preloader` are statically imported. `Landing` starts `startDashboardLoad()`, fetches `preloader-bg.jpg` and loads the VCR font on mount, so the Loading_Screen paints on the next frame
    - Mount routes: first Visit and reload before entry show the Landing_Page. A reload after entry shows the restored beige dashboard with the loader running in the background and the timer stopped
    - _Requirements: REQ-1.1, REQ-3.1, REQ-3.2, Mount routes 1, 3, 4, 5, 6_

- [ ] 11. Align the 45 s Safety_Cap with REQ-6.1
  - [ ] 11.1 Run the Finish_Ramp before entering at the cap
    - **Decision: keep REQ-6.1 and change the code.** The requirement is the stated behaviour, and a Counter that jumps from its current value to the dashboard is the worse experience. Relaxing the requirement would also leave the Counter stuck below 100% at the cut. Design.md "Known gap" and Open Items are updated to match when this task is done
    - In `components/preloader/Preloader.tsx`, when the `timeoutMs` timer fires, set `readyAt` to the current elapsed time instead of dispatching `TIMEOUT_ELAPSED` immediately. `loadProgressAt` then treats the Counter as ready, and the Finish_Ramp runs from its next value to 100% over `finishDurationMs`. The existing 100% path performs the cut
    - Make the ramp start from the value currently shown, so the Counter never decreases. If the cap fires before the 9 s climb ends, which cannot happen with the 45 s cap, the Counter still never exceeds the Hold_Value before the ramp
    - Keep `TIMEOUT_ELAPSED` in the reducer as a fallback dispatched `finishDurationMs` after the cap, so a stalled animation frame cannot trap the visitor
    - Count the cap from Preloader_Appearance and not from the Landing_Page mount
    - _Requirements: REQ-2.6, REQ-6.1, REQ-6.2_

  - [ ]* 11.2 Write unit tests for the Safety_Cap
    - Own file: `components/preloader/__tests__/safetyCap.test.tsx`, with fake timers
    - With `startDashboardLoad` never resolving, the Counter holds at 95% until 45 s, then reaches 100% within `finishDurationMs` and the dashboard renders
    - A Preloader mounted 10 s after the Landing_Page cuts at 45 s after its own mount
    - An asset settling after the cap does not restart the Preloader
    - _Requirements: REQ-6.1, REQ-6.2, REQ-6.4_

- [ ] 12. Property and example tests for kept and new properties
  - [ ]* 12.1 Write property test for the Finish_Ramp
    - Own file: `lib/__tests__/finishRamp.property.test.ts`
    - **Property 19: The Finish_Ramp runs from 95 to 100 after both conditions hold**
    - Generate `readyAtMs` in `[0, 120000]` and `t` in `[0, 130000]`, with `finishStart = max(9000, readyAtMs)`. Assert 95 on `[9000, finishStart]`, linear rise to 100 at `finishStart + 500`, and 100 after
    - **Validates: Requirements REQ-2.4, REQ-2.5**

  - [x] 12.2 Write property test for entry only at 100% or at the cap
    - **Superseded:** covered by the rewrite of `ctaVisibility.property.test.ts` in 13.1 (Property 3)

  - [ ]* 12.3 Write property test for entry transition idempotence
    - Own file: `lib/__tests__/dashboardEntry.property.test.ts`
    - **Property 8: Dashboard_Entry transitions phase and starts the timer exactly once**
    - **Validates: Requirements REQ-4.3**

  - [ ]* 12.4 Write property test for missing audio layers
    - Own file: `lib/__tests__/missingLayers.property.test.ts`
    - **Property 10: A missing music layer never throws and never plays**
    - Include `preloaderMusic` in the failed-layer set and an engine with no `AudioContext`
    - **Validates: Requirements REQ-5.8, REQ-5.9, REQ-6.3**

  - [ ]* 12.5 Write property test that resize and orientation events do not change phase or progress
    - Own file: `lib/__tests__/orientation.property.test.ts`
    - **Property 11: Orientation and resize events never mutate phase or progress**
    - **Validates: Requirements REQ-7.4**

  - [ ]* 12.6 Write property test for message rotation index
    - Own file: `lib/__tests__/messageRotation.property.test.ts`
    - **Property 12: Rotating message index is a pure function of elapsed time**
    - **Validates: Requirements REQ-L.1**

  - [ ]* 12.7 Write property test for Reduced_Motion_Mode text swaps
    - Own file: `lib/__tests__/reducedMotion.property.test.ts`
    - **Property 13: Reduced_Motion_Mode swaps text without transitions**
    - Render the Counter for generated values in `[0, 100]`, and check the reduced-motion CSS rules define no animation or transition for the Counter and Subtitle
    - **Validates: Requirements REQ-2.10, REQ-L.4, REQ-35.3**

  - [ ]* 12.8 Write property test for mount route resolution
    - Own file: `lib/__tests__/mountRoute.property.test.ts`
    - **Property 14: Mount route depends only on CTA activation**
    - Use `fc.record` of booleans for `turnOnPlayed` and `ctaActivated`. After 13.3 removes the turn-on flag, generate only `ctaActivated`
    - **Validates: Requirements Mount routes 1, Mount routes 3, Mount routes 4**

  - [ ]* 12.9 Write property and unit tests for the asset loader
    - Own files: `lib/__tests__/assetLoader.property.test.ts` and `lib/__tests__/assetLoader.test.ts`
    - **Property 2: Failed assets still settle and loading continues**, with a mocked `fetch`
    - Unit cases: the manifest has entries for each category and excludes a post-opening fixture, and an asset resolving late is stored in the cache without a Preloader remount
    - **Validates: Requirements REQ-1.2, REQ-1.3, REQ-1.5, REQ-6.4**

  - [ ]* 12.10 Write example tests for the Preloader components
    - Own file: `components/preloader/__tests__/preloader.test.tsx`, using `describe.each(["normal", "reduced"])`
    - Music lifecycle: `playLayer("preloaderMusic")` on mount, and `stopLayer("preloaderMusic")` before the CRT click and warm hum at Dashboard_Entry
    - Cut at 100%: with `startDashboardLoad` resolved at once, the Counter shows 95% at 9 s and the dashboard renders at about 9.5 s. The Counter never decreases
    - `LoadingScreen`: tabular figures, a fixed column height when the Subtitle changes, text swaps with no transition under reduced motion, no `animation` on the background, no CTA or "Open Monitor" element
    - Mount routes: a reload with the visit flag set renders `DashboardShell`, plays no music and starts no timer
    - _Requirements: REQ-2.7, REQ-2.8, REQ-2.10, REQ-4.2, REQ-5.2, REQ-5.4, REQ-5.5, Mount routes 4, Mount routes 6_

  - [ ]* 12.11 Write integration tests for the full flow
    - Own file: `app/__tests__/preloaderFlow.test.tsx`
    - First Visit shows the Landing_Page. The Landing_Click creates and unlocks one engine and mounts the Preloader with the same instance
    - A reload before entry shows the Landing_Page again. A reload after entry mounts the beige dashboard with the timer stopped and no engine
    - A failed music file and a blocked `AudioContext` complete the flow with no visible error
    - _Requirements: REQ-4.1, REQ-5.1, REQ-5.8, REQ-5.9, Mount routes 1, 2, 3, 4, 5_

- [ ] 13. Cleanup of stale tests and unused files
  - [ ] 13.1 Update the stale property tests that still describe valid properties
    - Rewrite `lib/__tests__/ctaVisibility.property.test.ts` as `lib/__tests__/preloaderEntry.property.test.ts`: for sequences of `LOADER_PROGRESS` and `TIMEOUT_ELAPSED` events from `initialPreloaderState(true)`, the phase is `ctaReady` if and only if progress 100 or a timeout occurred. Remove `isCtaVisible` from the test. Delete the old file
    - **Property 3: Dashboard entry happens only at 100% or at the cap**
    - Update `lib/__tests__/timerNotStarted.property.test.ts` to cover the `dashboard` mount route and drop turn-on and CTA wording
    - **Property 7: Opening_Timer never starts before Dashboard_Entry**
    - **Validates: Requirements REQ-4.1, REQ-4.4, REQ-6.1, Mount routes 6**

  - [ ] 13.2 Delete the stale tests for removed requirements
    - Delete `lib/__tests__/turnOnHold.property.test.ts` (old Property 4) and `lib/__tests__/turnOnOncePerVisit.property.test.ts` (old Property 5)
    - Run the test suite to confirm that nothing else imports them
    - _Requirements: REQ-3.1_

  - [ ] 13.3 Remove the unused turn-on and CTA code
    - Delete `components/preloader/TurnOnSequence.tsx`. A search confirmed that nothing else imports it
    - **Keep `lib/flashSafety.ts` and its test `lib/__tests__/flashSafety.property.test.ts` if it exists.** The accessibility-comfort spec (`combineFlashTimelines`, `buildCombinedTimeline`, `assertCombinedFlashSafety`) and the atmosphere-sequence spec (glitch timeline, `maxFlashesInAnyWindow`, `isSaturatedRed`) extend and reuse it, and anomaly-meter reuses `maxFlashesInAnyWindow`. Do not remove or edit `buildFlashTimeline`, `assertFlashSafety` or the module-load call, because accessibility-comfort reuses `buildFlashTimeline()` for its preloader timeline. A search found no turn-on-only timeline builder outside `TurnOnSequence.tsx` that nothing else uses. Re-run the search for `flashSafety`, `buildFlashTimeline` and `assertFlashSafety` before deleting anything
    - Remove the `.turnon-*` rules from `app/globals.css`
    - Remove the `turnOn` phase, `MIN_DURATION_ELAPSED` and `isCtaVisible` from `lib/preloaderMachine.ts`, and `hasPlayedTurnOn`, `markTurnOnPlayed` and the `"turnOn"` route result from `lib/visitStorage.ts`
    - Remove `minTurnOnDurationMs`, `ctaEntranceMs`, `fixedWarningMessage` and the unused `cta` setting from the config and `content/settings.json`. Keep `turnOnStagesMs` and `maxFlashesPerSecond` in the config, since `lib/flashSafety.ts` reads them
    - Remove `startStaticHiss`, `stopStaticHiss` and the Static_Hiss layer from `lib/audioEngine.ts`, `audioConfig` and the manifest, and delete the unused placeholder audio file. Update `activateFromCta()` and the budget script
    - Rename `activateFromCta`, `ACTIVATE_CTA` and `ctaReady` only if that stays a small change, since the names are historical and renaming is optional
    - Run the type check, lint, tests and `scripts/check-asset-budget.ts` after the removal
    - _Requirements: REQ-3.1, REQ-4.2, REQ-5.2, REQ-34.5_

- [ ] 14. Dashboard route navigation
  - [ ] 14.1 Navigate to `/dashboard` and prefetch it in `startDashboardLoad()`
    - Blocked until the `/dashboard` route exists. Do not start before then
    - Add the route prefetch to `lib/dashboardLoad.ts` so Dashboard_Ready includes it
    - In `components/preloader/Preloader.tsx`, replace the in-place `DashboardShell` render at Dashboard_Entry with a navigation to `/dashboard`. Remove the TODO marker. Point the restored-dashboard mount route at the same route
    - _Requirements: REQ-4.5, Dashboard_Ready definition_

- [ ] 15. Audio follow-ups
  - [ ] 15.1 Owner: supply the shared sound mechanics
    - Manual task for the owner, not a coding task. Share the Audio_Engine layer handling (cross-fade, per-layer gain, loudness targets) so REQ-5 can be refined. Record the outcome in requirements.md Open Items and update `lib/audioEngine.ts` if it changes
    - _Requirements: REQ-5_

  - [ ] 15.2 Owner: confirm the source and licence of `preloader-music.mp3`
    - Manual task for the owner. Replace the "unconfirmed" line in `public/CREDITS.md` with the source and licence, or replace the file with an original, CC0 or licensed track
    - _Requirements: REQ-5.2_

  - [ ] 15.3 Convert the music to Opus/OGG with an AAC fallback, or record the MP3 exception
    - Preferred: encode `preloader-music.mp3` to Opus/OGG and AAC (`.m4a`), normalised to the same loudness as the other layers, and point both format slots of `preloaderMusic` in `audioConfig` and `openingAssets` at them. Re-run the asset budget check
    - Alternative if the owner keeps MP3: record the exception in `public/CREDITS.md` and in a comment next to the `preloaderMusic` entry, and leave REQ-5.7 as written
    - _Requirements: REQ-5.7, REQ-1.4_

- [ ] 16. Contrast check
  - [ ]* 16.1 Write contrast test for the Loading_Screen text
    - Own file: `components/preloader/__tests__/contrast.test.ts`
    - Compute the WCAG contrast of the Counter and Subtitle colours against the red background from `app/globals.css`. Assert at least 4.5:1 for the Subtitle and for the Counter, except the Figma glow exception for the Counter (REQ-2.9). Document the exception in the test with the measured ratio
    - Assert that no keyframe animates `--preloader-bg`
    - _Requirements: REQ-2.8, REQ-2.9_

- [ ] 17. Final checkpoint - Ensure all tests pass
  - Run the full test suite, the type check, lint and the asset budget check. Confirm that no file under `lib/__tests__/` still tests removed behaviour. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- A `[x]` on a **Superseded** task means closed, not implemented as written. Do not run it
- The old pending tasks 10.1 to 10.15 and 11 (Jingle, turn-on, CTA, landing hand-off with the old design) were never run and are replaced by tasks 10 to 17 above
- Task 11.1 keeps REQ-6.1 and changes the code. If the owner prefers to relax REQ-6.1 instead, drop 11.1 and 11.2 and edit the requirement
- Tasks 14.1, 15.1 and 15.2 depend on the owner or on a route that does not exist yet
- Each task references specific requirements for traceability. Cite REQ numbers in commit messages too
- Property tests each live in their own file so they can run in parallel waves

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["11.1", "12.1", "12.3", "12.4", "12.5", "12.6", "12.7", "12.8", "12.9", "13.1", "13.2", "15.1", "15.2", "16.1"] },
    { "id": 1, "tasks": ["11.2", "13.3", "15.3", "12.10"] },
    { "id": 2, "tasks": ["12.11", "14.1"] },
    { "id": 3, "tasks": ["17"] }
  ]
}
```
