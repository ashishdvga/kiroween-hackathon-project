# Implementation Plan: Landing Page

## Overview

The TV room landing page (dev-spec REQ-49 to REQ-55) is already built. Section 1 records the built and verified code as completed. The remaining tasks close the open gaps: extracting five pure functions with property tests, renaming the `.landing-video` class, phone auto-drift, GIF size reduction, the 100 ms cut measurement, the warning decision, CREDITS.md entries, and unit tests for the DOM facts.

Language: TypeScript (strict), Next.js App Router, Vitest + fast-check (`npm test` runs `vitest --run`).

Requirement references use the numbers in `requirements.md` ("Requirement N.M"), with the dev-spec REQ number in brackets.

## Tasks

- [x] 1. Built and verified code (no further work)
  - [x] 1.1 `LandingRoot.tsx` loads `LandingGate` through `next/dynamic` with `ssr: false`
    - File: `components/landing/LandingRoot.tsx`
    - _Requirements: 1.3 (REQ-49)_

  - [x] 1.2 `LandingGate.tsx` screen choice, `phase-landing` class, activation handler
    - File: `components/landing/LandingGate.tsx`
    - Chooses landing or preloader from `hasActivatedCta()`, applies `phase-landing` and removes other `phase-*` classes, swaps screens synchronously on activation
    - _Requirements: 1.1, 1.4, 7.2, 16.1, 16.2, 16.3 (REQ-49, REQ-52)_

  - [x] 1.3 `Landing.tsx` room scene, single prompt, pill, dot, hand icon, aria-hidden decoration
    - File: `components/landing/Landing.tsx`
    - Image loads eagerly with `fetchPriority="high"` and `decoding="sync"`; copy comes from `settings.json`
    - _Requirements: 1.2, 2.1, 2.2, 2.4, 2.5, 2.6, 2.8, 3.1, 10.1, 13.1, 13.2, 13.4, 18.1, 18.3 (REQ-49, REQ-50, REQ-51, REQ-54)_

  - [x] 1.4 Landing CSS in `app/globals.css`
    - `.phase-landing` near-black palette, `.landing-scene` cover geometry and `--shift-x`/`--shift-y`, 44 px hit target, 2 px focus outline, beacon ring, hover/touch pill rules, 1.6 s blink, reduced-motion overrides
    - _Requirements: 1.5, 2.3, 2.7, 2.9, 3.2, 4.1, 4.2, 4.3, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 6.1, 6.2, 6.3, 6.4 (REQ-49, REQ-50)_

  - [x] 1.5 `content/settings.json` `landing` object
    - Keys: `promptLabel`, `promptAriaLabel`, `imageSrc`
    - _Requirements: 18.1, 18.2 (REQ-50)_

  - [x] 1.6 Background preloading from the landing screen
    - `startDashboardLoad()` plus `/images/preloader-bg.jpg` and the VCR OSD Mono font at 150 px, started on entering the landing screen, with failures ignored
    - Files: `components/landing/LandingGate.tsx`, `lib/dashboardLoad.ts`
    - _Requirements: 10.2, 10.3, 10.4, 10.5, 17.1, 17.2 (REQ-54)_

  - [x] 1.7 Reduced-motion and Calm mode still frame
    - Canvas copy of the current frame, `visibility: hidden` on the image, fallback to the image if the draw throws, pointer shift disabled
    - Files: `components/landing/Landing.tsx`, `lib/reducedMotion.ts`
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 13.3 (REQ-50, REQ-51)_

  - [x] 1.8 Shared audio engine unlock inside the activation gesture
    - `getSharedAudioEngine().unlock()` runs before `setScreen("preloader")` in the same handler; unlock failure does not block the cut
    - Files: `components/landing/LandingGate.tsx`, `lib/audioEngine.ts`
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 9.1 (REQ-52, REQ-53)_

