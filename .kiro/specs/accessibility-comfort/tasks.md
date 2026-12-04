# Implementation Plan: Accessibility and Comfort

## Overview

This file is a historical record, not a live plan. The original task list was scaffolding written before the build. It described a larger system (a three-button Controls row with Skip intro, a `Master_Gain` and Calm volume factor, `lib/comfortStorage.ts`, a combined flash check, a root `.calm` class, an animation registry, contrast and keyboard-audit scripts, a loudness check and two hooks). Most of that was never built, and the real implementation was built to the Figma frames in file `ZrjI3rmt9icDvWkBMrl7qI` (see `.kiro/steering/figma.md`).

The tasks below describe what was actually built, in TypeScript (strict), and are all marked complete. Each one was checked against the code. Items from the original plan that were never built are listed in the table under "Not built, out of scope". They are not checkboxes, so nothing here presents them as work to do. The spec's requirements are in `requirements.md` and the architecture is in `design.md`.

## Tasks

- [x] 1. Config and content
  - [x] 1.1 Add the comfort settings to `config/opening.config.ts`
    - `preloaderConfig.maxFlashesPerSecond` (3), `preloaderConfig.reducedMotionFadeMs` (400), `preloaderConfig.calmModeStorageKey` (`"calmMode"`), `preloaderConfig.oneShotMaxDbAboveAmbient` (6) and `comfortConfig.soundStorageKey` (`"soundOn"`).
    - _Requirements: REQ-34.2, REQ-35.1, REQ-37.2, REQ-40.1, REQ-40.2_

  - [x] 1.2 Add the control labels and the locked message to `content/settings.json`
    - `dashboard.soundOn` ("SOUND ON"), `dashboard.soundOff` ("SOUND OFF"), `dashboard.calmMode` ("CALM MODE") and `dashboard.instructions.locked` ("You are no longer in control."). The structure is flat. There is no `controls` object.
    - _Requirements: REQ-36.2, REQ-36.9_

- [x] 2. Flash safety for the preloader turn-on
  - [x] 2.1 Create `lib/flashSafety.ts`
    - `buildFlashTimeline`, `maxFlashesInAnyWindow`, `isSaturatedRed`, `assertFlashSafety`, run once at module load. Timings come from `preloaderConfig.turnOnStagesMs`.
    - _Requirements: REQ-34.1, REQ-34.2, REQ-34.3, REQ-34.4_

  - [x] 2.2 Call `assertFlashSafety()` from `components/preloader/TurnOnSequence.tsx`
    - Runs in a mount effect so a bad configuration throws in development.
    - _Requirements: REQ-34.4_

- [x] 3. Reduced motion and Calm mode store
  - [x] 3.1 Create `lib/reducedMotion.ts`
    - `getCalmMode`, `setCalmMode`, `isReducedMotion`, `useReducedMotionMode`, `useCalmMode`, `usePrefersReducedMotion`, `MotionVariant`, `ANIMATED_PHASES`, `getMotionVariant`. `localStorage` with in-memory fallback, `matchMedia` and `storage` subscriptions, full motion on the server.
    - _Requirements: REQ-35.2, REQ-35.4, REQ-35.5, REQ-40.2, REQ-40.5, REQ-40.6_

  - [x] 3.2 Use `useReducedMotionMode` in the landing page, preloader and meter
    - `Landing.tsx`, `LandingGate.tsx`, `AnomalyMeter.tsx`, `Preloader.tsx`, `LoadingScreen.tsx`, `TurnOnSequence.tsx`. `TurnOnSequence` fades over `reducedMotionFadeMs` under reduced motion.
    - _Requirements: REQ-35.1, REQ-35.2_

  - [x] 3.3 Add the `@media (prefers-reduced-motion: reduce)` blocks
    - Preloader, `.turnon-noise`, landing and CRT rules in `app/globals.css`. `.glitch-overlay i`, `.dash.is-glitch .d-jit` and `.d-meter-fill` in `app/dashboard.css`.
    - _Requirements: REQ-35.6_

  - [x] 3.4 Make `useAtmosphere(state, off)` return the beige end state when `off` is true
    - In `components/dashboard/hooks.ts`. `DashboardShell` passes `reduced` as `off`, so Calm mode and the operating-system setting skip the dark phase and the glitch. The globe receives `osReduced` separately.
    - _Requirements: REQ-35.3, REQ-35.7_

- [x] 4. Remembered Sound choice
  - [x] 4.1 Create `lib/comfort.ts`
    - `setSoundOn`, `useSoundOn`. `localStorage` under `comfortConfig.soundStorageKey`, `"0"` is off and everything else is on, in-memory fallback, same-tab listeners.
    - _Requirements: REQ-40.1, REQ-40.3, REQ-40.4, REQ-40.5_

- [x] 5. Audio safety
  - [x] 5.1 Add `clampOneShotGain` and `playOneShot` clamping to `lib/audioEngine.ts`
    - Peak is at most `preloaderConfig.oneShotMaxDbAboveAmbient` (6 dB) above the ambient layer.
    - _Requirements: REQ-37.1, REQ-37.2_

  - [x] 5.2 Write the property test for `clampOneShotGain`
    - File: `lib/__tests__/clampOneShotGain.property.test.ts`
    - **Property 4: One-shot gain never exceeds the clamp**
    - **Validates: Requirements 37.1, 37.2**

  - [x] 5.3 Add `AudioEngine.setMuted`
    - Suspends the `AudioContext` when muted, resumes it when not, no-op without a context. No master gain.
    - _Requirements: REQ-36.6, REQ-36.7, REQ-37.3, REQ-37.4_

