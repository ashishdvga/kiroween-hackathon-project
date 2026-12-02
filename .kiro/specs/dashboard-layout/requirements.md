# Requirements Document

## Introduction

This spec covers the Erebos Archive dashboard layout: the single full-screen view shown after the visitor clicks "Open Monitor". Four corner areas frame a centred globe, and a controls row sits directly under the globe. It covers REQ-41 to REQ-43 from `docs/dev-spec.md`.

The layout is a frame only. The content of each area is specified elsewhere: the globe (REQ-8 to REQ-14), live readouts (REQ-29 to REQ-33), the anomaly meter (REQ-23 to REQ-28), the controls (REQ-36, REQ-38) and the place preview (specified separately).

**Figma status:** the page "Main Dashbord + Overlay" in Figma file `ZrjI3rmt9icDvWkBMrl7qI` contains no frames yet. This spec therefore follows the wireframe description in `docs/dev-spec.md`. The layout will be reconciled with Figma when frames exist, and any difference will be recorded as a revision to this spec.

**Assumptions:**

- The layout uses CSS grid on a container of 100dvh height with hidden overflow.
- The Kalvec URL and both logo images come from `content/settings.json`, with placeholder values until final values arrive.
- Placeholder wordmark logos (text-based) stand in until real artwork arrives.
- The compact-layout breakpoint (768 px) lives in `config/opening.config.ts`, never in components.

## Glossary

- **Dashboard**: The full-screen view shown after the "Open Monitor" CTA click.
- **Dashboard_Layout**: The component that arranges the four corner areas, the globe area and the controls row.
- **Corner_Area**: One of four regions pinned to a viewport corner: top left, top right, bottom left, bottom right.
- **Globe_Area**: The central region that hosts the globe.
- **Controls_Row**: The row holding the Sound, Calm mode and Skip intro controls, placed directly under the Globe_Area.
- **Inert_Wrapper**: The wrapper element that makes interactive dashboard content ignore input during the glitch phase (REQ-19). The Controls_Row is not a child of this wrapper.
- **Place_Preview_Slot**: The empty bottom-left Corner_Area reserved for the place preview.
- **Instruction_Prompt**: The globe instruction text shown in the bottom-right Corner_Area.
- **Anomaly_Meter**: The meter shown under the Instruction_Prompt.
- **Kalvec_Link**: The top-right logo link to the Kalvec site.
- **Settings_File**: `content/settings.json`.
- **Opening_Config**: `config/opening.config.ts`.
- **Compact_Breakpoint**: The viewport width, read from the Opening_Config (768 px), below which the compact layout applies.
- **Compact_Layout**: The layout applied when the viewport width is below the Compact_Breakpoint.
- **Desktop_Layout**: The layout applied when the viewport width is at or above the Compact_Breakpoint.

## Requirements

### Requirement 1: Full-screen dashboard frame (REQ-41)

**User Story:** As a visitor on a desktop screen, I want the dashboard to fill my screen without scrolling, so that the whole archive is visible at once.

#### Acceptance Criteria

1. THE Dashboard_Layout SHALL render as a CSS grid container with a height of 100dvh and hidden overflow.
2. WHILE the viewport is 1280 × 720 pixels or larger, THE Dashboard_Layout SHALL fit all content within the viewport with no vertical or horizontal scrolling.
3. THE Dashboard_Layout SHALL pin one Corner_Area to each of the four viewport corners.
4. THE Dashboard_Layout SHALL place the top-left Corner_Area contents as the Erebos Archive logo, and the local time, day and year readout.
5. THE Dashboard_Layout SHALL place the top-right Corner_Area contents as the Kalvec_Link, the haunted locations counter and the users live counter.
6. THE Dashboard_Layout SHALL keep the bottom-left Corner_Area empty as the Place_Preview_Slot.
7. THE Dashboard_Layout SHALL place the Instruction_Prompt in the bottom-right Corner_Area, with the Anomaly_Meter underneath.
8. THE Dashboard_Layout SHALL centre the Globe_Area horizontally and vertically between the Corner_Areas.
9. THE Dashboard_Layout SHALL place the Controls_Row directly under the Globe_Area.
10. THE Dashboard_Layout SHALL render the Controls_Row outside the Inert_Wrapper, so that the Sound, Calm mode and Skip intro controls remain operable during the glitch phase.
11. WHILE the Dashboard is displayed, THE Dashboard_Layout SHALL render the Place_Preview_Slot with no visible content and no interactive elements.

