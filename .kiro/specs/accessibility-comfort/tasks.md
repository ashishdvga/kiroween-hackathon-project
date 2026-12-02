# Implementation Plan: Accessibility and Comfort

## Overview

Implements REQ-34 to REQ-40 in TypeScript (strict), following `design.md`. Three pieces are new: `Controls`, the `Master_Gain` and mute path in `AudioEngine`, and `lib/comfortStorage.ts`. Existing pieces are extended, not rebuilt.

**Extend, do not rebuild** (read the existing file first, keep its exports and tests passing):

| Existing piece | Location | What this plan adds |
| --- | --- | --- |
| Flash-safety model | `lib/flashSafety.ts` | `combineFlashTimelines`, `buildCombinedTimeline`, `assertCombinedFlashSafety`. `maxFlashesInAnyWindow`, `isSaturatedRed`, `buildFlashTimeline` and the preloader-only assert stay as they are. |
| Reduced-motion hook and Calm store | `lib/reducedMotion.ts` | Calm storage delegated to `comfortStorage`, plus `ANIMATION_REGISTRY` and `reducedVariantFor`. `useReducedMotionMode` keeps its public shape. |
| One-shot gain clamp | `clampOneShotGain` in `lib/audioEngine.ts`, test in `lib/__tests__/clampOneShotGain.property.test.ts` | Route one-shots through `Master_Gain`. The clamp and its test are not rewritten. |
| Contrast test | the existing preloader contrast test and contrast math | Move or reuse the ratio math in `lib/contrastCheck.ts` and widen the checked pairs. No existing contrast test file was found by name in the repo when this plan was written. Locate it first (search for the 4.5 threshold or "contrast"). If it is not present, create it in task 6.1 and say so in the commit message. |

The repo has no `.kiro/hooks/` folder yet. Hook files must be committed (never gitignored).

## Tasks

- [ ] 1. Config, content and CSS tokens
  - [ ] 1.1 Extend `config/opening.config.ts` and `content/settings.json`
    - Add `comfortStorageKeys` (sound, calm, skip), `calmVolumeFactor`, `contrastCheckedPairs`, `referenceLoudnessLufs` with a 1 LU tolerance, allowed audio formats, and per-segment flash offsets (landing, preloader, cta, glitch). Reuse `reducedMotionFadeMs` if it exists.
    - Add `controls.sound.on/off`, `controls.calm.on/off`, `controls.skip.label` to `content/settings.json`.
    - No timing or key is hardcoded elsewhere.
    - _Requirements: REQ-34.5, REQ-36.12, REQ-37.9, REQ-37.10, REQ-39.8, REQ-40.11_

  - [ ] 1.2 Add Controls, focus-ring and signal-lost tokens to `app/globals.css`
    - Define `--controls-fg`, `--controls-bg`, `--controls-fg-disabled`, `--signal-lost-fg`, `--signal-lost-bg` and a focus-ring token per palette (outline at least 2 px, at least 3:1 against the adjacent background). Do not touch existing tokens.
    - Set `--reduced-motion-fade-ms` on `:root` from config.
    - _Requirements: REQ-38.2, REQ-38.3, REQ-39.4, REQ-39.5_

- [ ] 2. Combined flash safety (extend `lib/flashSafety.ts`)
  - [ ] 2.1 Add `combineFlashTimelines`, `buildCombinedTimeline`, `assertCombinedFlashSafety` and `worstWindowStart`
    - Reuse `maxFlashesInAnyWindow` and `isSaturatedRed`. Segment offsets come from config. Glitch segment contributes no events when reduced motion is true.
    - Run the assertion once at module load with the real landing, preloader, CTA and glitch timelines. The error message names the window start time and flash count.
    - Keep the existing preloader-only assert.
    - _Requirements: REQ-34.1, REQ-34.2, REQ-34.3, REQ-34.4, REQ-34.5, REQ-34.6, REQ-34.8_

  - [ ]* 2.2 Write property test for the combined timeline
    - File: `lib/__tests__/combinedFlashTimeline.property.test.ts`
    - **Property 1: The combined timeline never exceeds 3 flashes in any 1-second window and never contains saturated red**
    - **Validates: Requirements 34.1, 34.2, 34.3, 34.4, 34.6**

  - [ ]* 2.3 Write property test for reduced-motion glitch removal
    - File: `lib/__tests__/reducedGlitchTimeline.property.test.ts`
    - **Property 2: Reduced motion reduces the glitch segment to zero flashes without changing the other segments**
    - **Validates: Requirements 34.8**

