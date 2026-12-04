# Design Document

## Overview

The dashboard layout is one client component, `DashboardShell` (`components/dashboard/DashboardShell.tsx`), plus the `.dash` / `.d-grid` rules in `app/dashboard.css`. `DashboardShell` renders a flat block of JSX inside a fixed, full-viewport `.dash` div. A CSS grid (`.d-grid`) places six named areas (logo, readouts, globe, clock, controls, side). The tablet and mobile layouts are produced by redefining that grid inside two `@media` blocks. No JavaScript decides which layout applies.

This document describes the code as it ships today. An earlier draft of this design described a different architecture that was never built: a `CornerArea.tsx` component, a `Wordmark.tsx` component and a `logoImageSrc` pure function, a `lib/dashboardLayout.ts` module (`layoutModeForWidth`, `computeDashboardGeometry`, `fitsViewport`, `rectsOverlap`), a `useViewportWidth` hook, a `dashboardLayoutConfig` block in `config/opening.config.ts` with a single `compactBreakpointPx: 768`, a `DashboardShellProps` with `placePreview` and `screenOverlay` slots, and a three-button Controls_Row (Sound, Calm, Skip). None of that exists in the repository. This was confirmed by searching the code for `dashboardLayout`, `compactBreakpoint`, `layoutMode` and `useViewportWidth` (no matches outside `.kiro/`) and by reading the files named below.

The visual source of truth is the Figma file `ZrjI3rmt9icDvWkBMrl7qI` (desktop 1200 x 600, tablet 641 x 800, mobile 360 x 800 frames). Where this document and Figma disagree, Figma and the shipped CSS are correct.

Design goals, matching what the shipped code does:

1. **Layout is CSS, not JavaScript.** Desktop, tablet and mobile arrangements are three `grid-template-areas` definitions on `.d-grid`. A viewport resize changes the layout through the browser's media query engine, with no React state, no resize listener and no re-render.
2. **`DashboardShell` owns its own state.** It takes only `{ state: PhaseState }`. Places, calm mode, reduced motion, sound, presence and the atmosphere timer all come from hooks called inside the component.
3. **One lockout flag.** `glitch = atm.phase === "glitch"` is the single boolean that disables the globe, the Controls, the ZoomControls and the place overlay during the glitch phase. Nothing keeps a second copy of that fact.
4. **Colours come from CSS custom properties per phase.** `.dash.phase-*` classes redefine the `--d-*` properties, so a phase change is one class change on the `.dash` root (REQ-4.3).
5. **No timing values in components.** Timers are read from `useAtmosphere` and `config/opening.config.ts`. The only literal in `DashboardShell` is the 150 ms zoom-bounds poll interval, called out under Known gaps.

This spec covers REQ-41 to REQ-43 and the glitch-phase lockout in the revised Requirement 1, criterion 10.

## Architecture

The real file layout. There is no `components/dashboard/layout/` directory and no `lib/dashboardLayout.ts`.

```
components/dashboard/
 ├─ DashboardShell.tsx   (the whole layout: grid areas, lockout state, glitch overlay, lock-capture div,
 │                         audio crossfade, overlay mounting. Props: { state: PhaseState })
 ├─ Hud.tsx              (Logo, LiveReadouts, ClockPanel, MeterPanel, Controls, ZoomControls)
 ├─ PlaceOverlay.tsx     (full-backdrop modal opened by clicking a globe point)
 ├─ GlobeRoot.tsx / Globe.tsx   (see the globe spec)
 ├─ ScrambleText.tsx     (text scramble used by every readout while glitching)
 └─ hooks.ts             (useAtmosphere, usePlaces, useClock, useRolled)

app/dashboard.css         (.dash, .d-grid, .d-area-*, .d-btn, .glitch-lock-capture, .glitch-overlay,
                           @media (max-width: 959px), @media (max-width: 767px) overlay rules,
                           @media (max-width: 519px))
content/settings.json     (dashboard.logoAlt, labels, instructions, instructions.locked)
```

