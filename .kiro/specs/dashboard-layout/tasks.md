# Implementation Plan: Dashboard Layout

## Overview

The dashboard layout (REQ-41 to REQ-43) is already built and shipped. It is a single client component, `components/dashboard/DashboardShell.tsx`, plus the `.dash` / `.d-grid` rules in `app/dashboard.css`. A CSS grid places six named areas (logo, readouts, globe, clock, controls, side). The tablet and mobile layouts come from two plain CSS media queries, `max-width: 959px` and `max-width: 519px`. No JavaScript decides which layout applies. The layout was built to match the Figma frames (file `ZrjI3rmt9icDvWkBMrl7qI`), not the original dev-spec wireframe.

An earlier version of this file described an architecture that was never built: `lib/dashboardLayout.ts`, `lib/useViewportWidth.ts`, `Wordmark.tsx`, `CornerArea.tsx`, a `dashboardLayoutConfig` block with `compactBreakpointPx: 768`, a placeholder `erebos-logo.svg`, an `erebosArchive` settings field, and slot props on `DashboardShell`. Those tasks have been removed. A search of the repository outside `.kiro/` finds none of those names.

Only two real gaps remain, both documented under "Known gaps" in `design.md`. They are the only open tasks below.

Requirement citations use the form `REQ-41 (Req 1.10)`: the REQ number from `docs/dev-spec.md`, then the criterion number in `requirements.md`.

## Tasks

### Completed work (historical, no action needed)

- [x] 1. Six-area CSS grid and full-viewport frame
  - `components/dashboard/DashboardShell.tsx` renders `.dash` (`position: fixed; inset: 0; overflow: hidden`) containing `.d-grid`. The grid has six named areas: logo, readouts, globe, clock, controls, side. `DashboardShell` takes only `{ state: PhaseState }`.
  - The glitch overlay and the `.glitch-lock-capture` div are conditional JSX inside `DashboardShell`.
  - _Requirements: REQ-41 (Req 1.1, 1.3, 1.4, 1.5, 1.7, 1.8, 1.9)_

- [x] 2. Dashboard HUD components
  - `components/dashboard/Hud.tsx` exports `Logo`, `LiveReadouts`, `ClockPanel`, `MeterPanel`, `Controls` (Sound and Calm mode only) and `ZoomControls`.
  - `Logo` renders the real artwork `public/images/dashboard/logo-gate.png` at a path hardcoded in the component, beside the `settings.siteName` text. There is no wordmark fallback and no `logoSrc` settings field.
  - _Requirements: REQ-41 (Req 1.4, 1.5, 1.7), REQ-42 (Req 2.1)_

- [x] 3. Tablet and mobile layouts in `app/dashboard.css`
  - Tablet: `@media (max-width: 959px)`, Figma 641 x 800. Mobile: `@media (max-width: 519px)`, Figma 360 x 800. Both redefine `.d-grid` areas and sizes in CSS.
  - `.globe-surface` sets `touch-action: none`. `.d-btn` is 43 px high on tablet and 44 px high on mobile.
  - The place overlay narrow-screen fix lives in `@media (max-width: 767px)`.
  - _Requirements: REQ-43 (Req 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 3.13)_

- [x] 4. Glitch-phase lockout
  - `glitch = atm.phase === "glitch"` disables `Controls` and `ZoomControls` and the globe. `lockedAttempt` state swaps the instruction to `settings.dashboard.instructions.locked`. `.glitch-lock-capture` catches pointer attempts.
  - _Requirements: REQ-41 (Req 1.10)_

- [x] 5. Figma reconciliation
  - The shipped layout was built against the real Figma frames. `requirements.md` and `design.md` were rewritten to describe the shipped code.
  - _Requirements: Req 4.1, 4.2, 4.3_

### Open work (real gaps)

- [ ] 6. Make the glitch lock-capture div keyboard-reachable
  - In `components/dashboard/DashboardShell.tsx`, the `.glitch-lock-capture` div has `onKeyDown={onLockedAttempt}` but no `tabIndex`, so the handler can never fire from a keyboard. The comment above `.glitch-lock-capture` in `app/dashboard.css` already says the div is focusable.
  - Add `tabIndex={0}` to the div (or an equivalent mechanism, such as a `keydown` listener on `document` while `glitch` is true), so that a key press during the glitch phase swaps the instruction to "You are no longer in control." The lockout must continue to apply to pointer and touch attempts.
  - Confirm the div does not trap focus after the glitch ends. It is removed from the DOM when `glitch` is false, so focus must fall back to a sensible element.
  - Update the Known gaps entry and the "Keyboard press during the glitch" row in `design.md`, plus the comment in `app/dashboard.css` if its wording changes.
  - _Requirements: REQ-41 (Req 1.10)_

- [ ] 7. Move the 150 ms zoom-bounds poll interval into config
  - `DashboardShell.tsx` polls `globeRef.current?.getZoom()` with a literal `150` in `setInterval`. Requirement 4, criterion 4 says the dashboard contains no hardcoded timing values, and the project rule is that every timing lives in `config/opening.config.ts`.
  - Add a named field for the poll interval to `config/opening.config.ts` (next to the existing globe or zoom tuning values), and read it in `DashboardShell.tsx`. Keep the value at 150 ms. Do not change behaviour.
  - Update the "Zoom bounds are polled" entry in `design.md` to point at the config field.
  - _Requirements: Req 4.4_

## Notes

- Tasks 1 to 5 are complete and kept only as a record of what was built. They have no checkbox left to act on and do not appear in the dependency graph.
- Tasks 6 and 7 are the only open work. Both edit `components/dashboard/DashboardShell.tsx`, so they are in separate waves.
- No test tasks are listed. There are no dashboard layout tests today, and the design's Testing Strategy notes that the layout is CSS and JSX with no pure logic to property-test. Adding component tests would need `@testing-library/react` and a jsdom environment, which the repo does not configure. That is a separate decision and is not tracked here.
- Not tracked because they are not gaps: the text-wordmark fallback (Req 1.12, never exercised since real artwork always ships) and the Place_Preview_Slot (Req 1.6 and 1.11, superseded by `PlaceOverlay`).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["6"] },
    { "id": 1, "tasks": ["7"] }
  ]
}
```
