# Design Document

## Overview

Dashboard_Layout is the frame `DashboardShell` renders once the visitor reaches the dashboard: a `100dvh`, overflow-hidden grid of four `Corner_Area`s around a centred `Globe_Area`, with a `Controls_Row` directly underneath it. It owns no content — the globe, the meter, the readouts and the controls are all slots filled by the globe, anomaly-meter, live-data and accessibility-comfort specs — and it owns no timing, since every size, breakpoint and gap it uses comes from `config/opening.config.ts`.

Design goals, in priority order:

1. **Layout mode is a pure function of one number.** `layoutModeForWidth(viewportWidthPx, breakpointPx)` is the single place "compact vs desktop" is decided. No component re-derives this from a media query string or a different threshold.
2. **Geometry is computed, not eyeballed.** The grid-template math (how big each corner is, where the globe sits, where the controls row sits) lives in plain functions in `lib/dashboardLayout.ts`, so "centred" and "no overlap" are properties of those functions, checkable without a browser.
3. **The shell composes slots; it does not invent them.** `DashboardShell` takes one named prop per slot (`logo`, `kalvecLink`, `locationsReadout`, `usersReadout`, `clockReadout`, `placePreview`, `instructionPrompt`, `meter`, `globe`, `controls`), each optional and defaulting to nothing rendered. Every other spec's design document already names the component that fills a given slot; this document does not redefine those components.
4. **Controls is the one slot outside the inert wrapper.** This spec does not re-implement `isInteractive`/`inert` (owned by atmosphere-sequence and accessibility-comfort); it only fixes where in the composition order the boundary sits, so those specs' gate has one, unambiguous outside-the-wrapper slot to exempt.
5. **Fail toward a visible, inert placeholder.** A missing Kalvec URL or logo image degrades to plain text, never to a broken `<a>` or a missing corner.

This spec covers REQ-41 to REQ-43. It does not define the globe (REQ-8 to REQ-14), the live readouts (REQ-29 to REQ-33), the anomaly meter (REQ-23 to REQ-28), the controls (REQ-36, REQ-38) or the place preview — each is a slot filled by its own spec.

## Architecture

```
components/dashboard/
 ├─ DashboardShell.tsx         (extended: named slot props, grid composition, inert wrapper boundary)
 ├─ CornerArea.tsx              (new: one positioned corner region; renders its children or nothing)
 ├─ KalvecLink.tsx              (new: reads settings, renders <a> or plain text per Requirement 2)
 └─ Wordmark.tsx                (new: text-based placeholder logo, used by KalvecLink and the Erebos Archive logo slot)

lib/dashboardLayout.ts          (new: layoutModeForWidth, grid geometry helpers, overlap check — all pure)
lib/useViewportWidth.ts         (new: tiny resize-observing hook feeding layoutModeForWidth; SSR-safe default)

config/opening.config.ts        (extended: dashboardLayoutConfig — breakpoint, gaps, corner sizing, controls row height)
content/settings.json           (extended: kalvec.url, kalvec.logoSrc, erebosArchive.logoSrc)
app/globals.css                 (extended: .dashboard-grid rules, touch-action: none on the globe area)
```

**Why `lib/dashboardLayout.ts` is separate from the component tree.** Every number this spec's requirements name (the 768 px breakpoint, "no scrolling at 1280×720 and larger", "centred", "no overlap") is a property of a *computation* from viewport size and config, not of a particular rendered DOM. Keeping that computation in plain functions means the "no scroll" and "no overlap" properties can run against hundreds of generated viewport sizes in milliseconds, the same pattern already used by `lib/globe.ts` and `lib/anomalyMeterState.ts`.

**Why `CornerArea` is its own component instead of four copies of a `<div>`.** The four corners share the same contract (a fixed grid cell, hidden overflow for its own content, renders nothing visibly when given no children — REQ-41.6/REQ-41.11). One component makes "the bottom-left corner is empty" a trivial render-with-no-children case rather than a fourth hand-written empty `<div>` that could drift from the other three.

