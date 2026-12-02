# Implementation Plan: Globe

## Overview

Implementation language is TypeScript (strict), as used in `design.md`. Pure logic goes into `lib/globe.ts` and `lib/globePlaces.ts` first, so it can be property-tested without Three.js. The react-three-fiber components are thin wiring on top. Data work (migrating the three sample places, `build:places`) comes before the components so `public/places.json` exists when the Globe loads it. Each of the 14 correctness properties is its own optional sub-task and its own file under `lib/__tests__/`, using `fast-check` (minimum 100 runs, tagged `Feature: globe, Property N: <text>`).

Already in place and not redone here: `globe.png` and `/places.json` are in the preloader manifest (`config/opening.config.ts`, `lib/assetLoader.ts`), so REQ-101.4 needs only a verification test.

## Tasks

- [ ] 1. Dependencies and configuration
  - [ ] 1.1 Add three.js dependencies
    - Add `three`, `@react-three/fiber` and `@react-three/drei` to `dependencies` in `package.json`, and `@types/three` to `devDependencies`. Install and update `package-lock.json`.
    - Choose versions compatible with React 19.3 and Next 16.
    - _Requirements: 101.1, 101.3_

  - [ ] 1.2 Add `globeConfig` and the prompt strings
    - Add the `globeConfig` block from the design to `config/opening.config.ts` (sphere segments, rotation, inertia, idleSpin, instructionPrompt, hoverLabel, glitchJitter, touch, pixelRatio), exporting `GlobeConfig`.
    - Add `globe.prompts` (`"Drag to rotate the globe."`, `"Each light is a haunted place."`) to `content/settings.json`, leaving the `landing` block unchanged.
    - _Requirements: 8.4, 9.2, 12.1, 12.3, 12.5, 13.2, 101.3, 102.3, 102.4, 103.1, 103.2_

- [ ] 2. Places data
  - [ ] 2.1 Migrate the three sample places to the data kit shape
    - Update `content/places/harbour-lighthouse.json`, `night-library.json` and `old-assembly-hall.json`: `id` to `slug`, `lon` to `lng`, add `status: "published"`, remove `placeholder`.
    - Keep `name`, `country`, `lat` and `legend`. Add minimal `region` and `city` inferred from the existing `summary` and `legend`, plus minimal valid placeholder values for the other kit fields (`images`, `chips`, `sources`, `phenomena`), keeping the archive voice ("said to", "visitors report").
    - Read the kit shape from `erebos-kiro-data-kit.zip` / `.kiro/steering/place-data.md` before editing.
    - _Requirements: 10.1, 10.2 (REQ-45, REQ-47 data shape)_

  - [ ] 2.2 Rewrite `scripts/build-places.mjs` and add the `build:places` script
    - Compile `content/places/*.json` into `public/places.json`, keeping only `status === "published"` and mapping each entry to `{ slug, name, country, lat, lng }`. Log the published and total counts.
    - In `package.json` add `"build:places": "node scripts/build-places.mjs"` and change `"build"` to `"npm run build:places && next build"`.
    - _Requirements: 10.1, 10.7, 101.4 (REQ-45, REQ-47)_

  - [ ]* 2.3 Write unit test for `build-places`
    - Run the compile against a fixture directory with draft and published files. Assert only published entries appear and each has exactly the five runtime fields.
    - _Requirements: 10.1 (REQ-47)_