- [ ] 3. Comfort storage (new `lib/comfortStorage.ts`)
  - [ ] 3.1 Create `lib/comfortStorage.ts`
    - `getSound/getCalm/getSkip`, `setSound/setCalm/setSkip`, `subscribeComfortChoices`, `COMFORT_DEFAULTS` (sound on, calm off, skip off). `localStorage` with in-memory fallback, invalid values fall back to the default, cross-tab `storage` events notify subscribers. Keys come from config.
    - Do not import `visitStorage.ts` (that module is `sessionStorage` and per-visit).
    - _Requirements: REQ-40.1, REQ-40.2, REQ-40.4, REQ-40.7, REQ-40.8, REQ-40.9, REQ-40.10, REQ-40.11_

  - [ ]* 3.2 Write property test for storage round trip with throwing storage
    - File: `lib/__tests__/comfortStorageRoundTrip.property.test.ts`
    - **Property 14: Comfort choices round-trip through storage, with a correct in-memory fallback when storage always throws**
    - **Validates: Requirements 40.1, 40.2, 40.4, 40.5, 40.6, 40.7**

  - [ ]* 3.3 Write property test for invalid stored values
    - File: `lib/__tests__/comfortStorageInvalid.property.test.ts`
    - **Property 15: An invalid stored value always falls back to the documented default and is self-correcting**
    - **Validates: Requirements 40.8, 40.9**

- [ ] 4. Reduced motion and Calm class (extend `lib/reducedMotion.ts`, `app/globals.css`)
  - [ ] 4.1 Delegate Calm storage and add the animation registry
    - `getCalmMode` and `setCalmMode` become wrappers over `getCalm` and `setCalm`. `subscribe` also calls `subscribeComfortChoices`. Remove the old Calm storage key logic.
    - Add `ANIMATION_REGISTRY`, `AnimationId` and `reducedVariantFor` (variants `fade` or `none`, never full motion). Cover landing, preloader, dashboard and meter ids from the design.
    - Add a small pure helper that returns the root class name for a given reduced-motion state (used by the Calm class property test).
    - Existing callers (preloader, landing, meter) must compile and their tests pass unchanged.
    - _Requirements: REQ-35.1, REQ-35.2, REQ-35.3, REQ-35.5, REQ-35.6, REQ-35.8, REQ-35.11, REQ-40.12_

  - [ ] 4.2 Add the root `.calm` rule to `app/globals.css`
    - Disable keyframe animation and cap transition duration at `--reduced-motion-fade-ms` for `.calm` and all descendants. Keep the existing `@media (prefers-reduced-motion: reduce)` block.
    - _Requirements: REQ-35.7_

  - [ ]* 4.3 Write property test for animation registry coverage
    - File: `lib/__tests__/animationRegistry.property.test.ts`
    - **Property 3: Every animation in the registry has a defined, motion-free reduced variant**
    - **Validates: Requirements 35.1, 35.2, 35.3, 35.11**

  - [ ]* 4.4 Write property test for the Calm class
    - File: `lib/__tests__/calmClass.property.test.ts`
    - **Property 4: The Calm class is present if and only if Reduced_Motion_Mode is true**
    - **Validates: Requirements 35.5, 35.6**

  - [ ]* 4.5 Write unit tests for CSS facts
    - File: `lib/__tests__/calmCss.test.ts`
    - Assert `.calm` disables animation and caps transition duration (REQ-35.7). Assert `.preloader-screen` background has no `animation` or `transition` (REQ-34.7).
    - _Requirements: REQ-34.7, REQ-35.7_