```mermaid
flowchart TD
  Page[app/page.tsx] -->|state: PhaseState| Shell[DashboardShell]
  Shell --> Hooks[usePlaces / useAtmosphere / useCalmMode / usePresence / useSoundOn]
  Shell --> Grid[.d-grid - six named areas]
  Grid --> Logo[Logo]
  Grid --> Readouts[LiveReadouts]
  Grid --> Globe[GlobeRoot + ZoomControls]
  Grid --> Ctl[Controls]
  Grid --> Clock[ClockPanel]
  Grid --> Side[instruction + MeterPanel]
  Shell -->|glitch only| Cap[.glitch-lock-capture]
  Shell -->|glitch only| Ovl[.glitch-overlay]
  Shell -->|selected !== null| PO[PlaceOverlay]
```

**Why there is no `CornerArea` component.** Each area is a single element with a class (`<header className="d-area-logo d-jit">`, `<div className="d-area-readouts d-jit">`, and so on). The grid areas are assigned in CSS by `grid-area: logo` and friends. A wrapper component would add no behaviour, because positioning already lives entirely in the stylesheet.

**Why there is no `Wordmark` component or `logoImageSrc` function.** The logo is real artwork. `Hud.tsx`'s `Logo` renders `<img src="/images/dashboard/logo-gate.png" alt={d.logoAlt} width={68} height={41}>` beside a text name taken from `settings.siteName.toUpperCase()`. The image path is hardcoded in `Logo`, not read from `content/settings.json`. The Settings_File's `dashboard` object has `logoAlt` (the alt text) and no `erebosArchive.logoSrc` or `name` sub-object. A placeholder-wordmark fallback was never needed and was never written.

**Why the breakpoints are in CSS and not in config.** `config/opening.config.ts` has no `dashboardLayoutConfig`. The breakpoints are the literal values `959px` (tablet) and `519px` (mobile) in `app/dashboard.css`, chosen to match the Figma 641 x 800 and 360 x 800 frames. A JavaScript breakpoint value would need a matching `matchMedia` or resize subscription to be useful, and CSS can already do the job with no state.

### Responsive approach: three grid definitions

Desktop (default, 960px and above). Areas: `logo`, `readouts`, `globe`, `clock`, `controls`, `side`.

```css
.d-grid {
  position: absolute; inset: 0; padding: 32px 36px;
  display: grid; gap: 8px 16px;
  grid-template-columns: 1fr auto 1fr;
  grid-template-rows: auto minmax(0, 1fr) auto;
  grid-template-areas:
    "logo logo readouts"
    "globe globe globe"
    "clock controls side";
}
```

On desktop `.d-area-globe` uses the numeric `grid-area: 1 / 1 / -1 / -1` so the globe is centred over the whole frame and shifted up 14 px with `transform: translateY(-14px)` (Figma 1200 x 600). The `side` area holds the instruction text and the meter together as a flex column (`.d-area-side`).

Tablet (`@media (max-width: 959px)`, Figma 641 x 800). `.d-area-side` becomes `display: contents`, so the instruction (`.d-area-instruction`, `grid-area: instr`) and the meter (`.d-area-meter`, `grid-area: meter`) become direct grid items:

```css
grid-template-columns: 1fr 1fr;
grid-template-rows: auto minmax(0, 1fr) auto auto auto;
grid-template-areas:
  "logo readouts"
  "globe globe"
  "controls controls"
  "instr instr"
  "clock meter";
```

Mobile (`@media (max-width: 519px)`, Figma 360 x 800). One column, seven rows:

```css
grid-template-columns: 1fr;
grid-template-rows: auto auto minmax(0, 1fr) auto auto auto auto;
grid-template-areas: "logo" "readouts" "globe" "controls" "instr" "meter" "clock";
```

The mobile block is not a standalone layout. It applies on top of the tablet block, because both queries match below 519px. Source order puts the mobile rules last so they win.

