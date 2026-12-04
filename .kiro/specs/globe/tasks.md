# Implementation Plan: Globe Zoom

## Overview

The globe itself (REQ-8 to REQ-14 and the related assumption requirements) already ships in `components/dashboard/Globe.tsx`, `GlobeRoot.tsx`, `globeTexture.ts` and `lib/globeMath.ts` - see `design.md` for how that real code is structured. The only requirement not yet built is Requirement 109 (zoom, ASM-9). This plan implements zoom only, on top of the real, shipped architecture. Language is TypeScript (strict). Pure logic (`clampZoom`) lands first so it is property-testable before any component wiring.

Out of scope for this plan: every gap already flagged in design.md's "Known gaps" section (tap-label duration, WebGL fallback, pixel-ratio breakpoint, visibility pause, etc.) - those belong to a separate pass on the existing requirements, not to zoom.

## Tasks

- [x] 1. Config and pure zoom clamp
  - [x] 1.1 Add zoom fields to `globeConfig`
    - In `config/opening.config.ts`, add `minCameraZ`, `zoomWheelStep`, `zoomPinchSensitivity` and `zoomButtonStep` to the existing flat `globeConfig` object (not nested), with values consistent with `cameraZ: 4.02` as `Min_Zoom` and `minCameraZ` close enough that two points 1 degree of arc apart separate on screen (REQ-109.5, REQ-109.6).
    - _Requirements: 109.4, 109.5, 109.6, 109.10_

  - [x] 1.2 Implement `clampZoom` in `lib/globeMath.ts`
    - Add `export function clampZoom(current: number, deltaCameraZ: number, min: number, max: number): number`, mirroring `clampTilt`'s shape and behaviour exactly (same clamp pattern, no side effects, no dependency on React or three.js).
    - _Requirements: 109.4_

  - [ ]* 1.3 Write property test for `clampZoom` (not built; covered only by the inline assertion in lib/__tests__/dashboard.property.test.ts, no dedicated property file)
    - File: `lib/__tests__/globeZoomClamp.property.test.ts`
    - **Property 16: Zoom is clamped to the configured range**
    - Generate random current values (including out-of-range ones), random deltas (including very large positive/negative), and random min/max pairs; assert the result is always within `[min, max]`.
    - **Validates: Requirements 109.4**

- [x] 2. Checkpoint - Ensure all tests pass
  - Done: npm run test passed with clampZoom covered inline in lib/__tests__/dashboard.property.test.ts.

- [x] 3. Wire zoom state and input into `Globe.tsx`
  - [x] 3.1 Add `zoom` to the `Control` ref and initialise the camera from it
    - Add `zoom: number` to the `Control` interface in `components/dashboard/Globe.tsx`, initialised to `globeConfig.cameraZ`. Drive the `<Canvas>` camera's distance from `ctl.current.zoom` each frame (inside the existing `useFrame`, alongside the `spin`/`tilt` updates), instead of the current fixed `camera={{ position: [0, 0, globeConfig.cameraZ], ... }}`.
    - _Requirements: 109.4, 109.5_

  - [x] 3.2 Add the wheel handler
    - Add an `onWheel` handler on the `.globe-surface` div (new; it has none today) that reads `event.deltaY`, checks `flags.current.interactive` first exactly like `down`/`key` do, and calls `clampZoom(ctl.current.zoom, sign(deltaY) * globeConfig.zoomWheelStep, globeConfig.minCameraZ, globeConfig.cameraZ)`, writing the result back to `ctl.current.zoom`. Call `event.preventDefault()` so the page itself never scrolls from a wheel-over-globe gesture.
    - _Requirements: 109.1, 109.9_

  - [x] 3.3 Add two-finger pinch zoom alongside the existing drag tracking
    - Extend the existing window-pointermove/pointerup drag tracking in `down()`/the attached `move`/`end` listeners (do not replace them - one-finger drag must keep working) to track a second active pointer by id. When a second pointer becomes active mid-gesture, compute the distance between the two active pointers on each `move` and convert the frame-to-frame distance delta into a zoom change via `clampZoom(ctl.current.zoom, delta * globeConfig.zoomPinchSensitivity, globeConfig.minCameraZ, globeConfig.cameraZ)`. If the second pointer lifts, fall back to ordinary one-finger drag using the remaining pointer, per the Error Handling table in design.md.
    - Gate on `flags.current.interactive`, same as every other handler.
    - _Requirements: 109.2, 109.9_

  - [x] 3.4 Reduced motion: direct jump, no easing
    - Confirm (and add a comment noting) that `clampZoom` and all three input handlers write `ctl.current.zoom` directly with no interpolation, so `osReduced` needs no special-case branch for zoom - the same way `clampTilt`-driven drag already has no separate reduced-motion code path for tilt itself (only inertia/idle-spin branch on `osReduced`).
    - _Requirements: 109.13_

  - [x] 3.5 Rate-limit brightness-affecting zoom changes to the flash-safety cap (satisfied by construction: zoom only moves the camera; confirmed no zoom path changes brightness or colour, so no guard was needed)
    - If any zoom step is wired to also change brightness or colour (it should not, by design - zoom only moves the camera), add a guard that drops more than 3 such changes per rolling 1-second window rather than queuing them. If, as expected, zoom never changes brightness/colour, record this as already satisfied by construction and skip the guard.
    - _Requirements: 109.14_

  - [ ]* 3.6 Write property test for the shared clamp path (not built)
    - File: `lib/__tests__/globeZoomInputRouting.property.test.ts`
    - **Property 17: Wheel, pinch and button zoom all route through the same clamp function**
    - **Validates: Requirements 109.1, 109.2, 109.3**

  - [ ]* 3.7 Write property test for zoom holding its value (not built)
    - File: `lib/__tests__/globeZoomHold.property.test.ts`
    - **Property 18: Zoom holds its value under a zero delta and never decays on its own**
    - **Validates: Requirements 109.7**

  - [ ]* 3.8 Write property test for interactivity gating (not built)
    - File: `lib/__tests__/globeZoomInteractiveGate.property.test.ts`
    - **Property 20: Non-interactive state blocks all zoom input identically to existing input**
    - Reuse the same harness pattern as the existing non-interactive test for drag/keyboard.
    - **Validates: Requirements 109.9, 13.1**