- [ ] 2. Extract the five pure functions and add property tests
  - [ ] 2.1 Create `lib/landingGate.ts` with `resolveGateScreen` and wire it into `LandingGate.tsx`
    - Export `GateScreen` and `resolveGateScreen(ctaActivated: boolean)`
    - Replace the inline ternary in the `useState` initializer; behaviour does not change
    - _Requirements: 1.1, 16.1, 16.2 (REQ-49)_

  - [ ] 2.2 Create `lib/landingPill.ts` with `isPillVisible`
    - Export `PillVisibilityInput` and `isPillVisible`
    - The CSS stays the runtime source of truth; the function is a testable restatement of the touch-or-hover rule
    - _Requirements: 3.2, 5.1, 5.2 (REQ-50)_

  - [ ] 2.3 Create `lib/landingStillFrame.ts` with `resolveStillFrameDecision` and wire it into `Landing.tsx`
    - Export `StillFrameDecision` and `resolveStillFrameDecision(reduced, stillReady)`
    - Use it to compute the image `visibility` style and the canvas `hidden` attribute
    - _Requirements: 12.1, 12.2, 12.3, 12.4_

  - [ ] 2.4 Create `lib/landingCursorShift.ts` with `computeShift` and wire it into `Landing.tsx`
    - Export `ShiftConfig` and `computeShift`
    - Replace the inline math in the `pointermove` handler; keep the 10 px and 6 px bounds as constants passed in as `ShiftConfig`
    - _Requirements: 13.1, 13.2, 13.3 (REQ-51)_

  - [ ] 2.5 Create `lib/landingBlink.ts` with `blinkFrequencyHz`
    - Export `blinkFrequencyHz(cycleMs)`; export the shipped 1600 ms cycle as a named constant for the regression example
    - _Requirements: 5.6 (REQ-34)_

  - [ ]* 2.6 Write property test for the gate decision
    - File: `lib/__tests__/landingGate.property.test.ts`
    - **Property 1: Gate decision is a pure function of the activated flag**
    - **Validates: Requirements 1.1, 16.1, 16.2**

  - [ ]* 2.7 Write property test for pill visibility
    - File: `lib/__tests__/landingPill.property.test.ts`
    - **Property 2: Pill visibility follows the touch-or-hover rule**
    - **Validates: Requirements 3.2, 5.1, 5.2**

  - [ ]* 2.8 Write property test for the still-frame decision
    - File: `lib/__tests__/landingStillFrame.property.test.ts`
    - **Property 3: Reduced motion swaps the Room_Image for the Still_Frame only when both conditions hold**
    - **Validates: Requirements 12.1, 12.2, 12.3**

  - [ ]* 2.9 Write property test for the cursor shift bounds
    - File: `lib/__tests__/landingCursorShift.property.test.ts`
    - **Property 4: Cursor shift is bounded by the configured maximum and zero under reduced motion**
    - Include boundary values: 0, viewport edges, zero-size viewport
    - **Validates: Requirements 13.1, 13.3**

  - [ ]* 2.10 Write property test for blink frequency
    - File: `lib/__tests__/landingBlink.property.test.ts`
    - **Property 5: Blink cycles never exceed 1 cycle per second**
    - Add the shipped 1600 ms cycle (0.625 Hz) as a regression example
    - **Validates: Requirements 5.6**

- [ ] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Rename the `.landing-video` class
  - [ ] 4.1 Rename `.landing-video` to `.landing-room` in CSS and component
    - The element is an `<img>`, not a video. Update every `.landing-video` selector in `app/globals.css` (including the shared rule with `.landing-still` and the reduced-motion block) and the `className` in `components/landing/Landing.tsx`
    - Search `app/`, `components/` and `docs/` for leftovers
    - _Requirements: 6.2, 12.2 (REQ-49)_

- [ ] 5. Phone auto-drift (open gap, design Gap B option 2)
  - [ ] 5.1 Add `computeDriftShift` and the touch-device drift effect
    - Add `computeDriftShift(elapsedMs, reduced, config)` to `lib/landingCursorShift.ts`: sine and cosine oscillation, period 6 to 10 s, within the same 10 px and 6 px bounds, zero when reduced
    - In `Landing.tsx`, add an effect gated on `(hover: none)` and not reduced that drives `--shift-x`/`--shift-y` from `requestAnimationFrame` and `performance.now()`, and cancels the frame on cleanup
    - After the build, update Requirement 14 in `requirements.md` to record the status change
    - _Requirements: 13.1, 13.3, 14.1, 14.2, 14.3 (REQ-51)_

  - [ ]* 5.2 Write unit tests for `computeDriftShift`
    - File: `lib/__tests__/landingDriftShift.test.ts`
    - Check that the output stays within bounds for sampled elapsed times, is zero when reduced, and repeats after one period
    - _Requirements: 13.3, 14.1 (REQ-51)_

- [ ] 6. Room image size reduction to about 500 KB (open gap, design Gap A)
  - [ ] 6.1 Recompress `public/images/landing.gif`
    - Current size: 731,128 bytes. Target: about 500 KB or less for the landing images and prompt together
    - Use the design's option 2 (`gifsicle -O3 --lossy=40`, 128-colour palette, optional frame drop) to keep a single file. Use option 1 (animated WebP in a `<picture>` with `imageSrcWebp` in `content/settings.json`) only if option 2 cannot reach the target
    - Keep the 476 × 355 aspect ratio; check that the still-frame canvas draw still works
    - Run `npm run check:assets` to confirm the budget
    - _Requirements: 11.1, 10.1 (REQ-54)_

  - [ ] 6.2 Record the new size in `requirements.md`
    - Update Requirement 11, criterion 1 and the deviation summary row for REQ-54 with the new byte count and the status
    - _Requirements: 11.2 (REQ-54)_