On tablet and mobile `.d-area-globe` sets `container-type: size`, and `.globe-box` sizes itself with `min(100cqw, 100cqh, 72vw)` (tablet) or `min(100cqw, 100cqh, 89vw)` (mobile), so the globe is a square that fits whatever the grid gives it. On desktop `.globe-box` uses `min(73.3dvh, 62vw, 760px)`. `.globe-surface` sets `touch-action: none`, so a one-finger drag rotates the globe and a two-finger pinch zooms it instead of scrolling or zooming the page (REQ-3.10).

The touch target rule (REQ-3.12) is met by `.d-btn { height: 43px; min-width: 96px }` at tablet and `.d-btn { flex: 1 1 0; height: 44px }` at mobile, where each button also grows to fill half the row. The desktop `.d-btn` is 30 px high and is not required to meet the touch size.

**Why `DashboardShell` is flat.** The shell has a fixed set of children, always rendered in the same order, and every one takes a small number of props. No area is optional, so there is nothing to slot in. An earlier draft's `placePreview` and `screenOverlay` slot props existed to let a parent inject content; in the real code the parent (`app/page.tsx`) passes only `state`.

### Glitch-phase lockout

During the glitch phase every control disables, with no exemption, at the product owner's request (see the revised Requirement 1, criterion 10). `DashboardShell` implements this in four connected pieces.

1. `const glitch = atm.phase === "glitch"` is computed once.
2. `locked={glitch}` is passed to both `Controls` and `ZoomControls`. `interactive={!glitch}` is passed to the globe.
3. A `lockedAttempt` boolean state records that the visitor tried something while locked. `instruction` is `lockedMessage` (`settings.dashboard.instructions.locked`, "You are no longer in control.") when `glitch && lockedAttempt`, otherwise `flushing`, `lights` or `drag` text in that priority. A `useEffect` on `[glitch]` resets `lockedAttempt` to `false` when the glitch phase ends.
4. While `glitch` is `true`, `DashboardShell` renders `<div className="glitch-lock-capture" aria-hidden="true" onPointerDown={onLockedAttempt} onKeyDown={onLockedAttempt} />`. It is removed from the DOM when `glitch` is `false`.

**Why a capture div exists.** A `disabled` button fires no `click` event at all, so a disabled Sound button cannot report that someone pressed it. The `.glitch-lock-capture` div (`position: absolute; inset: 0; z-index: 50; cursor: not-allowed`) sits above every `.d-area-*` area (`z-index: 2`), the globe area (`z-index: 1`), and `.glitch-overlay` (`z-index: 40`). Its `onPointerDown` therefore receives every mouse or touch attempt, including on the disabled buttons, and swaps the instruction text. The PlaceOverlay is not a concern here because a separate `useEffect` closes it when the glitch starts (`setSelected(null)` in a zero-delay timeout).

**Disabled styling.** `.d-btn:disabled { cursor: default; opacity: 0.4; }`. This is the only visual change that tells a visitor a button is locked. `Controls` disables Sound and Calm mode with `disabled={locked}`. `ZoomControls` disables Zoom out with `disabled={atMin || locked}` and Zoom in with `disabled={atMax || locked}`, so a zoom button is disabled both at its zoom bound and during the glitch.

**Glitch overlay.** While `glitch` is `true`, `DashboardShell` also renders `<div className="glitch-overlay" aria-hidden="true"><i /><i /><i /></div>` (scanlines and three displaced bars, `pointer-events: none`). Elements carrying `.d-jit` get a 1 px jitter animation under `.dash.is-glitch`. Both are removed or disabled under `prefers-reduced-motion: reduce`. Neither is a slot prop. Both are plain conditional JSX inside `DashboardShell`.

**Audio crossfade.** A `wasGlitch` ref tracks the previous value of `glitch`. When `glitch` turns on, `DashboardShell` calls `getSharedAudioEngine().crossfade("warmHum", "anomalyAudio", audioConfig.crossfadeMs)`. When it turns off, it crosses back. The ref prevents a double call across re-renders.