- [ ] 3. Pure logic modules
  - [ ] 3.1 Implement `lib/globe.ts`
    - Export `Vec2`, `Vec3`, `GlobeOrientation`, `AngularVelocity` and the functions `applyDragDelta`, `applyKeyboardStep`, `decayVelocity`, `isIdleSpinActive`, `latLngToVector3`, `vector3ToLatLng`, `isFacingCamera`, `accumulateRotation`, `classifyTouch`, `jitterOffset`, `pixelRatioCap`, `isTapLabelVisible`.
    - Add three small pure helpers that the properties and components both use: `computeHoverLabel(place, hovered, orientation)` returning the label content or `null`; `gateInput(phase, state, event)` that uses `isInteractive(phase)` from `lib/phaseMachine.ts` and returns state unchanged when false; `resetOnNonInteractive(state)` that zeroes velocity, clears drag-active and hides the label.
    - Read every number from `globeConfig` arguments. No numeric literals for tunable values.
    - _Requirements: 8.1, 8.2, 8.3, 8.5, 8.6, 8.7, 9.1, 9.3, 9.4, 10.2, 11.4, 11.5, 12.2, 12.4, 13.1, 13.2, 13.5, 13.6, 13.7, 102.3, 102.4, 103.1, 104.2, 104.3, 105.1, 105.3, 107.3_

  - [ ] 3.2 Implement `lib/globePlaces.ts`
    - Export `Place`, `parsePlace(raw)` (returns `null` for missing fields, wrong types or out-of-range lat/lng) and `loadPlaces(fetchImpl)` (never rejects, resolves `[]` on failure, drops invalid entries).
    - _Requirements: 10.1, 10.7, 101.4_

  - [ ]* 3.3 Write property test for rotation input
    - File: `lib/__tests__/globeRotationInput.property.test.ts`
    - **Property 1: Rotation input is proportional and accumulates correctly**
    - **Validates: Requirements 8.1, 8.2, 8.7, 104.2**

  - [ ]* 3.4 Write property test for inertia
    - File: `lib/__tests__/globeInertia.property.test.ts`
    - **Property 2: Inertia decays monotonically to exactly zero, and is skipped under reduced motion**
    - **Validates: Requirements 8.3, 8.4, 8.6**

  - [ ]* 3.5 Write property test for tilt clamp
    - File: `lib/__tests__/globeTiltLimit.property.test.ts`
    - **Property 3: Drag tilt stays within the configured limit**
    - **Validates: Requirements 8.5**

  - [ ]* 3.6 Write property test for idle spin
    - File: `lib/__tests__/globeIdleSpin.property.test.ts`
    - **Property 4: Idle spin starts only after the configured delay, resets on input, and is suppressed under reduced motion**
    - **Validates: Requirements 9.1, 9.3, 9.4**

  - [ ]* 3.7 Write property test for point count and position
    - File: `lib/__tests__/globePlacePoints.property.test.ts`
    - **Property 5: Exactly one point per place, positioned on the sphere, regardless of texture state**
    - Include the empty list and duplicate slugs. Assert `latLngToVector3` magnitude equals `radius`.
    - **Validates: Requirements 10.1, 10.2, 10.7, 101.5**

  - [ ]* 3.8 Write property test for lat/lng round trip
    - File: `lib/__tests__/globeLatLngRoundTrip.property.test.ts`
    - **Property 6: Latitude/longitude to XYZ projection round-trips**
    - Cover poles (`lat = ±90`), where longitude is not unique.
    - **Validates: Requirements 10.2**

  - [ ]* 3.9 Write property test for hover label
    - File: `lib/__tests__/globeHoverLabel.property.test.ts`
    - **Property 7: Hover label shows the hovered place and hides on unhover or far-side position**
    - **Validates: Requirements 11.1, 11.2, 11.5**

  - [ ]* 3.10 Write property test for tap label duration
    - File: `lib/__tests__/globeTapLabel.property.test.ts`
    - **Property 8: Tap-revealed label is visible immediately and hides after the configured duration**
    - **Validates: Requirements 11.4**

  - [ ]* 3.11 Write property test for Rotation_Total threshold
    - File: `lib/__tests__/globeRotationTotal.property.test.ts`
    - **Property 9: Rotation_Total accumulates accepted deltas and crosses the threshold exactly once**
    - **Validates: Requirements 12.2, 104.3**

  - [ ]* 3.12 Write property test for non-interactive phases
    - File: `lib/__tests__/globeNonInteractive.property.test.ts`
    - **Property 10: Non-interactive phases accept no input and force motion state to neutral**
    - Reuse the phase generator and `isInteractive` from the atmosphere-sequence tests; do not redefine phase enumeration.
    - **Validates: Requirements 12.4, 13.1, 13.5, 13.7**

  - [ ]* 3.13 Write property test for glitch jitter
    - File: `lib/__tests__/globeJitter.property.test.ts`
    - **Property 11: Glitch jitter stays within the configured amplitude and is zero under reduced motion**
    - **Validates: Requirements 13.2, 13.6**

  - [ ]* 3.14 Write property test for pixel ratio cap
    - File: `lib/__tests__/globePixelRatio.property.test.ts`
    - **Property 12: Pixel ratio cap follows the configured breakpoint**
    - **Validates: Requirements 102.3, 102.4**

  - [ ]* 3.15 Write property test for touch classification
    - File: `lib/__tests__/globeTouchClassify.property.test.ts`
    - **Property 14: Touch gesture classification has a hard threshold**
    - **Validates: Requirements 107.3**

  - [ ]* 3.16 Write unit tests for `parsePlace` and `loadPlaces`
    - Reject a place with missing `slug` or out-of-range `lat`; accept a valid one; `loadPlaces` resolves `[]` on fetch failure and on invalid JSON.
    - _Requirements: 10.7, 101.5_

