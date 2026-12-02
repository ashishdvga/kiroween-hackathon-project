# Implementation Plan: Dashboard Layout

## Overview

Implements the dashboard frame (REQ-41 to REQ-43): four corner areas around a centred globe, a controls row under it, a Kalvec link with placeholder wordmarks, and a compact layout below 768 px. The language is TypeScript (strict), as in the design. Layout maths lives in pure functions in `lib/dashboardLayout.ts`. `DashboardShell` is refactored to take named slot props and does not own slot content.

Requirement citations use the form `REQ-41 (Req 1.2)`: the REQ number from `docs/dev-spec.md`, then the criterion number in `requirements.md` (Req 1 = REQ-41, Req 2 = REQ-42, Req 3 = REQ-43, Req 4 = design source and theming).

## Ordering

This spec runs after the following specs, which provide the slot contents:

1. globe (REQ-8 to REQ-14): `globe` and `instructionPrompt` slots.
2. live-data (REQ-29 to REQ-33): `clockReadout`, `locationsReadout`, `usersReadout` slots.
3. anomaly-meter (REQ-23 to REQ-28): `meter` slot.
4. atmosphere-sequence (REQ-15 to REQ-22): `screenOverlay` slot and the `isInteractive`/`inert` gate.
5. accessibility-comfort (REQ-36, REQ-38): `controls` slot.

Tasks 5.1 and 5.3 assume those components exist and pass them into the new slot props. If one is missing when this spec starts, leave that slot `undefined`. Do not stub or redefine another spec's component here.

## Tasks