**Why `KalvecLink` and `Wordmark` are separate components.** REQ-42.5 and REQ-42.6 both degrade to plain text, but for different reasons (missing image vs. missing URL) and the Erebos Archive logo (top-left) needs the same text-wordmark fallback without needing a link at all. `Wordmark` is the one shared "render a name as a text-based placeholder" component; `KalvecLink` wraps it with the link-or-plain-text decision from Requirement 2.

### Config: `dashboardLayoutConfig` (new block in `config/opening.config.ts`)

```typescript
/**
 * Dashboard layout configuration (REQ-41 to REQ-43).
 * Every size, gap and breakpoint the layout uses at runtime is read from
 * here; none is a literal in components/dashboard/* or lib/dashboardLayout.ts.
 */
export const dashboardLayoutConfig = {
  /** REQ-43.1, REQ-43.2: below this viewport width (px), the compact layout applies. */
  compactBreakpointPx: 768,
  /** Outer padding (px) between the viewport edge and every Corner_Area, both layouts. */
  edgeGapPx: 24,
  desktop: {
    /** Fixed width/height (px) reserved for each Corner_Area's content box. */
    cornerWidthPx: 280,
    cornerHeightPx: 160,
    /** Height (px) reserved for the Controls_Row directly under the Globe_Area. */
    controlsRowHeightPx: 56,
    /** Gap (px) between the bottom of the Globe_Area and the top of the Controls_Row. */
    globeToControlsGapPx: 16,
  },
  compact: {
    cornerWidthPx: 160,
    cornerHeightPx: 96,
    controlsRowHeightPx: 64,
    globeToControlsGapPx: 12,
  },
  /** REQ-43.12: minimum CSS-pixel touch target for each Controls_Row button. */
  minTouchTargetPx: 44,
} as const;

export type DashboardLayoutConfig = typeof dashboardLayoutConfig;
```

### `lib/dashboardLayout.ts` (pure, dependency-free)

```typescript
export type LayoutMode = "desktop" | "compact";

/** REQ-43.3: viewport width below the breakpoint is "compact"; at or above is "desktop". */
export function layoutModeForWidth(viewportWidthPx: number, breakpointPx: number): LayoutMode {
  return viewportWidthPx < breakpointPx ? "compact" : "desktop";
}

export interface Rect { x: number; y: number; width: number; height: number }

export interface DashboardGeometry {
  topLeft: Rect;
  topRight: Rect;
  bottomLeft: Rect;
  bottomRight: Rect;
  globe: Rect;
  controlsRow: Rect;
}

/**
 * REQ-41.3, REQ-41.8, REQ-41.9: pure layout of every named region from the
 * viewport size and config, for the given mode. The globe area fills the
 * space left over between the corner column/row insets and the controls
 * row; controlsRow sits immediately under it with globeToControlsGapPx
 * between them.
 */
export function computeDashboardGeometry(
  viewportWidthPx: number,
  viewportHeightPx: number,
  mode: LayoutMode,
  config: DashboardLayoutConfig,
): DashboardGeometry;

/**
 * REQ-41.2, REQ-43.9: true when every rect in the geometry fits within
 * [0, viewportWidthPx] x [0, viewportHeightPx] — the pure proxy for "no
 * scrolling", since a layout that never produces a rect extending past the
 * viewport never needs to scroll to reach it.
 */
export function fitsViewport(geometry: DashboardGeometry, viewportWidthPx: number, viewportHeightPx: number): boolean;

/** REQ-41.3: true when rect `a` and rect `b` share no pixel. */
export function rectsOverlap(a: Rect, b: Rect): boolean;

/** Every pairwise pair of the four Corner_Area rects, for the overlap property below. */
export function cornerPairs(geometry: DashboardGeometry): ReadonlyArray<[Rect, Rect]>;
```

`computeDashboardGeometry` is the only function that knows the grid-template arithmetic; `fitsViewport`, `rectsOverlap` and `cornerPairs` are small enough to be obviously correct by inspection, which is what lets the properties below test the arithmetic in `computeDashboardGeometry` rather than re-deriving it in the test.

### `lib/useViewportWidth.ts`