### Requirement 2: Kalvec link (REQ-42)

**User Story:** As a visitor, I want the Kalvec logo to open the Kalvec site in a new tab, so that I can visit it without leaving the archive.

#### Acceptance Criteria

1. THE Kalvec_Link SHALL read its URL and logo image from the Settings_File.
2. WHEN the visitor activates the Kalvec_Link, THE Kalvec_Link SHALL open the configured URL in a new browser tab.
3. THE Kalvec_Link SHALL set `target="_blank"` and `rel="noopener noreferrer"` on its anchor element.
4. THE Kalvec_Link SHALL expose the accessible name "Kalvec (opens in a new tab)".
5. WHERE the Settings_File provides no logo image for Kalvec or for Erebos Archive, THE Dashboard_Layout SHALL render a text-based placeholder wordmark in its place.
6. IF the Settings_File provides no Kalvec URL, THEN THE Dashboard_Layout SHALL render the Kalvec logo as non-interactive text without a link.
7. THE Kalvec_Link SHALL be reachable by keyboard and show a visible focus outline in both the warm and dark palettes.

### Requirement 3: Compact layout (REQ-43)

**User Story:** As a visitor on a phone, I want the same experience in a layout built for a small screen, so that I can use every part of the dashboard by touch.

#### Acceptance Criteria

1. THE Dashboard_Layout SHALL read the Compact_Breakpoint from the Opening_Config.
2. THE Opening_Config SHALL define the Compact_Breakpoint as 768 pixels.
3. WHILE the viewport width is below the Compact_Breakpoint, THE Dashboard_Layout SHALL apply the Compact_Layout.
4. WHILE the Compact_Layout applies, THE Dashboard_Layout SHALL place the Erebos Archive logo and the local time readout in the top-left Corner_Area.
5. WHILE the Compact_Layout applies, THE Dashboard_Layout SHALL place the counters in the top-right Corner_Area at a smaller type size than the Desktop_Layout.
6. WHILE the Compact_Layout applies, THE Dashboard_Layout SHALL let the Globe_Area fill the centre of the viewport between the top and bottom areas.
7. WHILE the Compact_Layout applies, THE Dashboard_Layout SHALL place the Instruction_Prompt and the Anomaly_Meter along the bottom of the viewport.
8. WHILE the Compact_Layout applies, THE Dashboard_Layout SHALL keep the Controls_Row reachable without covering the globe.
9. WHILE the Compact_Layout applies, THE Dashboard_Layout SHALL fit all content within the viewport with no scrolling.
10. THE Globe_Area SHALL set `touch-action: none`, so that a one-finger drag rotates the globe instead of scrolling the page.
11. WHEN the viewport width crosses the Compact_Breakpoint, THE Dashboard_Layout SHALL switch between the Compact_Layout and the Desktop_Layout without a page reload.
12. WHILE the Compact_Layout applies, THE Dashboard_Layout SHALL give each interactive control in the Controls_Row a touch target of at least 44 × 44 CSS pixels.

### Requirement 4: Design source and theming

**User Story:** As a developer, I want the layout to stay consistent with the design source, so that the built dashboard matches the final Figma frames.

#### Acceptance Criteria

1. THE Dashboard_Layout SHALL follow the area arrangement in the Dashboard layout section of `docs/dev-spec.md` until Figma frames exist for the page "Main Dashbord + Overlay".
2. WHEN Figma frames exist for the page "Main Dashbord + Overlay", THE spec owner SHALL reconcile this document with the frames and record each difference as a revision.
3. THE Dashboard_Layout SHALL take all colours from the CSS custom properties of the active phase, so that a phase change requires one class change.
4. THE Dashboard_Layout SHALL contain no hardcoded timing values.