- [ ] 5. Audio engine master gain and mute (extend `lib/audioEngine.ts`)
  - [ ] 5.1 Add `Master_Gain`, `setMuted`, `isMuted`, `setCalmFactor`
    - Route every layer GainNode and one-shot through one `Master_Gain` to the destination. Target is 0 when muted, else the Calm factor. Ramp within 50 ms. Muting stops the static hiss and preloader music. No audio element starts when muted before the first click. Blocked playback fails silently.
    - Keep `clampOneShotGain` and its test untouched. Invalid Calm factor falls back to 1.
    - Expose the target-gain computation as a pure function so the property tests can call it.
    - _Requirements: REQ-35.9, REQ-35.10, REQ-36.6, REQ-37.1, REQ-37.2, REQ-37.3, REQ-37.4, REQ-37.5, REQ-37.6, REQ-37.7_

  - [ ]* 5.2 Write property test for master gain target
    - File: `lib/__tests__/masterGainTarget.property.test.ts`
    - **Property 5: Master gain depends only on Mute_State and the Calm factor, never on the OS motion preference alone**
    - **Validates: Requirements 35.9, 35.10, 37.2**

  - [ ]* 5.3 Write property test for mute and unmute ramps
    - File: `lib/__tests__/muteRamp.property.test.ts`
    - **Property 6: Mute yields zero output and unmute restores the prior level via a short ramp**
    - **Validates: Requirements 36.6, 37.2, 37.3**

- [ ] 6. Contrast and keyboard audit helpers
  - [ ] 6.1 Create `lib/contrastCheck.ts` and extend the existing contrast test
    - `contrastRatio` reuses the existing WCAG math (move it, do not duplicate). `checkContrastPairs` returns failures naming palette, tokens and ratio. Extend the existing test to run every pair in `contrastCheckedPairs`, reading colours from `app/globals.css`. Glitch-only tokens stay out of the table.
    - _Requirements: REQ-39.1, REQ-39.2, REQ-39.3, REQ-39.4, REQ-39.5, REQ-39.6, REQ-39.7, REQ-39.8_

  - [ ] 6.2 Create `lib/keyboardAudit.ts`
    - Export `expectedInert`, `tabOrderRestored` and the `FocusableSnapshot` type.
    - _Requirements: REQ-38.1, REQ-38.7, REQ-38.8, REQ-38.12_

  - [ ]* 6.3 Write property test for contrast pairs
    - File: `lib/__tests__/contrastPairs.property.test.ts`
    - **Property 13: Every declared contrast pair meets the 4.5:1 minimum, and a deliberately bad pair is always caught**
    - **Validates: Requirements 39.1, 39.2, 39.3, 39.4, 39.5, 39.7**

  - [ ]* 6.4 Write property test for glitch inert state and tab order
    - File: `lib/__tests__/glitchTabOrder.property.test.ts`
    - **Property 12: Tab order and inert state during glitch are driven by one rule and are fully restored afterward**
    - **Validates: Requirements 38.7, 38.8**