```typescript
/** REQ-43.11: tracks window.innerWidth via a resize listener (ResizeObserver on documentElement
 * as a fallback). Returns `null` during SSR/first paint before a real width is known; callers
 * treat `null` as "desktop" (the wider, less constrained layout) until the client measures. */
export function useViewportWidth(): number | null;
```

## Components and Interfaces

### `DashboardShell` (extended)

```typescript
export interface DashboardShellProps {
  state: PhaseState;
  /** Top-left: Erebos Archive logo + local time/day/year (lib/liveData.ts's ClockReadout, live-data spec). */
  logo?: ReactNode;
  clockReadout?: ReactNode;
  /** Top-right: Kalvec_Link, then the two live counters (live-data spec). */
  kalvecLink?: ReactNode;
  locationsReadout?: ReactNode;
  usersReadout?: ReactNode;
  /** Bottom-left: reserved, intentionally left undefined until the place-preview spec lands. */
  placePreview?: ReactNode;
  /** Bottom-right: Instruction_Prompt (globe spec) stacked over the Anomaly_Meter (anomaly-meter spec). */
  instructionPrompt?: ReactNode;
  meter?: ReactNode;
  /** Centre: the globe (globe spec). */
  globe?: ReactNode;
  /** Directly under the globe, outside the inert wrapper (accessibility-comfort spec's Controls). */
  controls?: ReactNode;
  /** Full-bleed overlay drawn above everything inside the inert wrapper (atmosphere-sequence spec). */
  screenOverlay?: ReactNode;
}
```

```tsx
export function DashboardShell({
  state, logo, clockReadout, kalvecLink, locationsReadout, usersReadout,
  placePreview, instructionPrompt, meter, globe, controls, screenOverlay,
}: DashboardShellProps) {
  const viewportWidth = useViewportWidth();
  const mode = layoutModeForWidth(viewportWidth ?? dashboardLayoutConfig.compactBreakpointPx, dashboardLayoutConfig.compactBreakpointPx);
  const reduced = useReducedMotionMode();
  const interactive = isInteractive(state.phase);

  return (
    <div
      className={`dashboard-grid dashboard-grid--${mode} ${phaseClassName(state.phase)}${reduced ? " calm" : ""}`}
      style={{ background: "var(--bg)", color: "var(--fg)" }}
      data-phase={state.phase}
      data-timer={state.timer.status}
      data-layout-mode={mode}
    >
      <div aria-disabled={!interactive} inert={!interactive ? true : undefined}>
        <CornerArea name="top-left">{logo}{clockReadout}</CornerArea>
        <CornerArea name="top-right">{kalvecLink}{locationsReadout}{usersReadout}</CornerArea>
        <CornerArea name="bottom-left" aria-hidden="true">{placePreview}</CornerArea>
        <CornerArea name="bottom-right">{instructionPrompt}{meter}</CornerArea>
        <section aria-label="Globe" data-testid="globe-area" className="dashboard-globe-area" style={{ touchAction: "none" }}>
          {globe}
        </section>
        {screenOverlay}
      </div>
      {/* Controls_Row: outside the inert wrapper above, per REQ-41.10. Never aria-disabled, never inert. */}
      <div className="dashboard-controls-row">{controls}</div>
    </div>
  );
}
```

The composition order above is fixed and is what the atmosphere-sequence and accessibility-comfort specs' `isInteractive`/`inert` gate wraps: everything except `controls` is inside the single `inert`-carrying `<div>`; `controls` is its sibling, rendered after it, so it is simultaneously visible, operable and in the tab order in every phase (REQ-41.10). `screenOverlay` (atmosphere-sequence's `ScreenOverlay`) is drawn last inside the wrapper, so it paints above the corners and globe; its own CSS sets `pointer-events: none` so it never itself blocks interaction with the content under it — the inert wrapper, not the overlay, is what gates interactivity (REQ-19.1 is owned by atmosphere-sequence; this spec only fixes draw order).

### `CornerArea`