- [x] 6. Controls and the glitch lockout
  - [x] 6.1 Add `Controls` and `ZoomControls` to `components/dashboard/Hud.tsx`
    - Two native buttons (Sound, Calm mode) with `aria-pressed`, `data-on` and `disabled={locked}`. Styles in `app/dashboard.css` (`.d-controls`, `.d-btn`, `.d-btn:disabled`).
    - _Requirements: REQ-36.1, REQ-36.2, REQ-36.3, REQ-36.8, REQ-38.1_

  - [x] 6.2 Wire `Controls` into `components/dashboard/DashboardShell.tsx`
    - `useSoundOn`, `useCalmMode`, `setSoundOn`, `setCalmMode`, an effect that calls `getSharedAudioEngine().setMuted(!soundOn)`, `locked={glitch}`, `data-calm` on `.dash`.
    - _Requirements: REQ-36.4, REQ-36.5, REQ-36.8, REQ-40.1, REQ-40.2_

  - [x] 6.3 Add the glitch lockout capture
    - `.glitch-lock-capture` div (pointer and key handlers, `aria-hidden="true"`), `lockedAttempt` state, "You are no longer in control." in the instruction prompt, reset when the glitch ends. `.glitch-overlay` has `pointer-events: none` and `aria-hidden="true"`.
    - _Requirements: REQ-36.8, REQ-36.9, REQ-36.10, REQ-38.4, REQ-38.5, REQ-38.6_

- [x] 7. Focus outlines and palettes
  - [x] 7.1 Add the focus and palette CSS
    - `:focus-visible` with `--focus-ring` in `app/globals.css`, `.dash *:focus-visible` with `--d-accent` in `app/dashboard.css`, the landing and place-overlay outlines, and the warm and dark palettes as custom properties switched by `phase-*` classes.
    - _Requirements: REQ-38.2, REQ-38.3, REQ-39.1_

- [x] 8. Checkpoint - Ensure all tests pass
  - `npm run test`, `npm run typecheck` and `npm run lint`. Only the `clampOneShotGain` property test covers this spec's code.

## Not built, out of scope

These came from the original scaffolding plan. None of them exist in the repository, and none is queued. If one is wanted later, it needs a new task with a new requirement.

| Original task | File or script | Status |
| --- | --- | --- |
| Combined flash timeline and assertion | `combineFlashTimelines`, `buildCombinedTimeline`, `assertCombinedFlashSafety` in `lib/flashSafety.ts` | Not built. Only the preloader timeline is checked. |
| Property tests for the combined timeline and for the reduced glitch segment | `lib/__tests__/combinedFlashTimeline.property.test.ts`, `reducedGlitchTimeline.property.test.ts` | Not built. |
| Unified comfort storage with a Skip choice | `lib/comfortStorage.ts`, `COMFORT_DEFAULTS`, `comfortStorageKeys` | Not built. Two modules exist instead: `lib/comfort.ts` and `lib/reducedMotion.ts`. |
| Storage property tests | `comfortStorageRoundTrip.property.test.ts`, `comfortStorageInvalid.property.test.ts` | Not built. |
| Animation registry | `ANIMATION_REGISTRY`, `reducedVariantFor` in `lib/reducedMotion.ts` | Not built. |
| Root `.calm` class and global CSS reset | `app/globals.css` | Not built. |
| `Master_Gain`, mute ramp, Calm volume factor | `setCalmFactor`, `isMuted`, `calmVolumeFactor` | Not built. Mute suspends the `AudioContext`. |
| Skip intro control, `SKIP_INTRO` event and stored-Skip routing | `Controls`, `lib/phaseMachine.ts`, `lib/visitStorage.ts` | Planned, never built, removed from scope. |
| Sound control in the preloader | `components/preloader/Preloader.tsx` | Not built. Controls exist only on the dashboard. |
| Controls exempt from the glitch lockout | `DashboardShell` | Reversed by the product owner. Controls are locked out. |
| `--controls-fg`, `--signal-lost-fg` tokens and a "signal lost" frame | `app/globals.css` | Not built. |
| Contrast checker and test | `lib/contrastCheck.ts`, `contrastCheckedPairs`, `components/preloader/__tests__/contrast.test.ts` | Not built. The test file is cited in a comment in `app/globals.css` but does not exist. |
| Keyboard audit | `lib/keyboardAudit.ts`, `scripts/keyboard-audit.ts`, `audit:keyboard` | Not built. |
| Accessibility check script | `scripts/check-a11y.ts`, `check:a11y` | Not built. |
| Loudness check | `scripts/check-audio-file.ts`, `check:audio`, `referenceLoudnessLufs` | Not built. `check:assets` checks size only. |
| Hooks | `.kiro/hooks/audio-file-check.json`, `.kiro/hooks/component-a11y-check.json` | Not built. `.kiro/hooks/` has only `protect-guardrails.json` and `validate-place.json`. |

## Notes

- All numbered tasks above are complete and describe shipped code. The remaining open items are the Known gaps in `design.md`, such as the keyboard gap in the glitch lock-capture (`.kiro/specs/dashboard-layout/design.md` records the same bug) and the missing contrast and flash tests. They are not tasks in this plan.
- Requirement numbers are the `docs/dev-spec.md` REQ-34 to REQ-40 numbers with criterion numbers from `requirements.md`.
- The glitch lockout and the missing Skip intro control are product-owner decisions (`.kiro/steering/product.md`), not omissions.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["2.1", "3.1", "4.1", "5.1", "7.1"] },
    { "id": 2, "tasks": ["2.2", "3.2", "3.3", "3.4", "5.2", "5.3", "6.1"] },
    { "id": 3, "tasks": ["6.2"] },
    { "id": 4, "tasks": ["6.3"] },
    { "id": 5, "tasks": ["8"] }
  ]
}
```