## Components and Interfaces

### `DashboardShell` (`components/dashboard/DashboardShell.tsx`)

```typescript
export interface DashboardShellProps {
  state: PhaseState; // lib/phaseMachine.ts; state.timer.status is exposed as data-timer
}
export function DashboardShell({ state }: DashboardShellProps): JSX.Element;
export default DashboardShell;
```

Everything else is owned inside the component:

| Value | Source |
|---|---|
| `places` | `usePlaces()` (fetches `/places.json`, parsed by `parsePlaces`) |
| `calm`, `reduced`, `osReduced` | `useCalmMode()`, `useReducedMotionMode()`, `usePrefersReducedMotion()` |
| `soundOn` | `useSoundOn()`; an effect calls `getSharedAudioEngine().setMuted(!soundOn)` |
| `presence` | `usePresence(true)` |
| `atm` | `useAtmosphere(state, reduced)`; gives `phase`, `visual`, `elapsedMs` |
| `selected` | `useState<number \| null>`; in development only, `?open=N` pre-opens place N |
| `advanced` | `useState(false)`; set by the globe's `onRotatedEnough` and switches the instruction to the "lights" text |
| `zoomBounds` | `useState({ atMin, atMax })`, refreshed by a 150 ms `setInterval` that reads `globeRef.current?.getZoom()` |
| `lockedAttempt` | `useState(false)`, see above |

The root element is `<div className={\`dash phase-${atm.visual}${glitch ? " is-glitch" : ""}\`} data-phase={atm.phase} data-timer={state.timer.status} data-calm={calm ? "true" : "false"}>`. Its single child `.d-grid` holds, in order: `<header className="d-area-logo d-jit">` (`Logo`), `.d-area-readouts` (`LiveReadouts`), `<main className="d-area-globe" aria-label="Globe">` (`.globe-box` holding `GlobeRoot` and `ZoomControls`), `.d-area-controls` (`Controls`), `.d-area-clock` (`ClockPanel`), and `.d-area-side` (the `<p className="d-area-instruction d-instruction d-jit">` wrapping `ScrambleText`, then `.d-area-meter` with `MeterPanel`). After the grid, in order: the lock-capture div (glitch only), the glitch overlay (glitch only), and `PlaceOverlay` (when `selected !== null && places[selected]`).

### `Hud.tsx` exports

```typescript
export function Logo(): JSX.Element;
// <img src="/images/dashboard/logo-gate.png" alt={settings.dashboard.logoAlt} width={68} height={41}>
// plus <div className="d-logo-name">{settings.siteName.toUpperCase()}</div>

export function LiveReadouts(props: {
  locations: number; users: number | null; scramble: boolean; reduced: boolean;
}): JSX.Element; // two .d-well boxes; users === null renders settings.dashboard.unavailable

export function ClockPanel(props: { scramble: boolean }): JSX.Element; // role="timer", useClock()

export function MeterPanel(props: { elapsedMs: number; scramble: boolean }): JSX.Element;
// meterAt(elapsedMs) from lib/meter.ts; one polite sr-only status per state change

export function Controls(props: {
  soundOn: boolean; calm: boolean;
  locked: boolean; // true during the glitch phase
  onSound: () => void; onCalm: () => void;
}): JSX.Element; // exactly two buttons: Sound and Calm mode, both disabled={locked}

export function ZoomControls(props: {
  atMin: boolean; atMax: boolean;
  locked: boolean; // true during the glitch phase
  onZoomIn: () => void; onZoomOut: () => void;
}): JSX.Element; // two buttons, "-" (Zoom out) and "+" (Zoom in)
```