- [ ] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Globe components
  - [ ] 5.1 Implement `AccessiblePlaceList`, `HoverLabel` and `InstructionPrompt`
    - `components/globe/AccessiblePlaceList.tsx`: visually hidden `<ul>`, one `<li>` per place with name and country.
    - `components/globe/HoverLabel.tsx`: DOM overlay in OSD monospace at a projected screen position, returns `null` when hidden. Text contrast at least 4.5:1 in both palettes via the phase CSS variables.
    - `components/globe/InstructionPrompt.tsx`: renders `prompts[index]` as plain text, with no animation and no flashing; accepts further prompts as extra list entries.
    - _Requirements: 11.1, 11.2, 11.3, 11.6, 12.1, 12.5, 12.6, 104.1, 106.1_

  - [ ]* 5.2 Write property test for the accessible place list
    - File: `lib/__tests__/globeAccessibleList.property.test.tsx` (React Testing Library render inside a fast-check property)
    - **Property 13: The accessible place list has exactly one entry per place with correct text**
    - **Validates: Requirements 104.1**

  - [ ]* 5.3 Write unit test for `InstructionPrompt`
    - First render shows `settings.globe.prompts[0]`; index 1 shows the second string.
    - _Requirements: 12.1, 12.2_

  - [ ] 5.4 Implement `PlacePoint` and `PlacePoints`
    - `components/globe/PlacePoint.tsx`: soft glowing point mesh at `latLngToVector3`, raycast target for hover, tap and click. Click calls `onSelectPlace?.(place)` and does nothing visible when no handler is passed.
    - `components/globe/PlacePoints.tsx`: one `PlacePoint` per place; zero places renders nothing without error.
    - Colours come from the active phase CSS custom properties (brighter and redder in dark).
    - _Requirements: 10.1, 10.2, 10.3, 10.5, 10.7, 14.1, 14.2, 14.3_

  - [ ] 5.5 Implement `Globe.tsx`
    - R3F scene: low-poly sphere (segments from `globeConfig.sphere`), `useTexture` for `globe.png` with a flat palette colour fallback on error, `PlacePoints`, glitch jitter, pixel-ratio cap via `pixelRatioCap`, and `frameloop="demand"` paused on `visibilitychange` to hidden.
    - Hold orientation, velocity, last-input time, hover/tap state and Rotation_Total in refs. Call the `lib/globe.ts` functions each frame or event. Every handler goes through `gateInput` / `isInteractive(phase)`. On transition to a non-interactive phase call `resetOnNonInteractive`.
    - Wire drag (mouse and one-finger, `touch-action: none`, `classifyTouch` for tap vs drag), arrow-key rotation with `keyboardStepDeg`, inertia, idle spin, tap-label timeout, and `reducedMotion` read each frame. Report `onRotationTotalChange`.
    - Focusable with a visible focus outline in both palettes and an accessible name for an interactive globe of haunted places.
    - Phase colours change through the phase class only; no flicker, at most 3 brightness or colour changes per second, no saturated red flashes.
    - _Requirements: 8.1, 8.2, 8.3, 8.5, 8.6, 8.7, 9.1, 9.3, 9.4, 10.4, 10.5, 10.6, 11.1, 11.2, 11.4, 11.5, 12.2, 12.4, 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 101.3, 101.5, 102.1, 102.2, 102.3, 102.4, 102.5, 103.2, 104.2, 104.3, 104.4, 104.5, 105.1, 105.2, 105.3, 106.1, 106.2, 107.1, 107.3, 108.1, 108.2_

  - [ ] 5.6 Implement `GlobeRoot.tsx` and wire the prompt state
    - `components/globe/GlobeRoot.tsx`: `next/dynamic(..., { ssr: false })` import of `Globe`; load places with `loadPlaces(fetch)`; probe WebGL with a canvas `getContext` check and, if unavailable, render a visible plain list of places instead of the canvas; always render `AccessiblePlaceList`. Expose optional `onSelectPlace` and leave it unconnected.
    - Read `Phase` from `usePhaseState()` and `useReducedMotionMode()` inside `GlobeRoot`, run no timer of its own, and keep the prompt `index` state, advancing it when `onRotationTotalChange` reports a crossing.
    - Render `InstructionPrompt` content through a prop or callback that the shell slot in task 6.1 can place.
    - _Requirements: 10.7, 12.1, 12.2, 12.5, 14.1, 14.3, 101.1, 101.5, 101.6, 104.1, 108.1, 108.2, 108.3_

  - [ ]* 5.7 Write component unit tests
    - `GlobeRoot` shows the plain list (not `Globe`) when the WebGL probe fails.
    - A click on a `PlacePoint` with no `onSelectPlace` causes no visible change.
    - `visibilitychange` to hidden pauses the frame loop; visible resumes it.
    - Glitch to recovery re-enables input and clears jitter.
    - Skip intro (phase `beige`) accepts input at once.
    - `buildManifest()` output includes `/places.json` and `/textures/globe.png`.
    - _Requirements: 13.4, 14.2, 101.4, 101.6, 102.5, 108.3_