- [x] 4. Zoom buttons
  - [x] 4.1 Add `ZoomControls` to `components/dashboard/Hud.tsx`
    - Add a small exported component rendering a Zoom_In `<button>` and a Zoom_Out `<button>`, following the existing `Controls` component's conventions in the same file (plain `<button type="button">`, phase-driven CSS classes, no inline styles). Each click calls a passed-in `onZoomIn`/`onZoomOut` callback with a fixed step (`globeConfig.zoomButtonStep`).
    - Disable the Zoom_Out button when zoom is at `Min_Zoom` (`globeConfig.cameraZ`) and the Zoom_In button when zoom is at `Max_Zoom` (`globeConfig.minCameraZ`), via a `disabled` prop passed down from the current zoom value.
    - Ensure both buttons are reachable by Tab and show the existing visible focus outline in both palettes (reuse the focus-outline CSS already applied to other dashboard controls; do not invent a new outline style).
    - _Requirements: 109.3, 109.11, 109.12_

  - [x] 4.2 Wire `ZoomControls` into `DashboardShell` and `Globe`
    - Render `ZoomControls` near the globe in `components/dashboard/DashboardShell.tsx`, passing `onZoomIn`/`onZoomOut` callbacks that reach into `Globe`'s zoom state. Since `Control` is an internal ref inside `Globe.tsx`, expose a minimal imperative handle or lift the current-zoom value and a `zoomBy(step)` function out of `Globe` the same way `onSelect`/`onRotatedEnough` are already passed in as props, rather than reaching into the ref from outside.
    - Gate the buttons' effect on `interactive` the same way the globe's other input is gated - a button press while `interactive` is `false` should no-op.
    - _Requirements: 109.3, 109.9, 109.12_

  - [ ]* 4.3 Write property test for button disabled state (not built)
    - File: `lib/__tests__/globeZoomButtonBounds.property.test.ts`
    - **Property 19: Zoom-at-bound disables the corresponding button**
    - **Validates: Requirements 109.12**

  - [ ]* 4.4 Write unit tests for `ZoomControls` (not built; no components/dashboard/__tests__/ directory exists in the repo)
    - Buttons are real `<button>` elements reachable by Tab; Enter and Space on a focused button call the same handler as a click; at `Min_Zoom` the Zoom_Out button has `disabled`; at `Max_Zoom` the Zoom_In button has `disabled`.
    - _Requirements: 109.3, 109.11, 109.12_

- [x] 5. Checkpoint - Ensure all tests pass
  - Done: typecheck, npm run test and npm run build all pass with the shipped zoom implementation.

- [ ] 6. Manual verification
  - [ ]* 6.1 Verify zoom against the real dataset
    - Run the dev server, open the dashboard, and confirm: scroll-to-zoom and pinch-to-zoom both work without scrolling or zooming the page itself; the Zoom_In/Zoom_Out buttons work by click and by keyboard; zooming in separates a real dense cluster of places (e.g. the Seoul palace entries) enough to click them individually; zoom is ignored during the glitch phase and resumes working once recovery begins; zoom holds its level when the visitor stops interacting (it does not auto zoom-out).
    - _Requirements: 109.1, 109.2, 109.3, 109.6, 109.7, 109.9_

## Notes

- Tasks marked with `*` are optional and can be skipped for faster delivery, except 6.1 which is the final manual sign-off and should not be skipped before calling this requirement done.
- Property numbers (16-21) match `design.md`'s Part B properties; Property 21 (`clampZoom` is pure/state-free) is covered implicitly by 1.3 and is not a separate task.
- Cite `REQ-109.n` in commit messages for this work, since Requirement 109 has no dev-spec `REQ-n` number of its own (see requirements.md's introduction).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["1.3"] },
    { "id": 2, "tasks": ["2"] },
    { "id": 3, "tasks": ["3.1"] },
    { "id": 4, "tasks": ["3.2", "3.3"] },
    { "id": 5, "tasks": ["3.4", "3.5"] },
    { "id": 6, "tasks": ["3.6", "3.7", "3.8"] },
    { "id": 7, "tasks": ["4.1"] },
    { "id": 8, "tasks": ["4.2"] },
    { "id": 9, "tasks": ["4.3", "4.4"] },
    { "id": 10, "tasks": ["5"] },
    { "id": 11, "tasks": ["6.1"] }
  ]
}
```