- [ ] 7. Controls, Skip and wiring
  - [ ] 7.1 Add a `SKIP_INTRO` event to `lib/phaseMachine.ts` if it does not exist
    - From any phase, resolve to `beigeEndState` (phase `beige`, timer stopped, glitch overlay cleared). Idempotent when already beige. Extend the reducer only.
    - _Requirements: REQ-36.8, REQ-36.9, REQ-36.14_

  - [ ] 7.2 Extend `resolveMountRoute` in `lib/visitStorage.ts` with the stored Skip choice
    - `getSkip() === "on"` returns `"dashboard"` (Stable state, timer not started) regardless of per-visit flags. When Skip is off, existing routing is unchanged.
    - Read `getCalm()` synchronously in the root layout (`app/layout.tsx`) so `.calm` is on the first paint.
    - _Requirements: REQ-40.3, REQ-40.5, REQ-40.6_

  - [ ] 7.3 Create `components/dashboard/Controls.tsx` with `useComfortChoice` hooks
    - Three native `button` elements (Sound, Calm, Skip) with labels from `content/settings.json`, never scrambled. `aria-pressed` on Sound and Calm. Sound calls `setSound` and `engine.setMuted`. Calm calls `setCalm` and `engine.setCalmFactor`. Skip calls `setSkip("on")` and dispatches `SKIP_INTRO`, and does nothing when already Stable. Turning Skip off in Controls clears the stored flag.
    - Move focus to the first Controls button if the focused element is removed.
    - _Requirements: REQ-36.1, REQ-36.4, REQ-36.6, REQ-36.7, REQ-36.8, REQ-36.10, REQ-36.11, REQ-36.12, REQ-36.14, REQ-38.9, REQ-38.10, REQ-38.11, REQ-40.2, REQ-40.4_

  - [ ] 7.4 Wire Controls into `DashboardShell.tsx` and `Preloader.tsx`
    - Mount `Controls` outside the inert wrapper so it is visible, operable and tabbable in every phase. Apply `calm` class on the root from `useReducedMotionMode`. Glitch overlay gets `pointer-events: none` and `aria-hidden="true"`. Non-Controls interactive elements are inert during glitch and restored afterward. Compact layout keeps Controls clear of the globe. Preloader renders a Sound-only Controls using the same engine. Apply stored Sound on engine creation.
    - _Requirements: REQ-35.5, REQ-35.6, REQ-36.2, REQ-36.3, REQ-36.5, REQ-36.13, REQ-37.4, REQ-38.4, REQ-38.5, REQ-38.6, REQ-38.7, REQ-38.8, REQ-40.5_

  - [ ]* 7.5 Write property test for Controls reachability in every phase
    - File: `lib/__tests__/controlsReachable.property.test.ts`
    - **Property 7: Controls are reachable and operable in every phase, including glitch**
    - **Validates: Requirements 36.2, 36.3, 38.6**

  - [ ]* 7.6 Write property test for unscrambled Controls labels
    - File: `lib/__tests__/controlsLabels.property.test.ts`
    - **Property 8: Controls labels are never scrambled, in any phase**
    - **Validates: Requirements 36.4**

  - [ ]* 7.7 Write property test for toggle activation
    - File: `lib/__tests__/controlsToggle.property.test.ts`
    - **Property 9: Activating a toggle control flips exactly that boolean and nothing else**
    - **Validates: Requirements 36.6, 36.7**

  - [ ]* 7.8 Write property test for Skip
    - File: `lib/__tests__/skipStable.property.test.ts`
    - **Property 10: Skip always resolves to the Stable state and is idempotent there**
    - **Validates: Requirements 36.8, 36.9, 36.14**

  - [ ]* 7.9 Write property test for aria-pressed
    - File: `lib/__tests__/ariaPressed.property.test.ts`
    - **Property 11: aria-pressed always mirrors the underlying boolean state**
    - **Validates: Requirements 36.11**

  - [ ]* 7.10 Write property test for stored Skip routing
    - File: `lib/__tests__/skipMountRoute.property.test.ts`
    - **Property 16: A stored Skip choice of "on" always routes to the Stable state without starting the timer**
    - **Validates: Requirements 40.3**

- [ ] 8. Checkpoint - Ensure all tests pass
  - Run `npm run test`, `npm run typecheck` and `npm run lint`. Ask the user if questions arise.

