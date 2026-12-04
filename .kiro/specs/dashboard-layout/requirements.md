# Requirements Document

## Introduction

This spec covers the Erebos Archive (now Oma Gate Archive) dashboard layout: the single full-screen view shown after the visitor clicks "Open Monitor". Four corner areas frame a centred globe, and a controls row sits directly under the globe. It covers REQ-41 to REQ-43 from `docs/dev-spec.md`.

The layout is a frame only. The content of each area is specified elsewhere: the globe (REQ-8 to REQ-14), live readouts (REQ-29 to REQ-33), the anomaly meter (REQ-23 to REQ-28), the controls (REQ-36, REQ-38) and the place overlay (`components/dashboard/PlaceOverlay.tsx`, no separate spec - see the globe spec's design.md for how it is wired in).

**Figma status (revised): real frames exist.** This spec was originally scaffolded before any Figma frame existed for the "Main Dashbord + Overlay" page, so it followed the wireframe description in `docs/dev-spec.md`. That page now has real frames in Figma file `ZrjI3rmt9icDvWkBMrl7qI` (dashboard, globe area, controls row, place overlay), and the shipped layout (`components/dashboard/DashboardShell.tsx`, `app/dashboard.css`) was built to match those frames, not the old wireframe text. Where this document and Figma disagree, Figma and the shipped CSS are correct; treat the "Assumptions" and "Figma status" language below as historical context for how the spec was scaffolded, not as open questions.

**Assumptions (resolved):**

- The layout uses CSS grid on a `.dash`/`.d-grid` container, `position: fixed; inset: 0; overflow: hidden` (not literally `height: 100dvh`, but the same fixed-to-viewport effect).
- The Erebos Archive logo and wordmark are real artwork (`public/images/dashboard/logo-gate.png`), not a placeholder.
- The compact-layout breakpoints live in `app/dashboard.css` as plain CSS media queries (`max-width: 959px` tablet, `max-width: 519px` mobile) matching the Figma tablet (641x800) and mobile (360x800) frames, not a single `768px` value read from `config/opening.config.ts` - there is no `compactBreakpointPx` config field in the shipped code.

## Glossary

- **Dashboard**: The full-screen view shown after the "Open Monitor" CTA click.
- **Dashboard_Layout**: `components/dashboard/DashboardShell.tsx` plus the `.dash`/`.d-grid` rules in `app/dashboard.css`.
- **Corner_Area**: One of four regions pinned to a viewport corner: top left, top right, bottom left, bottom right. In the shipped CSS these are `.d-area-logo`, `.d-area-readouts`, `.d-area-clock`, `.d-area-side` (there is no separate "bottom-left" area in the real grid - REQ-41.6/41.11's Place_Preview_Slot was never built; see the note under Requirement 1).
- **Globe_Area**: `.d-area-globe` / `.globe-box`, the central region that hosts the globe and the Zoom_In/Zoom_Out controls (REQ-109, see the globe spec).
- **Controls_Row**: `.d-area-controls`, rendering `Hud.tsx`'s `Controls` component (Sound, Calm mode). There is no Skip intro control in the shipped code.
- **Locked_Attempt_Message**: Revised behaviour (see Requirement 1, criterion 10): every control in the Controls_Row, plus the Zoom_In/Zoom_Out controls, disables during the glitch phase with no exemption. See the atmosphere-sequence spec's revised Requirement 19.
- **Place_Preview_Slot**: **Not built.** The dev spec's bottom-left corner reserved for a place preview was superseded by the place overlay (`PlaceOverlay.tsx`), which opens as a full backdrop over the whole dashboard on click, not as a corner-area preview.
- **Instruction_Prompt**: The globe instruction text shown in the bottom-right area (`.d-area-side` / `.d-area-instruction`).
- **Anomaly_Meter**: The meter shown under the Instruction_Prompt (`.d-area-meter`, `Hud.tsx`'s `MeterPanel`).
- **Settings_File**: `content/settings.json`.
- **Opening_Config**: `config/opening.config.ts`.
- **Compact_Breakpoint**: In the shipped CSS, two breakpoints (959px tablet, 519px mobile), not a single configured value.
- **Compact_Layout**: The layout applied when the viewport width is below 959px (tablet) or 519px (mobile).
- **Desktop_Layout**: The layout applied at 960px and above.

## Requirements

### Requirement 1: Full-screen dashboard frame (REQ-41)

**User Story:** As a visitor on a desktop screen, I want the dashboard to fill my screen without scrolling, so that the whole archive is visible at once.

#### Acceptance Criteria

1. THE Dashboard_Layout SHALL render as a fixed-to-viewport container (`.dash { position: fixed; inset: 0; overflow: hidden; }`) so no scrollbar can appear.
2. WHILE the viewport is 1280 x 720 pixels or larger, THE Dashboard_Layout SHALL fit all content within the viewport with no vertical or horizontal scrolling.
3. THE Dashboard_Layout SHALL pin one Corner_Area to each used corner of the viewport.
4. THE Dashboard_Layout SHALL place the top-left Corner_Area contents as the Erebos Archive logo, and the local time, day and year readout.
5. THE Dashboard_Layout SHALL place the top-right Corner_Area contents as the haunted locations counter and the users live counter.
6. **Revised:** there is no bottom-left Place_Preview_Slot in the shipped layout. The place preview is the full-screen `PlaceOverlay` backdrop opened by clicking a globe point, not a dedicated corner area.
7. THE Dashboard_Layout SHALL place the Instruction_Prompt in the bottom-right area, with the Anomaly_Meter underneath.
8. THE Dashboard_Layout SHALL centre the Globe_Area horizontally and vertically between the Corner_Areas.
9. THE Dashboard_Layout SHALL place the Controls_Row directly under the Globe_Area.
10. **Revised (was: "outside the Inert_Wrapper... remain operable during the glitch phase"):** the Controls_Row, and the Globe_Area's Zoom_In/Zoom_Out controls, now disable during the glitch phase with no exemption, at the product owner's explicit request. An attempted click/tap/key anywhere on the dashboard while locked shows "You are no longer in control." in the Instruction_Prompt until the phase ends. See the atmosphere-sequence spec's revised Requirement 19 for the full rationale and history.
11. **Removed:** see criterion 6. There is no Place_Preview_Slot to render with no visible content.
12. WHERE the Settings_File provides no logo image for Erebos Archive, THE Dashboard_Layout SHALL render a text-based placeholder wordmark in its place. **[Not exercised in practice: real artwork always ships.]**

### Requirement 2: Removed - see docs/dev-spec.md REQ-42

**User Story:** As a spec reader, I want the removed REQ-42 marked, so that the REQ numbers stay matched to `docs/dev-spec.md`.

REQ-42 was removed at the owner's request, and no third-party credit or link remains under the dashboard logo. The number is kept as a gap so that Requirement 3 stays matched to REQ-43. The text-based placeholder wordmark fallback for the Erebos Archive logo now sits in Requirement 1 (criterion 12).

#### Acceptance Criteria

1. THE Dashboard_Layout SHALL render the Erebos Archive logo in the top-left Corner_Area with no credit line or link beneath it.

### Requirement 3: Compact layout (REQ-43)

**User Story:** As a visitor on a phone, I want the same experience in a layout built for a small screen, so that I can use every part of the dashboard by touch.

#### Acceptance Criteria

1. **Revised:** the Dashboard_Layout does not read a single Compact_Breakpoint from the Opening_Config. `app/dashboard.css` defines the tablet and mobile breakpoints directly as media queries, matching the real Figma tablet (641x800) and mobile (360x800) frames.
2. **Revised:** there are two breakpoints in the shipped CSS (959px, 519px), not one 768px value.
3. WHILE the viewport width is below 959px, THE Dashboard_Layout SHALL apply the tablet Compact_Layout; below 519px, the mobile Compact_Layout.
4. WHILE the Compact_Layout applies, THE Dashboard_Layout SHALL place the Erebos Archive logo and the local time readout in the top-left Corner_Area.
5. WHILE the Compact_Layout applies, THE Dashboard_Layout SHALL place the counters in the top-right Corner_Area at a smaller type size than the Desktop_Layout.
6. WHILE the Compact_Layout applies, THE Dashboard_Layout SHALL let the Globe_Area fill the centre of the viewport between the top and bottom areas.
7. WHILE the Compact_Layout applies, THE Dashboard_Layout SHALL place the Instruction_Prompt and the Anomaly_Meter along the bottom of the viewport.
8. WHILE the Compact_Layout applies, THE Dashboard_Layout SHALL keep the Controls_Row reachable without covering the globe, subject to the glitch-phase lockout in Requirement 1, criterion 10.
9. WHILE the Compact_Layout applies, THE Dashboard_Layout SHALL fit all content within the viewport with no scrolling.
10. THE Globe_Area SHALL set `touch-action: none`, so that a one-finger drag rotates the globe instead of scrolling the page, and a two-finger pinch zooms the globe itself (REQ-109) rather than the page.
11. WHEN the viewport width crosses a breakpoint, THE Dashboard_Layout SHALL switch Compact/Desktop layouts without a page reload, since it is plain responsive CSS, not a JS-driven mode switch.
12. WHILE the Compact_Layout applies, THE Dashboard_Layout SHALL give each interactive control in the Controls_Row a touch target of at least 44 x 44 CSS pixels.
13. **New:** the place overlay (`PlaceOverlay.tsx`) SHALL also fit the viewport without clipping at both compact breakpoints - this was a real bug (fixed-pixel-width columns overflowing a phone screen) found and fixed after this spec's first draft; see `app/dashboard.css`'s `@media (max-width: 767px)` overlay rules.

### Requirement 4: Design source and theming

**User Story:** As a developer, I want the layout to stay consistent with the design source, so that the built dashboard matches the real Figma frames.

#### Acceptance Criteria

1. **Revised:** the Dashboard_Layout now follows the real Figma frames for the "Main Dashbord + Overlay" page (file `ZrjI3rmt9icDvWkBMrl7qI`), not the `docs/dev-spec.md` wireframe description. The wireframe text is historical: it described the layout before any frame existed.
2. **Done:** this reconciliation already happened. Any future Figma change should be treated the same way - update this document (or add a dated revision note) so it does not drift from the live design again.
3. THE Dashboard_Layout SHALL take all colours from the CSS custom properties of the active phase, so that a phase change requires one class change.
4. THE Dashboard_Layout SHALL contain no hardcoded timing values.