- [ ] 1. Config, settings and placeholder logos
  - [ ] 1.1 Add `dashboardLayoutConfig` to `config/opening.config.ts`
    - Add the block from the design: `compactBreakpointPx: 768`, `edgeGapPx`, `desktop` and `compact` sizing (corner width/height, controls row height, globe-to-controls gap) and `minTouchTargetPx: 44`.
    - Export `DashboardLayoutConfig` as `typeof dashboardLayoutConfig`.
    - No value from this block may appear as a literal in `components/dashboard/*` or `lib/dashboardLayout.ts`.
    - _Requirements: REQ-43 (Req 3.1, 3.2, 3.12), REQ-41 (Req 1.1), Req 4.4_

  - [ ] 1.2 Create placeholder wordmark logo SVGs
    - Add `public/images/erebos-logo.svg` and `public/images/kalvec-logo.svg` as simple text-based wordmarks in the OSD monospace style, using `currentColor` so they follow the phase palette.
    - Original artwork only. Do not copy any third-party logo.
    - _Requirements: REQ-42 (Req 2.5), Req 4.3_

  - [ ] 1.3 Extend `content/settings.json`
    - Keep the existing `landing` block unchanged.
    - Add `siteName` (`"Erebos Archive"`), `logo` (`{ "src": "/images/erebos-logo.svg", "name": "Erebos Archive" }`, the design's `erebosArchive` entry), and `kalvec` with a placeholder `url` (`"https://kalvec.example"`) and `logoSrc` (`"/images/kalvec-logo.svg"`).
    - Add a `Settings` type update (or extend the existing loader type) so `kalvec.url`, `kalvec.logoSrc` and the logo `src` are optional strings.
    - _Requirements: REQ-42 (Req 2.1, 2.5, 2.6)_

- [ ] 2. Layout geometry (pure functions)
  - [ ] 2.1 Create `lib/dashboardLayout.ts`
    - Export `LayoutMode`, `Rect`, `DashboardGeometry`, `layoutModeForWidth`, `computeDashboardGeometry`, `fitsViewport`, `rectsOverlap` and `cornerPairs` as specified in the design.
    - `computeDashboardGeometry` takes all sizes from `DashboardLayoutConfig`. It centres the globe horizontally and centres the globe + gap + controls block vertically between the top and bottom corner rows.
    - _Requirements: REQ-41 (Req 1.2, 1.3, 1.8, 1.9), REQ-43 (Req 3.3, 3.6, 3.8, 3.9)_

  - [ ] 2.2 Create `lib/useViewportWidth.ts`
    - Resize-listener hook (ResizeObserver on `documentElement` as fallback) returning `number | null`. It returns `null` before the client measures.
    - Cleans up on unmount. Switching mode does not reload the page.
    - _Requirements: REQ-43 (Req 3.11)_

  - [ ]* 2.3 Write property test for layout mode
    - File: `lib/__tests__/layoutMode.property.test.ts`
    - **Property 1: Layout mode is a pure function of viewport width and the breakpoint**
    - Generate widths (zero, negative, fractional, very large) and breakpoints. Assert `"compact"` iff `width < breakpoint`, and that repeated calls agree.
    - Minimum 100 runs. Tag: `Feature: dashboard-layout, Property 1`.
    - **Validates: Requirements 3.3 (REQ-43)**

  - [ ]* 2.4 Write property test for no scrolling
    - File: `lib/__tests__/dashboardFitsViewport.property.test.ts`
    - **Property 2: No scrolling at 1280×720 and larger, in both layout modes**
    - Generate widths ≥ 1280 with heights ≥ 720, and compact widths in [320, breakpoint). Assert `fitsViewport` for the mode chosen by `layoutModeForWidth`.
    - **Validates: Requirements 1.2, 3.9 (REQ-41, REQ-43)**

  - [ ]* 2.5 Write property test for no overlap
    - File: `lib/__tests__/dashboardNoOverlap.property.test.ts`
    - **Property 3: Corner areas, the globe area and the controls row never overlap**
    - Viewports at or above 320×480, both modes. Assert `rectsOverlap` is false for every pair in `cornerPairs` plus the globe and controls rects.
    - **Validates: Requirements 1.3, 1.8, 1.9 (REQ-41)**

  - [ ]* 2.6 Write property test for globe centring
    - File: `lib/__tests__/dashboardGlobeCentred.property.test.ts`
    - **Property 4: The globe area is centred in the space left over after the corners and controls row**
    - Assert horizontal centre equals viewport centre, and the vertical centre of globe + gap + controls equals the vertical centre between the top and bottom corner rows.
    - **Validates: Requirements 1.8 (REQ-41)**

- [ ] 3. Corner, wordmark and Kalvec link components
  - [ ] 3.1 Create `components/dashboard/Wordmark.tsx`
    - Text-based placeholder rendering `<span className="wordmark">{name}</span>`.
    - _Requirements: REQ-42 (Req 2.5)_

  - [ ] 3.2 Create `components/dashboard/KalvecLink.tsx`
    - Export `kalvecLinkMode(settings)` (trim URL, treat blank logo as null) and `KalvecLink`.
    - With a URL: `<a href target="_blank" rel="noopener noreferrer" aria-label="Kalvec (opens in a new tab)">`. Without: a plain `<span>`, with no anchor and no tab stop.
    - Image when `logoSrc` is present (`alt=""`, since the anchor carries the name), otherwise `Wordmark`.
    - _Requirements: REQ-42 (Req 2.1, 2.2, 2.3, 2.4, 2.5, 2.6)_

  - [ ] 3.3 Create `components/dashboard/CornerArea.tsx`
    - Props `name`, `children?`, optional `aria-hidden`. Renders a positioned grid cell with `data-corner={name}`. With no children it renders an empty element with no interactive content.
    - _Requirements: REQ-41 (Req 1.3, 1.6, 1.11)_

  - [ ]* 3.4 Write property test for a present Kalvec URL
    - File: `lib/__tests__/kalvecLinkPresent.property.test.ts`
    - **Property 5: A present Kalvec URL always produces a correctly-attributed link**
    - Generate non-empty URLs (whitespace, query strings, fragments). Assert `kalvecLinkMode` returns the trimmed `href`, and that `renderToStaticMarkup(createElement(KalvecLink, …))` contains `target="_blank"`, `rel="noopener noreferrer"` and the accessible name.
    - **Validates: Requirements 2.1, 2.2, 2.3, 2.4 (REQ-42)**

  - [ ]* 3.5 Write property test for an absent Kalvec URL
    - File: `lib/__tests__/kalvecLinkAbsent.property.test.ts`
    - **Property 6: An absent Kalvec URL always renders plain, non-interactive text**
    - Generate `undefined`, `null`, empty and whitespace-only URLs. Assert mode is `text` and the markup has no `<a`, no `href`, and no `tabindex`.
    - **Validates: Requirements 2.6 (REQ-42)**

  - [ ]* 3.6 Write property test for the wordmark fallback
    - File: `lib/__tests__/wordmarkFallback.property.test.ts`
    - **Property 7: A missing logo image always falls back to the text wordmark**
    - Generate `undefined`, `null`, empty and whitespace `logoSrc`, crossed with URL present or absent. Assert the markup contains `class="wordmark"` and no `<img`.
    - **Validates: Requirements 2.5 (REQ-42)**

- [ ] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 5. DashboardShell slot refactor and compact layout CSS
  - [ ] 5.1 Refactor `components/dashboard/DashboardShell.tsx` to named slots
    - Add props `logo`, `clockReadout`, `kalvecLink`, `locationsReadout`, `usersReadout`, `placePreview`, `instructionPrompt`, `meter`, `globe`, `controls`, `screenOverlay` (all optional `ReactNode`). Keep the existing `state` prop and phase class behaviour.
    - Compose as in the design: top-left (`logo`, `clockReadout`), top-right (`kalvecLink`, `locationsReadout`, `usersReadout`), bottom-left (`placePreview`, `aria-hidden`), bottom-right (`instructionPrompt` over `meter`), a `<section aria-label="Globe" data-testid="globe-area">` with `touch-action: none`, and `screenOverlay` drawn last.
    - Everything except `controls` sits inside the single `inert`/`aria-disabled` wrapper driven by `isInteractive(state.phase)`. `controls` is a sibling rendered after the wrapper, in `.dashboard-controls-row`.
    - Use `useViewportWidth` and `layoutModeForWidth` with `dashboardLayoutConfig.compactBreakpointPx`. Treat `null` as desktop. Set `data-layout-mode` and the `dashboard-grid--{mode}` class.
    - Remove any slot content previously hard-coded in the shell. Existing callers keep working because every prop is optional.
    - _Requirements: REQ-41 (Req 1.1, 1.3 to 1.11), REQ-43 (Req 3.4, 3.5, 3.7, 3.10, 3.11), Req 4.3, 4.4_

  - [ ] 5.2 Add dashboard grid and compact layout CSS in `app/globals.css`
    - `.dashboard-grid`: `display: grid`, `height: 100dvh`, `overflow: hidden`. Corner, globe-area and controls-row placement uses CSS variables fed from `dashboardLayoutConfig` (set as inline custom properties by the shell), not literal sizes.
    - `.dashboard-grid--compact`: smaller counter type size, globe fills the centre, instruction prompt and meter along the bottom, controls row kept below the globe without covering it, and `min-width`/`min-height` of `var(--min-touch-target)` on controls row buttons.
    - Colours come only from the phase custom properties. Add a visible focus outline in both palettes for `.dashboard-grid a:focus-visible`. Add a `prefers-reduced-motion` rule for any transition added here.
    - _Requirements: REQ-43 (Req 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.12), REQ-42 (Req 2.7), Req 4.3, 4.4_

  - [ ] 5.3 Wire slots at the call site
    - In the file that renders `DashboardShell` (`app/page.tsx` or the existing dashboard mount), pass `logo` (`Wordmark`/`<img>` from the settings `logo` entry using `siteName`) and `kalvecLink` (`KalvecLink` with `settings.kalvec`).
    - Pass the components provided by the globe, live-data, anomaly-meter, atmosphere-sequence and accessibility-comfort specs into their slots, as described under Ordering. Leave `placePreview` undefined.
    - _Requirements: REQ-41 (Req 1.4 to 1.7, 1.10), REQ-42 (Req 2.1)_

  - [ ]* 5.4 Write unit tests for shell composition
    - Cover the fixed facts in the design's Testing Strategy: 100dvh and hidden overflow, each corner in its named position, slot placement for all four corners, an empty `placePreview` with no interactive elements, `controls` outside the `inert` wrapper, `touch-action: none` on the globe area, 44×44 touch targets under compact, and `compactBreakpointPx === 768`.
    - _Requirements: REQ-41 (Req 1.1, 1.4 to 1.7, 1.10, 1.11), REQ-43 (Req 3.2, 3.10, 3.12)_

- [ ] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 7. Figma reconciliation and owner-supplied assets
  - [ ] 7.1 Reconcile the layout with Figma once the dashboard frames exist
    - Blocked until the page "Main Dashbord + Overlay" in Figma file `ZrjI3rmt9icDvWkBMrl7qI` contains frames. Until then the layout follows the wireframe in `docs/dev-spec.md`.
    - When frames exist, compare corner sizes, gaps, type sizes and the compact arrangement with `dashboardLayoutConfig` and `globals.css`. Update config values and CSS, and record each difference as a dated revision note at the end of `requirements.md` and `design.md`.
    - _Requirements: Req 4.1, 4.2, REQ-41, REQ-43_

  - [ ] 7.2 Manual (owner): supply the real Kalvec URL and logo artwork
    - Not a coding-agent task. The spec owner supplies the real Kalvec URL and final logo artwork (Kalvec, and Erebos Archive if replacing the placeholder).
    - Then replace `kalvec.url`, `kalvec.logoSrc` and the logo `src` in `content/settings.json`, and drop the artwork into `public/images/`. No component change is needed.
    - Record the artwork's licence or permission in credits.
    - _Requirements: REQ-42 (Req 2.1, 2.5)_

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP.
- Each of the 7 correctness properties has its own test file under `lib/__tests__`.
- Task 7.2 is a manual owner task and sits outside the coding-agent scope. Task 7.1 is blocked on Figma frames.
- No timings or breakpoints are hardcoded in components (Req 4.4); all come from `config/opening.config.ts`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["1.3", "2.1", "2.2", "3.1", "3.3"] },
    { "id": 2, "tasks": ["2.3", "2.4", "2.5", "2.6", "3.2"] },
    { "id": 3, "tasks": ["3.4", "3.5", "3.6"] },
    { "id": 4, "tasks": ["4"] },
    { "id": 5, "tasks": ["5.1", "5.2"] },
    { "id": 6, "tasks": ["5.3"] },
    { "id": 7, "tasks": ["5.4"] },
    { "id": 8, "tasks": ["6"] },
    { "id": 9, "tasks": ["7.1", "7.2"] }
  ]
}
```