- [ ] 9. Audio file check and hook
  - [ ] 9.1 Create `scripts/check-audio-file.ts` and the `check:audio` npm script
    - Accepts one file path or, with no argument, every file in `public/audio/`. Fails naming the file when the format is not Opus/OGG or AAC (REQ-37.10), when size breaks the `.kiro/steering/audio.md` and `tech.md` budget (audio total at most 3 MB), or when integrated loudness differs from `referenceLoudnessLufs` by more than 1 LU, printing the measured value. Keep the loudness measurement in a pure helper so it can be unit tested. Follow the pattern of `scripts/check-asset-budget.ts` and `register-ts-alias.mjs`.
    - _Requirements: REQ-37.8, REQ-37.9, REQ-37.10, REQ-37.11_

  - [ ]* 9.2 Write unit tests for the audio check helpers
    - File: `lib/__tests__/audioCheck.test.ts`
    - Cover bad format, over-size, loudness outside 1 LU, and a passing file.
    - _Requirements: REQ-37.8, REQ-37.9, REQ-37.10_

- [ ] 10. Accessibility check scripts and hooks
  - [ ] 10.1 Create `scripts/check-a11y.ts`, `scripts/keyboard-audit.ts` and their npm scripts (`check:a11y`, `audit:keyboard`)
    - `check:a11y` fails when an id in `ANIMATION_REGISTRY` has no reduced variant, when a CSS `@keyframes` or `animation` rule in `app/` or `components/` is not covered by the `.calm` rule or a `prefers-reduced-motion` query, and when `checkContrastPairs` reports a failure.
    - `audit:keyboard` mounts the dashboard in warm, dark, glitch, recovery and beige, checks the Tab order and inert state with `expectedInert` and `tabOrderRestored`, and checks a 2 px focus outline.
    - _Requirements: REQ-35.11, REQ-38.1, REQ-38.12, REQ-39.7_

  - [ ] 10.2 Create `.kiro/hooks/audio-file-check.json`
    - Trigger `PostFileCreate`, matcher `public/audio/.*\.(ogg|opus|m4a|aac|mp4)$`, command action running `npm run check:audio` for the new file. Exit code 2 blocks on failure. Format: `{ "version": "v1", "hooks": [{ "name", "trigger", "matcher", "action": { "type": "command", "command" } }] }`.
    - Confirm `.gitignore` does not ignore `.kiro/` or `.kiro/hooks/`.
    - _Requirements: REQ-37.8, REQ-37.9, REQ-37.10, REQ-37.11_

  - [ ] 10.3 Create `.kiro/hooks/component-a11y-check.json`
    - Trigger `PostFileSave`, matcher `components/.*\.tsx$`, command action running `npm run lint && npm run check:a11y && npm run audit:keyboard`. Fails when an animation has no reduced-motion variant.
    - Confirm `.gitignore` does not ignore it.
    - _Requirements: REQ-35.11, REQ-38.12, REQ-39.7_

- [ ] 11. Final checkpoint - Ensure all tests pass
  - Run `npm run test`, `npm run typecheck`, `npm run lint`, `npm run check:a11y`, `npm run check:audio`. Ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each of the 16 correctness properties has its own test file under `lib/__tests__`, named `*.property.test.ts`.
- Hooks listed in the dev spec for `opening.config.ts` saves and place-file saves belong to other specs and are not created here.
- REQ-34.7 (steady red loading screen) and REQ-35.7 are covered by unit test 4.5, not by a property.
- Skip is stored across visits (see the assumption in `requirements.md`).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["2.1", "3.1", "5.1", "6.1", "6.2"] },
    { "id": 2, "tasks": ["2.2", "2.3", "3.2", "3.3", "4.1", "5.2", "5.3", "6.3", "6.4"] },
    { "id": 3, "tasks": ["4.2", "4.3", "4.4", "7.1", "7.2"] },
    { "id": 4, "tasks": ["4.5", "7.3", "7.8", "7.10"] },
    { "id": 5, "tasks": ["7.4"] },
    { "id": 6, "tasks": ["7.5", "7.6", "7.7", "7.9"] },
    { "id": 7, "tasks": ["8"] },
    { "id": 8, "tasks": ["9.1"] },
    { "id": 9, "tasks": ["9.2", "10.1"] },
    { "id": 10, "tasks": ["10.2", "10.3"] },
    { "id": 11, "tasks": ["11"] }
  ]
}
```