- [ ] 6. Dashboard integration
  - [ ] 6.1 Edit `DashboardShell` to add the instruction slot
    - In `components/dashboard/DashboardShell.tsx` add an optional `instruction?: ReactNode` prop and render it in a bottom-right area (a `<section aria-label="Instruction">` positioned over the globe area), keeping the existing `state`, `globe` and `meter` props and `data-testid` values unchanged. Colours via the phase CSS variables.
    - Update the header comment to describe the instruction slot.
    - _Requirements: 12.1, 12.2, 12.5, 107.2_

  - [ ] 6.2 Mount the Globe in the dashboard
    - In `components/preloader/Preloader.tsx`, change `<DashboardShell state={phaseState} />` to pass `globe={<GlobeRoot />}` and the `instruction` slot content, without altering the phase reducer, timer or CTA flow.
    - Ensure the globe fills the centre area on viewports narrower than 768 px without covering the controls row.
    - _Requirements: 107.2, 108.1, 108.2, 108.3_

  - [ ]* 6.3 Write integration test for the dashboard
    - Render `DashboardShell` with `GlobeRoot` and the instruction slot in warm and glitch states. Assert the first prompt appears, and that input is ignored in glitch.
    - _Requirements: 12.1, 13.1, 108.1_

- [ ] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ]* 8. Fallback: switch to globe.gl (only if the react-three-fiber build runs short on time)
  - Skip this task unless the react-three-fiber Globe (tasks 5.4 to 5.6) is judged unlikely to finish in time. If it is needed, remove the asterisk and do it in place of the unfinished R3F tasks.
  - [ ]* 8.1 Add globe.gl and an alternative `GlobeRoot`
    - Add `globe.gl` to `package.json`. Reimplement `GlobeRoot.tsx` with `globe.gl` using the same props, `Place` data from `loadPlaces`, `globe.png` texture, one point per place, the `onSelectPlace` seam and the plain list fallback. Keep `lib/globe.ts` logic for inertia, idle spin, tilt clamp, prompt threshold and the `isInteractive` gate.
    - Keep `AccessiblePlaceList`, `HoverLabel`, `InstructionPrompt`, `globeConfig` and the `DashboardShell` instruction slot unchanged.
    - _Requirements: 10.1, 10.2, 11.1, 13.1, 14.1, 101.1, 101.6, 102.3, 102.4_

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP. Task 8 is conditional and applies only if the R3F build runs short on time.
- Each task references the requirement numbers it satisfies. Cite REQ numbers in commit messages.
- Property tests live one per file under `lib/__tests__/` and validate the 14 properties in `design.md`.
- `public/places.json` is a build artifact; run `npm run build:places` before `next dev` when places change.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "2.1"] },
    { "id": 1, "tasks": ["2.2", "3.1"] },
    { "id": 2, "tasks": ["2.3", "3.2", "3.3", "3.4", "3.5", "3.6", "3.7", "3.8", "3.9", "3.10", "3.11", "3.12", "3.13", "3.14", "3.15"] },
    { "id": 3, "tasks": ["3.16"] },
    { "id": 4, "tasks": ["4"] },
    { "id": 5, "tasks": ["5.1", "5.4"] },
    { "id": 6, "tasks": ["5.2", "5.3", "5.5"] },
    { "id": 7, "tasks": ["5.6"] },
    { "id": 8, "tasks": ["5.7", "6.1"] },
    { "id": 9, "tasks": ["6.2"] },
    { "id": 10, "tasks": ["6.3"] },
    { "id": 11, "tasks": ["7"] },
    { "id": 12, "tasks": ["8.1"] }
  ]
}
```