```typescript
export interface CornerAreaProps {
  name: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  children?: ReactNode;
  /** REQ-41.6, REQ-41.11: the Place_Preview_Slot passes this so the empty corner carries no
   * semantics (no role, no live-region chatter) while it has no content. */
  "aria-hidden"?: "true";
}

/** Renders a positioned grid cell. With no children, renders an empty element: no visible
 * content, no interactive elements — REQ-41.6/REQ-41.11 are true by construction, not by an
 * explicit "is this the preview slot" branch. */
export function CornerArea(props: CornerAreaProps): JSX.Element;
```

### `KalvecLink` and `Wordmark`

```typescript
export interface KalvecSettings { url?: string; logoSrc?: string }
export interface ErebosLogoSettings { logoSrc?: string; name: string }

/** REQ-42.1-42.6: pure decision from settings to a render mode, kept outside JSX so it is
 * directly property-testable without rendering. */
export type KalvecLinkMode =
  | { kind: "link"; href: string; image: string | null }
  | { kind: "text"; image: string | null };

export function kalvecLinkMode(settings: KalvecSettings): KalvecLinkMode {
  const url = settings.url?.trim();
  const image = settings.logoSrc?.trim() || null;
  return url ? { kind: "link", href: url, image } : { kind: "text", image };
}

export function KalvecLink({ settings }: { settings: KalvecSettings }): JSX.Element {
  const mode = kalvecLinkMode(settings);
  const content = mode.image ? <img src={mode.image} alt="" /> : <Wordmark name="Kalvec" />;
  if (mode.kind === "text") return <span>{content}</span>;
  return (
    <a href={mode.href} target="_blank" rel="noopener noreferrer" aria-label="Kalvec (opens in a new tab)">
      {content}
    </a>
  );
}

/** REQ-42.5, shared by KalvecLink and the top-left Erebos Archive logo slot. */
export function Wordmark({ name }: { name: string }): JSX.Element {
  return <span className="wordmark">{name}</span>;
}
```

`kalvecLinkMode` is the one function Requirement 2's acceptance criteria are checked against: "URL present" always produces `{ kind: "link", href: url }` with the fixed `target`/`rel`/`aria-label` applied unconditionally by `KalvecLink` (REQ-42.2, REQ-42.3, REQ-42.4), and "URL absent or blank" always produces `{ kind: "text" }`, which `KalvecLink` renders as a `<span>` — no `<a>`, no `href`, not focusable (REQ-42.6). The image-vs-wordmark choice (REQ-42.5) is a second, independent axis read from the same settings object, so all four combinations (link+image, link+wordmark, text+image, text+wordmark) are covered by the same two small decisions rather than four special cases.

## Data Models

### `content/settings.json` (extended)

```json
{
  "landing": { "...": "unchanged" },
  "kalvec": { "url": "https://kalvec.example", "logoSrc": "/images/kalvec-logo.svg" },
  "erebosArchive": { "logoSrc": "/images/erebos-logo.svg", "name": "Erebos Archive" }
}
```

Both `logoSrc` fields are optional; absence (or an empty string) is the documented trigger for the `Wordmark` fallback (REQ-42.5), not an error.

## Error Handling

| Condition | Behaviour |
|---|---|
| `kalvec.url` missing or blank in Settings_File | `kalvecLinkMode` returns `{ kind: "text" }`; `KalvecLink` renders a non-interactive `<span>`, no anchor (REQ-42.6). |
| `kalvec.logoSrc` / `erebosArchive.logoSrc` missing or blank | `Wordmark` renders in place of the `<img>` (REQ-42.5). |
| `viewportWidth` not yet known (first paint, SSR) | `useViewportWidth()` returns `null`; `DashboardShell` treats this as `desktop` until the client measures, avoiding a compact-layout flash on wide screens and matching the no-JS/SSR fallback already used elsewhere in the project. |
| `dashboardLayoutConfig` boundary values are non-numeric or the breakpoint is negative | Not defended against at runtime: this is caught the same way other config typos are, by `DashboardLayoutConfig`'s `as const` type and the property tests below, which would fail during development. |
| `placePreview` slot receives content before the place-preview spec lands | Not expected in this spec's scope; `CornerArea` renders whatever it is given, so the reserved/empty behaviour (REQ-41.6) holds only while the slot is passed `undefined`, which is the current call site's contract. |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Layout mode is a pure function of viewport width and the breakpoint