`Controls` has two buttons. There is no Skip intro button. Both carry `aria-pressed` and `data-on`, and Sound shows a small dot when on. `ZoomControls` is rendered inside `.globe-box`, positioned by `.d-zoom { position: absolute; right: 12px; bottom: 12px; z-index: 2 }`, so it sits over the globe's lower-right corner, not in the Controls_Row.

### `PlaceOverlay` as the place preview

```typescript
export default function PlaceOverlay(props: {
  place: Place; index: number; onClose: () => void;
}): JSX.Element;
```

The dev spec's original bottom-left Place_Preview_Slot (a corner reserved for a place preview) was superseded by `PlaceOverlay`. It is a full-screen modal: `.ov-backdrop` covers the dashboard and wraps `.ov-panel` (`role="dialog"`, `aria-modal="true"`, `aria-labelledby="ov-title"`). Node names from the Figma "overlay/panel" frame map onto the class names (`.ov-header`, `.ov-title-block`, `.ov-body`, `.ov-gallery`, `.ov-record`, `.ov-facts`, `.ov-footer`).

- It opens when `DashboardShell.onSelect` finds the clicked place's index in `places` and calls `setSelected(i)`.
- It closes on Escape, the close button, or a click on the backdrop (a click inside the panel stops propagation).
- Focus moves to the close button on open, Tab wraps between the first and last focusable items in the panel, and focus returns to the previously focused element on unmount.
- It reads `place.name`, `city`, `region`, `country`, `lat`, `lng`, `chips`, `images`, `legend`, `type`, `era`, `phenomena`, `namedFigure`, `openToVisitors`, `visiting` and `sources`. `fileNumber(index)` and `formatCoordinates()` come from `lib/liveData.ts`, and chip colours from `lib/chipColors.ts`.
- `DashboardShell` closes it automatically when the glitch phase starts.
- Narrow screens: `@media (max-width: 767px)` collapses `.ov-body` to a single column (`grid-template-columns: minmax(0, 1fr)`), shrinks `.ov-title` to 26 px, and wraps the footer. This was a real bug (fixed 310 px and 138 px columns overflowed a phone screen) and is the reason that media block exists. It is separate from the 959px and 519px grid breakpoints.

### Settings shape (`content/settings.json`, `dashboard` object)

The real object includes `logoAlt` ("Red torii gate"), `locationsLabel`, `usersLabel`, `unavailable`, `soundOn`, `soundOff`, `calmMode`, an `instructions` object (`drag`, `lights`, `flushing`, `locked`), a `meter` object, and an `overlay` object. There is no `erebosArchive` object with `name` and `logoSrc`.

## Data Models

There is no layout data model, because the layout is not computed. The only structured inputs are:

```typescript
// DashboardShell props (above)
interface DashboardShellProps { state: PhaseState }

// Local state shapes
type ZoomBounds = { atMin: boolean; atMax: boolean };
// selected: number | null   (index into places)
// lockedAttempt: boolean
// advanced: boolean
```

The six grid area names are the only layout vocabulary: `logo`, `readouts`, `globe`, `clock`, `controls`, `side` on desktop, with `instr` and `meter` replacing `side` on tablet and mobile.

## Known gaps / what the earlier design got wrong

These are listed so a reader of the old design or the old tasks does not look for code that is not there.