- [ ] 7. 100 ms cut measurement (open gap, design Gap C)
  - [ ] 7.1 Add dev-only timing around the activation handler
    - In `LandingGate.tsx`, take `performance.now()` before `unlock()`, then log the delta in a `requestAnimationFrame` callback behind `process.env.NODE_ENV !== "production"`
    - No change to production behaviour
    - _Requirements: 7.6, 8.1 (REQ-52)_

  - [ ] 7.2 Manual: measure and record the result
    - Manual task for the owner. Run the app, click the prompt five times, take the median of the logged times, then record it in Requirement 8, criterion 2 and the REQ-52 summary row of `requirements.md`
    - Mark the status measured and accepted if at most 100 ms. If not, open a follow-up task
    - _Requirements: 7.6, 8.1, 8.2 (REQ-52)_

- [ ] 8. Flashing-lights warning decision (pending owner)
  - [ ] 8.1 Manual decision: change or drop REQ-55
    - Pending owner decision. No code until the owner picks one of the design's options: (1) drop, (2) restore a landing warning line from `landing.warningLabel`, (3) move the warning from the Preloader to the landing page
    - Once decided, update `requirements.md` Requirement 15 and `content/settings.json` (change), or mark REQ-55 dropped in `docs/dev-spec.md` and `requirements.md` (drop). Create a follow-up implementation task if the decision needs code
    - _Requirements: 15.1, 15.2, 15.3, 15.4 (REQ-55)_

- [ ] 9. Credits for landing assets
  - [ ] 9.1 Add the room image and hand icon to `public/CREDITS.md`
    - Room image (`/images/landing.gif`): source, author and licence, in the file's existing entry format. If the licence is unknown, record it as to be confirmed by the owner rather than guessing
    - Hand icon: Lucide "pointer", ISC licence
    - _Requirements: 19.1, 19.2 (REQ-50)_

- [ ] 10. Unit tests for the DOM facts
  - [ ]* 10.1 Write unit tests for `LandingGate`
    - File: `components/landing/__tests__/LandingGate.test.tsx` (jsdom)
    - Renders `Landing` when `hasActivatedCta()` is false and `PreloaderRoot` when true
    - Applies `phase-landing` and removes other `phase-*` classes
    - Calls `startDashboardLoad()` and requests the preloader background and font once on entering landing, and not at all when mounted directly into the preloader
    - Calls `unlock()` before switching screens, and still switches when `unlock()` rejects
    - _Requirements: 1.1, 1.4, 7.1, 7.2, 7.5, 10.2, 10.3, 16.1, 16.2, 16.3 (REQ-49, REQ-52, REQ-54)_

  - [ ]* 10.2 Write unit tests for `Landing`
    - File: `components/landing/__tests__/Landing.test.tsx` (jsdom)
    - Exactly one `button` with the `promptAriaLabel` name and the "TURN SYSTEM ON" label
    - Click, Enter and Space call `onActivate`
    - Room image has `alt=""`, `aria-hidden`, `loading="eager"`, `fetchPriority="high"`; canvas, pill and dot are `aria-hidden`
    - Still frame shows and the image is `visibility: hidden` under reduced motion; image stays visible when `drawImage` throws
    - Pointer listener is removed and the pending frame cancelled on unmount; no listener under reduced motion
    - _Requirements: 2.1, 2.2, 2.6, 7.4, 10.1, 12.1, 12.2, 12.3, 13.4, 18.3 (REQ-50, REQ-51)_

- [ ] 11. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Section 1 is checked off because the code exists in the repo and was read against the requirements; nothing in it needs more work
- Tasks 7.2 and 8.1 are manual and cannot be done by a coding agent
- Task 8.1 stays open until the owner decides; REQ-55 is not resolved by this plan
- Property tests validate the five properties in `design.md`; each lives in its own file under `lib/__tests__`
- Tag each property test `Feature: landing-page, Property {number}: {property_text}`

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["2.1", "2.2", "2.5"] },
    { "id": 1, "tasks": ["2.3", "2.6", "2.7", "2.10"] },
    { "id": 2, "tasks": ["2.4", "2.8"] },
    { "id": 3, "tasks": ["2.9"] },
    { "id": 4, "tasks": ["3"] },
    { "id": 5, "tasks": ["4.1", "6.1", "7.1", "8.1", "9.1"] },
    { "id": 6, "tasks": ["5.1", "6.2"] },
    { "id": 7, "tasks": ["5.2", "7.2", "10.1", "10.2"] },
    { "id": 8, "tasks": ["11"] }
  ]
}
```