For any viewport width (including zero, negative, fractional, and very large values) and any breakpoint value, `layoutModeForWidth(width, breakpoint)` returns `"compact"` if and only if `width < breakpoint`, and returns `"desktop"` otherwise; calling it twice with the same arguments always returns the same result.

**Validates: Requirements 3.3**

### Property 2: No scrolling at 1280×720 and larger, in both layout modes

For any viewport size with width ≥ 1280 and height ≥ 720, and for any viewport size in the supported compact range (width ≥ 320 and width < the configured breakpoint), `computeDashboardGeometry` for the mode selected by `layoutModeForWidth` produces a geometry for which `fitsViewport` is true.

**Validates: Requirements 1.2, 3.9**

### Property 3: Corner areas, the globe area and the controls row never overlap

For any viewport size at or above 320×480 and any layout mode, no two rectangles among the four `Corner_Area`s, the `Globe_Area` and the `Controls_Row` returned by `computeDashboardGeometry` share any pixel (`rectsOverlap` is false for every pair in `cornerPairs` plus the globe and controls rects).

**Validates: Requirements 1.3, 1.8, 1.9**

### Property 4: The globe area is centred in the space left over after the corners and controls row

For any viewport size and layout mode, the horizontal centre of the `Globe_Area` rect equals the horizontal centre of the viewport, and the vertical centre of the combined `Globe_Area` + `Controls_Row` + the gap between them equals the vertical centre of the space between the top corner row and the bottom corner row.

**Validates: Requirements 1.8**

### Property 5: A present Kalvec URL always produces a correctly-attributed link

For any non-empty string used as `settings.url` (including URLs with surrounding whitespace, query strings, and fragments), `kalvecLinkMode` returns `{ kind: "link", href: <the trimmed URL> }`, and the `KalvecLink` component renders an anchor with that `href`, `target="_blank"`, `rel="noopener noreferrer"`, and the accessible name "Kalvec (opens in a new tab)".

**Validates: Requirements 2.1, 2.2, 2.3, 2.4**

### Property 6: An absent Kalvec URL always renders plain, non-interactive text

For any settings object where `url` is `undefined`, `null`, or a string that is empty or all whitespace, `kalvecLinkMode` returns `{ kind: "text" }`, and the rendered output contains no anchor element, no `href` attribute, and is not reachable by Tab.

**Validates: Requirements 2.6**

### Property 7: A missing logo image always falls back to the text wordmark

For any settings object where `logoSrc` (Kalvec's or Erebos Archive's) is `undefined`, `null`, or an empty/whitespace string, the corresponding slot renders the `Wordmark` text placeholder instead of an `<img>` element, independent of whether the Kalvec URL is present or absent.

**Validates: Requirements 2.5**

## Testing Strategy

**Unit tests** cover the fixed, finite facts that do not vary with input: the grid container has `height: 100dvh` and `overflow: hidden`; each of the four `Corner_Area`s renders in its named position; the top-left slot holds `logo` + `clockReadout`; the top-right slot holds `kalvecLink` + `locationsReadout` + `usersReadout`; the bottom-right slot stacks `instructionPrompt` over `meter`; the bottom-left `Place_Preview_Slot` renders with no visible content and no interactive elements when given no children; `Controls_Row` is a sibling of, not a descendant of, the `inert`-carrying wrapper; the `Globe_Area` has `touch-action: none`; the three `Controls_Row` buttons each measure at least 44×44 CSS px under the compact layout; `dashboardLayoutConfig.compactBreakpointPx` equals 768; the accessible name "Kalvec (opens in a new tab)" is exposed when a URL is present.

**Property tests** (minimum 100 iterations each, tagged `Feature: dashboard-layout, Property {n}: {title}`) cover the properties above, generating random viewport widths/heights (including boundary, negative, fractional and very large values), random breakpoint values, random URL-like and blank/whitespace strings for `kalvec.url`, and random present/absent combinations of `logoSrc` fields.