- **No `CornerArea` component.** Areas are plain elements with `d-area-*` classes.
- **No `Wordmark` component, no `logoImageSrc`.** The logo is always the real artwork at a hardcoded path in `Logo`. The text-wordmark fallback (REQ-1.12) was never written and is never exercised.
- **No `dashboardLayoutConfig` and no `compactBreakpointPx`.** `config/opening.config.ts` has no layout block. The breakpoints are the CSS literals `959px` and `519px`.
- **No `useViewportWidth` hook and no `layoutModeForWidth` / `computeDashboardGeometry` / `fitsViewport` / `rectsOverlap`.** The browser applies the media queries. No JavaScript reads the viewport width for layout.
- **No `placePreview` or `screenOverlay` slot props.** `DashboardShellProps` is just `{ state }`. The glitch overlay and the lock-capture div are conditional JSX inside `DashboardShell`.
- **No Place_Preview_Slot.** Superseded by `PlaceOverlay` (see above).
- **No Skip intro control.** `Controls` has two buttons.
- **Desktop 1280 x 720 fit (REQ-1.2) is by construction, not enforced.** `.dash` is `position: fixed; inset: 0; overflow: hidden`, so nothing can scroll. A viewport smaller than the content would clip instead of scroll. No automated check measures that no area is clipped.
- **The lock-capture div is not keyboard-focusable.** The comment above `.glitch-lock-capture` in `app/dashboard.css` says it is focusable, but the JSX has no `tabIndex`, so its `onKeyDown` handler can never fire from a keyboard. A keypress while the globe surface (`tabIndex={0}`) has focus is ignored by the globe and does not show the Locked_Attempt_Message. Pointer and touch attempts are caught. This also contradicts the wording of Requirement 1, criterion 10 for keyboard attempts.
- **Zoom bounds are polled.** `DashboardShell` reads `globeRef.current?.getZoom()` every 150 ms with `setInterval`, a literal in the component and not a config value. The Zoom buttons can therefore lag a real bound change by up to 150 ms.
- **Mobile grid has no explicit tablet reset.** The 519px rules assume the 959px rules also apply. Removing the tablet block would leave `.d-area-side` as a flex column inside a single-column grid with no `instr`/`meter` areas.

## Error Handling

| Failure | Handling |
|---|---|
| `/places.json` fails to load | `usePlaces()` returns `[]`. `LiveReadouts` shows `0` locations, the globe has no points, and `selected` can never point at a place. |
| Presence service unavailable | `usePresence(true)` returns `null`. `LiveReadouts` renders `settings.dashboard.unavailable` for the users counter. |
| `selected` index no longer exists in `places` | The render guard `selected !== null && places[selected]` skips `PlaceOverlay` with no error. |
| Glitch phase starts while the overlay is open | A `useEffect` on `[glitch]` calls `setSelected(null)` in a zero-delay timeout, closing the overlay. |
| Visitor clicks a disabled control during the glitch | The disabled button emits nothing. The `.glitch-lock-capture` div receives the pointer event, `lockedAttempt` becomes `true`, and the instruction text switches to the Locked_Attempt_Message until the glitch phase ends. |
| Keyboard press during the glitch | Not caught (see Known gaps). Disabled buttons are not focusable, the globe ignores the key, and no message appears. |
| Viewport narrower than the Figma frames | The grid still applies at the nearest breakpoint. Columns use `1fr` and `minmax(0, ...)`, and globe size uses `min(...)` against container and viewport units, so content shrinks instead of overflowing. |
| `prefers-reduced-motion: reduce` | `.glitch-overlay i` and `.dash.is-glitch .d-jit` animations are turned off, and `.d-meter-fill` transitions are removed. The lockout itself still applies. |
| Sound audio blocked or muted | `setMuted(!soundOn)` is called on every `soundOn` change. Browser-blocked audio fails silently inside `AudioEngine`. |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system, essentially a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

There is very little here to property-test. The layout is declarative CSS and the component is mostly JSX. The real logic is a handful of boolean derivations. Three properties are worth stating. A property-based generator adds little for the first two, because the input space is two or three discrete values, so they are best written as example-based tests that enumerate every case. None of these tests exist yet (see Testing Strategy).

### Property 1: Every grid layout names every area exactly once

For each of the three `grid-template-areas` definitions on `.d-grid` (desktop, tablet at 959px, mobile at 519px), the set of area names that appear in the template string equals the expected set for that layout, each name appears as at least one whole cell, and the strings parse as a rectangular grid (every row has the same number of cells, and each named area forms a rectangle). Expected sets: desktop `{logo, readouts, globe, clock, controls, side}`, tablet `{logo, readouts, globe, controls, instr, clock, meter}`, mobile the same seven names in a single column.

**Validates: Requirements 1.3, 1.8, 1.9, 3.3**

### Property 2: Controls disable exactly when the lockout applies

For any `locked` value in `{true, false}`, `Controls` renders its Sound and Calm mode buttons with `disabled` equal to `locked`. For any `atMin`, `atMax` and `locked` booleans, `ZoomControls` renders Zoom out with `disabled === (atMin || locked)` and Zoom in with `disabled === (atMax || locked)`.

**Validates: Requirements 1.10**

### Property 3: The lock-capture div and glitch overlay exist exactly during the glitch phase

For any `PhaseState` whose `useAtmosphere` result has `phase === "glitch"`, `DashboardShell` output contains one `.glitch-lock-capture` element and one `.glitch-overlay` element. For any other phase (`warm`, `dark`, `recovery`, `beige`), it contains neither. When a pointer-down fires on the capture element, the instruction text equals `settings.dashboard.instructions.locked`. After the phase leaves `glitch`, the instruction text is no longer `locked`, regardless of whether an attempt happened.

**Validates: Requirements 1.10**

Items without a meaningful property: the Figma-match requirements (REQ-1.4, 1.5, 1.7, 3.4 to 3.7), the 44 px touch target (3.12), `touch-action: none` (3.10) and the no-scroll requirements (1.2, 3.9) are visual or computed-style facts. They need a browser to check and are covered by a manual pass (below), not by properties.

## Testing Strategy

**Existing coverage.** There are no tests for the dashboard layout. `lib/__tests__/dashboard.property.test.ts` covers neighbouring pure logic (atmosphere phases, the meter, `parsePlaces`, `globeMath`, `liveData`, `scrambleText`) and is labelled "dashboard", but nothing in it touches `DashboardShell`, `Hud.tsx` controls, `PlaceOverlay`, or `app/dashboard.css`. There is no `dashboardLayout` test, because there is no `dashboardLayout` module.

**Why property-based testing is mostly the wrong tool here.** The layout is CSS and JSX. A property test needs a pure function with a wide input space, and the dashboard layout has none. Properties 1 to 3 are tiny and are best written as ordinary example tests with explicit cases. The library to use if a property test is ever added is `fast-check` with `vitest` (already in the repo); each property test would run at least 100 iterations and carry a `Feature: dashboard-layout, Property N: ...` tag.

**Recommended tests, none yet written:**

- **Grid template check (Property 1).** A vitest test reads `app/dashboard.css`, extracts the three `grid-template-areas` values, and asserts the area sets and rectangularity. No browser needed.
- **Controls lock check (Property 2).** A React Testing Library render of `Controls` and `ZoomControls` with every combination of `locked`, `atMin`, `atMax`, asserting the `disabled` attributes. This needs `@testing-library/react` and a jsdom environment, which the repo does not currently configure. Adding them is a separate decision.
- **Lock-capture check (Property 3).** A render of `DashboardShell` with a mocked `useAtmosphere` returning each phase, asserting the presence of `.glitch-lock-capture` and the instruction text after a `pointerDown`. This needs hook mocks for `usePlaces`, `usePresence` and `getSharedAudioEngine`.
- **Manual responsive pass.** Open the dashboard at 1280 x 720, 641 x 800 and 360 x 800 and compare against the Figma frames. Check that nothing scrolls, nothing is clipped, and every control reaches the minimum touch size at the compact sizes. Repeat for the place overlay at 360 and 767 px wide.
- **Manual glitch pass.** During the glitch phase, click each of Sound, Calm mode, Zoom in, Zoom out and the globe, and confirm the instruction swaps to "You are no longer in control." and resets after the phase. Then repeat with the keyboard to confirm the gap noted above.

An earlier version of this design listed unit and property tests for `layoutModeForWidth`, `computeDashboardGeometry`, `fitsViewport` and `rectsOverlap`. Those functions do not exist, so those tests do not exist and are not planned.
