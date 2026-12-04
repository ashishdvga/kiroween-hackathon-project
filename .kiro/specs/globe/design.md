# Design Document

## Overview

The Globe is a client-only `react-three-fiber` scene mounted by `DashboardShell` (`components/dashboard/DashboardShell.tsx`) inside `.globe-box`/`.globe-surface`. It renders a low-poly textured sphere, one glowing point per entry in the compiled `places.json`, a DOM hover-label overlay, and reports rotation progress back to `DashboardShell` for the instruction-prompt advance. It receives the current phase as four plain booleans/flags (`interactive`, `glitch`, `dark`, `osReduced`) computed by `DashboardShell` from `useAtmosphere()`; it holds no phase timer of its own.

This document describes the code as it actually ships today, then (Part B) adds the design for the not-yet-built zoom feature (Requirement 109).

Design goals, in priority order, matching what the shipped code actually does:

1. **Pure geometry math lives outside the component.** `lib/globeMath.ts` holds every lat/lng/spin/tilt calculation (`latLngToVector`, `vectorToLatLng`, `spinForLongitude`, `longitudeForSpin`, `isFrontFacing`, `clampTilt`, `spinDegrees`) as dependency-free functions, independent of Three.js and React, so they are property-testable in isolation (see `lib/__tests__/dashboard.property.test.ts`).
2. **One interactivity flag.** `Globe` takes `interactive: boolean` as a prop (computed by `DashboardShell` as `!glitch`). Every pointer, hover and keyboard handler checks `flags.current.interactive` first and no-ops when it is `false`. There is no second, independently-maintained "is glitch" check anywhere else in the component.
3. **Config values, not literals, for the numbers that matter most.** `globeConfig` in `config/opening.config.ts` holds `autoRotateSpeed`, `idleResumeMs`, `dragSensitivity`, `inertiaMs`, `baseTilt`, `minTilt`, `maxTilt`, `promptAdvanceDeg`, `clickSlopPx`, `cameraZ`, `startLongitudeDeg`, `glitchJitter` and `texture`. (Two literals remain hardcoded today — the keyboard step and the sphere segment counts — called out as known gaps below rather than misrepresented as config-driven.)
4. **Fail open on missing data.** Zero places renders a bare sphere with no points and no error. A failed/missing land-outline fetch degrades to an all-sea textured sphere rather than throwing or blocking the globe.
5. **Respect reduced motion the same way the rest of the app does.** `osReduced` (the OS `prefers-reduced-motion` signal, read by `DashboardShell` via `usePrefersReducedMotion()`) suppresses idle spin, inertia and glitch jitter inside the same `useFrame` callback that drives them, by branching on `f.osReduced` rather than through a separate code path.

This spec covers REQ-8 to REQ-14 and the related assumption requirements 101-109. Requirement 109 (zoom) is designed in Part B below as new work, not yet implemented.

## Architecture

This is the real file layout. There is no `components/globe/` directory — everything lives under `components/dashboard/`.

```
components/dashboard/
 ├─ Globe.tsx          (the whole scene: Scene component, Control ref object, drag/keyboard/wheel
 │                       input, per-dot hit-area meshes, hover label DOM overlay, glitch jitter)
 ├─ GlobeRoot.tsx       (dynamic import, ssr:false — the only SSR boundary; no WebGL probe, no fallback UI)
 ├─ globeTexture.ts     (LIGHT_MAP/DARK_MAP palettes, drawMap, landFromTopology — draws the paper-map
 │                       canvas texture from topojson land data)
 ├─ DashboardShell.tsx  (wires places/interactive/glitch/dark/osReduced/onSelect/onRotatedEnough into GlobeRoot)
 └─ Hud.tsx             (Controls, ClockPanel, Logo, LiveReadouts, MeterPanel — Part B adds ZoomControls here)

lib/globeMath.ts         (pure: latLngToVector, vectorToLatLng, spinForLongitude, longitudeForSpin,
                           isFrontFacing, clampTilt, spinDegrees — Part B adds clampZoom)
lib/places.ts             (Place type + parsePlace/parsePlaces, used by components/dashboard/hooks.ts's usePlaces())
config/opening.config.ts  (globeConfig block — Part B extends it with zoom fields)
public/data/land-110m.json  (Natural Earth 110m land outline, topojson, fetched client-side by useLand())
```

**Why the math lives in `lib/globeMath.ts` instead of inline in the component.** Every number the globe computes from state and input — tilt clamping, degrees-of-rotation magnitude, lat/lng ↔ xyz conversion, the spin angle that faces a given start longitude — is a pure function of its arguments. Keeping them in one dependency-free module means they are property-tested the same way `lib/anomalyMeter.ts` and other pure `lib/` modules already are, and `Globe.tsx` stays the thin per-frame/per-event wiring that calls them. This module's actual exports are smaller and differently named than an earlier draft of this design assumed (that draft invented a `lib/globe.ts` with `GlobeOrientation`/`AngularVelocity`/`applyDragDelta`/`decayVelocity`/etc.; none of that exists in the repo — the real module is `lib/globeMath.ts` with the seven functions above).

**Why `GlobeRoot` is a separate file from `Globe`.** `next/dynamic(() => import("./Globe"), { ssr: false })` is the SSR boundary required because the Three.js tree only runs in the browser. In the shipped code `GlobeRoot` does nothing else — no WebGL capability probe, no draft `AccessiblePlaceList` fallback component. `DashboardShell` imports only `GlobeRoot` and passes it the same `GlobeProps` it would pass `Globe` directly.

**Why the drag handler attaches `pointermove`/`pointerup` listeners on `window` instead of calling `setPointerCapture` on the drag surface.** This is a real design decision, not an oversight: `setPointerCapture` on the `.globe-surface` div would route every subsequent pointer event — including the native `click` the browser fires on pointer-up — to that div instead of to the `<canvas>` underneath it, so the three.js dot mesh's `onClick` handler (used for place selection) would never fire. Attaching the move/up listeners to `window` for the duration of a drag gets the same "keep tracking the pointer outside the element" behavior without stealing the click. (This was a real bug introduced and then fixed earlier in this project; it is worth keeping as an explicit rationale so a future refactor does not reintroduce `setPointerCapture` here.)

**Why a missing/broken land outline degrades instead of failing.** `useLand()` fetches `/data/land-110m.json` and calls `landFromTopology()` on the response; both the fetch and the parse are wrapped so any failure (network error, bad JSON, `topojson-client` throwing on a malformed topology) resolves `land` to `[]` rather than rejecting. `drawMap([], pal)` with an empty land list still draws the sea fill and the lat/lng grid lines, so the sphere renders as an all-sea paper map instead of a blank or broken texture. This is a different (and simpler) fallback than an earlier draft of this design described (a `useTexture`-based GPU texture-load error handler falling back to a flat material colour): the real texture is a 2D canvas drawn in JS, so there is no separate GPU-texture-load failure path — the fallback happens one level up, in the land-data fetch.

### Config: `globeConfig` (real block in `config/opening.config.ts`)

```typescript
/** Globe (REQ-8 to REQ-14). Angles in radians unless named Deg. */
export const globeConfig = {
  /** Slow auto rotation, radians per second (about 150 s per turn). */
  autoRotateSpeed: 0.042,
  /** REQ-9: auto rotation resumes this long after the visitor lets go. */
  idleResumeMs: 5_000,
  /** Radians of rotation per pixel dragged. */
  dragSensitivity: 0.0062,
  /** Inertia time constant in ms (REQ-8: keeps spinning, then stops). */
  inertiaMs: 650,
  baseTilt: 0.38,
  minTilt: -0.55,
  maxTilt: 1.1,
  /** REQ-12: the instruction advances after this much visitor rotation. */
  promptAdvanceDeg: 45,
  /** Pointer travel (px) under which a press counts as a click, not a drag. */
  clickSlopPx: 6,
  /** Camera distance that makes the sphere fill 96% of the stage. */
  cameraZ: 4.02,
  /** Longitude (degrees) facing the viewer at the start. */
  startLongitudeDeg: 12,
  /** REQ-13: jitter amplitude in radians during the glitch phase. */
  glitchJitter: 0.035,
  texture: { width: 2048, height: 1024 },
  // --- Part B additions for Requirement 109 (zoom), now implemented ---
  minCameraZ: 1.3,
  zoomWheelStep: 0.18,
  zoomPinchSensitivity: 0.01,
  zoomButtonStep: 0.35,
  /** Radius (sphere is 1) the vertical FOV must fit at every zoom level (fixed, now implemented). */
  sphereFitRadius: 1.05,
  /** Base vertical FOV (degrees) at Min_Zoom (fixed, now implemented). */
  baseFovDeg: 30,
  /** Hard cap on vertical FOV (degrees) at Max_Zoom (fixed, now implemented). */
  maxFovDeg: 100,
} as const;

export type GlobeConfig = typeof globeConfig;
```

This is flat, not nested - there is no 
otation/inertia/idleSpin/pixelRatio sub-object shape. An earlier draft of this design invented such a nested shape (globeConfig.rotation.dragSensitivityDegPerPixel, globeConfig.inertia.decayPerFrame, globeConfig.pixelRatio.desktopCap, etc.); none of that exists, and this rewrite keeps the real flat field names throughout. The zoom*/minCameraZ fields and the sphereFitRadius/aseFovDeg/maxFovDeg fields are all implemented today, not proposed.

**Known gaps — requirements with no real implementation today.** These are called out explicitly rather than silently dropped, so the gap is visible to whoever next works on this spec:

- REQ-11.4 (tap reveals a label for a configured duration, then auto-hides): not implemented. The real code only shows the hover label on `onPointerOver`/`onPointerOut`; there is no separate tap-timeout timer or `tapDurationMs`-style config value.
- REQ-101.3 (sphere segment count read from config): not implemented. `Globe.tsx` hardcodes `<sphereGeometry args={[1, 72, 48]} />`.
- REQ-101.6 (WebGL-unavailable plain-text fallback): not implemented. `GlobeRoot.tsx` has no capability probe and no fallback component.
- REQ-102.3 / REQ-102.4 (pixel-ratio cap keyed to a 768px breakpoint): not implemented as described. The real `<Canvas>` uses a static `dpr={[1, 2]}` range with no breakpoint logic and no `globeConfig.pixelRatio` block.
- REQ-102.5 (pause rendering while the tab is hidden): not implemented. There is no `visibilitychange` listener in `Globe.tsx`.
- REQ-104.2 / REQ-104.3 (arrow-key step read from config): the step exists and works, but is a literal `(10 * Math.PI) / 180` inside the `key()` handler, not a `globeConfig` field.
- REQ-104.1 (`AccessiblePlaceList` as a separate component): the equivalent markup exists, but inline — a `<ul className="sr-only">` at the bottom of `Globe.tsx`'s JSX, not a separate `AccessiblePlaceList.tsx` component.
- The `scripts/build-places.mjs` / `content/places/*.json` migration narrative in an earlier draft of this design (an `id`/`lon`/`placeholder` → `slug`/`lng`/`status` rewrite) does not apply: the real `scripts/build-places.mjs` already filters on `status === "published"` and the real `content/places/*.json` files already use the kit shape (`slug`, `lng`, `status`, full editorial fields). No migration work remains for this spec.

## Components and Interfaces

### `lib/globeMath.ts` (pure, dependency-free — real exports)

```typescript
export interface Vec3 { x: number; y: number; z: number }

/** Position on a sphere of radius r for a latitude and longitude in degrees. */
export function latLngToVector(latDeg: number, lngDeg: number, r?: number): Vec3;

/** Inverse of latLngToVector for a point on the sphere. */
export function vectorToLatLng(v: Vec3): { lat: number; lng: number };

/** Spin (rotation about the polar axis) that brings a longitude in front of the viewer. */
export function spinForLongitude(lngDeg: number): number;

/** Longitude that faces the viewer for a given spin. Inverse of spinForLongitude. */
export function longitudeForSpin(spin: number): number;

/** True when a surface normal faces a viewer looking along -z (front side). */
export function isFrontFacing(normalZ: number, threshold?: number): boolean;

/** Clamp a vertical tilt into [min, max]. */
export function clampTilt(tilt: number, min: number, max: number): number;

/** Degrees of rotation for a spin change in radians (always non-negative). */
export function spinDegrees(deltaRad: number): number;

// --- Part B addition for Requirement 109 (zoom) ---
/** Clamp a camera-distance zoom change into [min, max], mirroring clampTilt's shape exactly. */
export function clampZoom(current: number, deltaCameraZ: number, min: number, max: number): number;

/** Vertical FOV (degrees) that fits a sphere of fitRadius at distance cameraZ, capped at maxFovDeg (fixed, now implemented). */
export function fovForZoom(cameraZ: number, fitRadius: number, maxFovDeg: number): number;
```

### `lib/places.ts` (real `Place` shape)

```typescript
export interface Place {
  slug: string;
  name: string;
  country: string;
  region: string;
  city: string;
  lat: number;
  lng: number;
  legend: string;
  images: PlaceImage[];
  chips: string[];
  type: string;
  era: string;
  phenomena: string[];
  openToVisitors: string;
  visiting: string;
  sources: PlaceSource[];
  namedFigure?: string;
}

export function parsePlace(v: unknown): Place | null;
export function parsePlaces(raw: unknown): Place[]; // drops malformed entries and duplicate slugs
```

The Globe reads only `slug`, `name`, `country`, `lat`, `lng` from this shape; the remaining editorial fields (`legend`, `images`, `chips`, `sources`, etc.) pass through unused for the place-preview overlay (`PlaceOverlay.tsx`) to read from the same `places.json`. This is close to what an earlier design draft described as a separate, smaller `lib/globePlaces.ts` projection type — in reality there is one shared `Place` type in `lib/places.ts`, used by both the globe and the overlay, and no separate loader module; loading happens via `usePlaces()` in `components/dashboard/hooks.ts`, which `fetch`es `/places.json` and calls `parsePlaces()`.

### `components/dashboard/GlobeRoot.tsx` (real, much simpler than an earlier draft)

```typescript
const Globe = dynamic(() => import("./Globe"), { ssr: false });

export default function GlobeRoot(props: GlobeProps) {
  return <Globe {...props} />;
}
```

No WebGL probe, no fallback component selection — `GlobeRoot` is purely the SSR boundary and forwards `GlobeProps` unchanged.

### `components/dashboard/Globe.tsx` (real)

```typescript
export interface GlobeProps {
  places: Place[];
  /** Pointer, touch and keyboard input is accepted (false during the glitch phase). */
  interactive: boolean;
  /** Positional jitter during the glitch phase (never brightness flicker). */
  glitch: boolean;
  /** Dark palette. */
  dark: boolean;
  /** The operating system asks for reduced motion: no auto rotation, no inertia, no jitter. */
  osReduced: boolean;
  onSelect: (place: Place) => void;
  /** Called once when the visitor has rotated the globe by promptAdvanceDeg. */
  onRotatedEnough: () => void;
}
```

This is the real prop shape: `interactive`/`glitch`/`dark`/`osReduced` as four independent booleans computed upstream by `DashboardShell`, plus `onSelect` (required, not an optional "seam" prop) and `onRotatedEnough`. An earlier design draft invented a different, narrower shape (`phase: Phase`, `reducedMotion: boolean`, an optional `onSelectPlace`, and `onRotationTotalChange(totalDeg, crossedThreshold)`); none of that exists. The real `Globe` does not read a `Phase` enum at all — `DashboardShell` has already reduced phase down to the booleans the globe needs, and `onRotatedEnough` is a one-shot callback (fired exactly once, guarded by the `Control.advanced` flag) rather than a running total.

Internally, `Globe` owns a single mutable ref, `Control`:

```typescript
interface Control {
  spin: number;        // rotation about the polar axis, radians
  tilt: number;         // polar tilt, radians, clamped via clampTilt
  vSpin: number;         // angular velocity, spin, radians/sec
  vTilt: number;         // angular velocity, tilt, radians/sec
  dragging: boolean;
  lastX: number;
  lastY: number;
  lastT: number;         // performance.now() at the last move/key event
  lastInteract: number;  // performance.now() at the last input of any kind
  accumDeg: number;      // cumulative rotation since mount, toward promptAdvanceDeg
  advanced: boolean;     // true once onRotatedEnough has fired (fires at most once)
  // --- Part B addition for Requirement 109 (zoom) ---
  zoom: number;          // current camera distance (cameraZ), clamped to [minCameraZ, cameraZ]
}
```

`useFrame` runs the per-frame update: while not dragging, it applies inertia (`vSpin`/`vTilt` decayed by `Math.exp((-dt * 1000) / globeConfig.inertiaMs)` each frame, snapped to exactly `0` once their magnitude drops below `1e-4`), applies idle auto-rotation once `now - lastInteract > globeConfig.idleResumeMs` (skipped entirely when `osReduced`), accumulates `accumDeg` via `spinDegrees()`, and fires `onRotatedEnough()` the first time `accumDeg >= globeConfig.promptAdvanceDeg`. A second effect (gated on `glitch && !osReduced`) randomizes a `jitterRef` group's position/rotation on a roughly-70ms cadence, reset to zero whenever that condition is false.

`Scene` renders one `<group>` per place at `latLngToVector(place.lat, place.lng, 1)`, scaled out slightly (`* 1.004`) to sit above the sphere surface, oriented via a quaternion so a flat circle mesh faces outward. Each place is three overlapping meshes: a soft, partly-transparent glow circle, a small solid dot circle, and a larger fully-transparent hit-area circle carrying the actual `onPointerOver`/`onPointerOut`/`onClick` handlers (the hit-area is intentionally bigger than the visible dot for an easier-to-hit target). The hover label is a DOM `<div ref={labelRef}>` sibling of the `<Canvas>`, not text rendered inside WebGL; its screen position is recomputed every frame by projecting the hovered object's world position through the active `camera`, and its opacity is driven by `isFrontFacing`'s threshold check (replicated inline as `tmp.z / (tmp.length() || 1) > 0.08`) combined with `flags.current.interactive`.

**Dot scale follows zoom (Part B, now implemented).** Each place's `<group>` is additionally keyed into a `pointGroups` ref map via a callback ref, and every frame `useFrame` sets `group.scale.setScalar(c.zoom / globeConfig.cameraZ)` on all of them (including the hit-area mesh, since it is a child of the same group). Without this, the three fixed-radius `circleGeometry` meshes would grow on screen as the camera got closer, defeating the purpose of zooming in on a dense cluster. Scaling down by the same ratio the camera distance shrinks by keeps each dot a roughly constant screen size while the *gap* between two dots in a cluster still grows with zoom, since that gap is governed by the sphere's surface curvature, not by dot size.

**Pinch direction (Part B, fixed).** The pinch handler originally added the raw inter-pointer-distance delta to `zoom` with no sign flip, which zoomed *out* on a spreading pinch - backwards from the wheel convention just above (scrolling toward the globe zooms in, i.e. decreases `zoom`) and from standard pinch-to-zoom on touch devices. The delta passed to `zoomBy` is now negated: a spreading pinch (distance increasing) decreases `zoom` (zooms in); a closing pinch increases it (zooms out).

**Field of view widens with zoom (Part B, fixed).** The camera started at a fixed 30 degree vertical FOV at every `zoom` value. At Min_Zoom (`cameraZ`) that is correct - the sphere fills 96% of the stage by design - but as `zoom` approached `minCameraZ` the camera moved close enough to the sphere's surface that a fixed 30 degree frustum no longer contained the sphere's silhouette, clipping its edges inside `.globe-box` (not a CSS `overflow` bug: the `<canvas>` itself never exceeded its box). `lib/globeMath.ts`'s `fovForZoom(cameraZ, fitRadius, maxFovDeg)` computes the vertical FOV that fits a sphere of `fitRadius` (`globeConfig.sphereFitRadius`, slightly over 1 to clear the dot halos) at the current camera distance, with a small padding factor and a hard cap (`globeConfig.maxFovDeg`, 100) so the closest zoom widens the view rather than turning into a fisheye lens. `Scene`'s `useFrame` sets `camera.fov` from this function alongside the existing `camera.position.z` update and calls `camera.updateProjectionMatrix()`, the same pattern `camera.position.z` already uses. The initial `<Canvas camera={{ ... }}>` fov prop is computed the same way at `cameraZ` so there is no one-frame pop between the static initial value and the first `useFrame` correction.

Dragging is handled by `down()` on the `.globe-surface` div's `onPointerDown`, which attaches `pointermove`/`pointerup`/`pointercancel` listeners to `window` for the duration of the drag (see the `setPointerCapture` rationale above) and detaches them on release or unmount. Keyboard rotation (`key()`, bound to the same div's `onKeyDown`) handles `ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown` with a fixed 10-degree step, clamped the same way drag tilt is. A click on a place's hit-area mesh only fires `onSelect` when the r3f-tracked pointer-travel-since-down (`e.delta`) is at or under `globeConfig.clickSlopPx` — this is also how a tap is distinguished from a drag on touch, since both go through the same pointer-event path.

### `components/dashboard/globeTexture.ts` (real)

```typescript
export interface MapPalette { sea: string; land: string; coast: string; grid: string }
export const LIGHT_MAP: MapPalette; // beige/warm paper-map palette
export const DARK_MAP: MapPalette;  // near-black/dim-red palette

export type LandShapes = Geometry[];
export function landFromTopology(topology: unknown): LandShapes; // never throws; returns [] on any failure
export function drawMap(land: LandShapes, pal: MapPalette): HTMLCanvasElement;
```

`drawMap` draws, in order: a sea-colour fill, each land polygon filled/stroked with the `land`/`coast` colours (even-odd fill rule, so holes in a polygon render correctly), then a 30°-longitude/30°-latitude grid in the `grid` colour. `Globe.tsx`'s `useLand()` hook fetches `/data/land-110m.json` once, calls `landFromTopology()`, and feeds the result into two `THREE.CanvasTexture`s built from `drawMap(shapes, LIGHT_MAP)` and `drawMap(shapes, DARK_MAP)`; the active one is chosen by the `dark` prop, so switching palettes is a material-map swap, not a re-draw.

### `components/dashboard/DashboardShell.tsx` (real wiring)

```tsx
<GlobeRoot
  places={places}
  interactive={!glitch}
  glitch={glitch}
  dark={dark}
  osReduced={osReduced}
  onSelect={onSelect}
  onRotatedEnough={onRotatedEnough}
/>
```

`places` comes from `usePlaces()` (fetches `/places.json`, parses with `parsePlaces()`). `glitch = atm.phase === "glitch"`; `dark = atm.visual === "dark" || atm.visual === "glitch"`; `osReduced` is `usePrefersReducedMotion()`. `onSelect` looks up the clicked place's index in `places` and opens `PlaceOverlay`; `onRotatedEnough` sets a local `advanced` flag that switches the instruction-prompt text. There is no `onSelectPlace` optional seam prop and no `Phase` enum threaded through — `DashboardShell` fully owns phase-to-flag translation before the globe ever sees it.

## Data Models

### `Place` (`lib/places.ts`) — see Components and Interfaces above for the full shape.

### `MapPalette` / `LandShapes` (`globeTexture.ts`) — see above.

### `Control` (internal ref in `Globe.tsx`) — see above; Part B adds the `zoom` field.

There is no separate `content/places/*.json` migration to design here: the source files and `scripts/build-places.mjs` already use the real, final shape (`slug`, `lat`, `lng`, `status: "draft" | "published"`, full editorial fields), confirmed by reading both. An earlier design draft described this as still-pending migration work; that work is already done in the repo and is out of scope for this rewrite.

## Error Handling

| Failure | Handling |
|---|---|
| `/places.json` fails to fetch or returns invalid JSON | `usePlaces()`'s `.catch` sets `places` to `[]`; `Globe` renders the sphere with zero points, no error (REQ-10.7). |
| An individual place entry is malformed (missing field, out-of-range lat/lng, duplicate slug) | `parsePlaces()` drops that entry and keeps the rest; `Globe`'s point count simply reflects the shorter, deduplicated list. |
| `/data/land-110m.json` fails to fetch, or `landFromTopology()` cannot parse the response | `useLand()` resolves `land` to `[]`; `drawMap([], pal)` still renders the sea fill and grid, so the sphere shows an all-sea paper map rather than erroring or showing nothing. |
| Place selected while `interactive` is `false` (glitch phase) | The hit-area mesh's `onClick` returns immediately without calling `onSelect` — no state change, no error. |
| Phase becomes `glitch` mid-drag or mid-inertia | A `useEffect` keyed on `[interactive, glitch, osReduced, onRotatedEnough]` sets `ctl.current.dragging = false`, zeroes `vSpin`/`vTilt`, and clears `hoverObj.current` whenever `interactive` becomes `false` — a state reset, not an error. |
| Reduced motion toggles mid-interaction | `osReduced` is read fresh out of the `flags` ref inside `useFrame` every frame, so a toggle takes effect on the very next frame with no special transition code. |
| **(Part B)** A second pointer lifts mid-pinch | The active-pointer set drops to one entry; the gesture falls back to single-finger drag using that remaining pointer's subsequent moves, rather than erroring or freezing the zoom level. |
| **(Part B)** Wheel/pinch/button zoom request arrives while `interactive` is `false` | The new zoom handlers check `flags.current.interactive` first, exactly like the existing drag/keyboard handlers, and no-op when `false`. |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Drag rotation is proportional to pointer movement

For any pointer-move delta `(dx, dy)` and any value of `globeConfig.dragSensitivity`, the resulting change in `spin` equals `dx * dragSensitivity` and the resulting change in `tilt` (before clamping) equals `dy * dragSensitivity`, in the same sign as the input delta.

**Validates: Requirements 8.1, 8.2**

### Property 2: Tilt stays within the configured range

For any starting tilt within `[minTilt, maxTilt]` and any delta applied through `clampTilt(tilt + delta, min, max)`, the result is always within `[min, max]` inclusive, regardless of how large the delta is or whether it would push the value outside the range in either direction.

**Validates: Requirements 8.5**

### Property 3: Inertia decays monotonically toward zero and snaps to exactly zero

For any non-zero starting velocity and any sequence of successive frames with `dragging = false` and `osReduced = false`, each frame's velocity magnitude (after multiplying by `Math.exp((-dt * 1000) / inertiaMs)`) is less than or equal to the previous frame's magnitude, the sign never flips, and once the magnitude drops below `1e-4` the velocity becomes exactly `0` and stays there on every subsequent frame.

**Validates: Requirements 8.3, 8.4**

### Property 4: Reduced motion suppresses inertia and idle spin but never blocks drag or keyboard input

For any velocity state, when `osReduced = true` the per-frame update sets `vSpin` and `vTilt` to exactly `0` rather than decaying them, and the idle auto-rotate subtraction is skipped entirely regardless of how long it has been since the last input. Drag (Property 1) and keyboard rotation (Property 6) apply their deltas identically whether `osReduced` is `true` or `false`, since neither handler reads `osReduced`.

**Validates: Requirements 8.6, 8.7, 9.4, 105.1, 105.3**

### Property 5: Idle spin starts only after the configured delay and resets on input

For any elapsed time `now - lastInteract`, the idle auto-rotate step runs if and only if that elapsed time is strictly greater than `globeConfig.idleResumeMs`, `osReduced` is `false`, and the current `vSpin` is exactly `0`. Any input event that updates `lastInteract` to the current time makes this condition `false` again immediately afterward, regardless of how long idle spin had already been running.

**Validates: Requirements 9.1, 9.2, 9.3**

### Property 6: Keyboard arrow steps rotate by a fixed amount in the correct direction, with tilt still clamped

For any starting `spin`/`tilt` and any arrow key, `ArrowLeft`/`ArrowRight` change `spin` by exactly ∓/± one 10-degree step (in radians) and `ArrowUp`/`ArrowDown` change `tilt` by exactly ± one 10-degree step before being passed through `clampTilt`, so the resulting tilt never leaves `[minTilt, maxTilt]` even when the step would otherwise push it out.

**Validates: Requirements 104.2, 8.5**

### Property 7: Latitude/longitude and sphere-vector conversion round-trips

For any latitude in `(-90, 90)` and any longitude in `(-180, 180)` and any positive radius, `vectorToLatLng(latLngToVector(lat, lng, r))` returns a latitude and longitude equal to the originals within floating-point tolerance.

**Validates: Requirements 10.1, 10.2**

### Property 8: Spin-for-longitude and longitude-for-spin round-trip

For any longitude in `[-180, 180]`, `longitudeForSpin(spinForLongitude(lng))` equals `lng` within floating-point tolerance.

**Validates: Requirements 10.2**

### Property 9: `spinDegrees` is always non-negative

For any signed rotation delta in radians, positive or negative, `spinDegrees` returns a value greater than or equal to `0`, equal in magnitude to the delta converted to degrees.

**Validates: Requirements 12.4**

### Property 10: Exactly one rendered point per place, independent of land/texture state

For any list of places — including the empty list, and regardless of whether the land-outline fetch succeeded or failed — the number of place groups `Scene` builds equals the number of places in that list, with no exception thrown; each group's position has the same distance from the origin (`* 1.004`) for every place.

**Validates: Requirements 10.1, 10.7, 101.5**

### Property 11: Hover/click-eligibility follows the front-facing threshold, gated by interactivity

For any surface normal z-component and the fixed threshold `0.08`, `isFrontFacing(normalZ, 0.08)` is `true` if and only if `normalZ > 0.08`. The hover label's computed opacity is `1` only when the hovered point is front-facing **and** `interactive` is `true`; it is `0` whenever either condition fails, including immediately when `interactive` transitions to `false` regardless of the previous hover state.

**Validates: Requirements 11.2, 11.5, 13.7**

### Property 12: Rotation accumulates and the rotated-enough callback fires exactly once

For any starting `accumDeg` below `globeConfig.promptAdvanceDeg` and any sequence of non-negative `spinDegrees()` increments added to it, `onRotatedEnough()` fires on exactly the first update that brings the cumulative total to or past the threshold, and never fires again on any later update, because `advanced` is set `true` the first time and checked before every subsequent call.

**Validates: Requirements 12.2**

### Property 13: Non-interactive state blocks all pointer/keyboard mutation and forces motion to neutral

For any `Control` state, when `interactive` is `false`, calling the drag-start, drag-move, keyboard, or point hover/click handlers leaves `spin`, `tilt`, `vSpin`, `vTilt`, `accumDeg` and the hovered-object reference unchanged. The moment `interactive` transitions from `true` to `false`, the same render's effect sets `dragging` to `false`, `vSpin`/`vTilt` to `0`, and clears the hovered-object reference, regardless of what they were immediately before.

**Validates: Requirements 13.1, 13.5**

### Property 14: Click-vs-drag is a hard threshold on pointer travel

For any pointer-travel-since-down distance strictly less than or equal to `globeConfig.clickSlopPx`, a release on a place's hit-area mesh fires `onSelect`. For any distance strictly greater than `globeConfig.clickSlopPx`, it does not.

**Validates: Requirements 14.2**

### Property 15: Accessible place list has exactly one entry per place

For any list of places, the visually-hidden `<ul>` renders exactly one `<li>` per place, and that item's button text contains the place's name and country.

**Validates: Requirements 104.1**

### Property 16: Zoom is clamped to the configured range (Part B)

For any current zoom value within `[minCameraZ, cameraZ]` and any delta (positive or negative, arbitrarily large), `clampZoom(current, delta, min, max)` returns a value within `[min, max]` inclusive — mirroring `clampTilt`'s existing clamp behavior exactly.

**Validates: Requirements 109.1, 109.2, 109.4**

### Property 17: Wheel, pinch and button zoom all route through the same clamp function (Part B)

For any wheel-delta-derived step (`deltaY` sign times `zoomWheelStep`), any pinch-distance-derived step (pinch delta times `zoomPinchSensitivity`), and any button-press step (± `zoomButtonStep`), the resulting zoom value is identical to calling `clampZoom` directly with that same numeric delta — there is no separate, divergent clamping logic for any one of the three input sources.

**Validates: Requirements 109.1, 109.2, 109.3**

### Property 18: Zoom holds its value under a zero delta and never decays on its own (Part B)

For any zoom value and any number of per-frame updates where no wheel, pinch or button input occurred, the zoom value is unchanged from one frame to the next — unlike `vSpin`/`vTilt`, there is no inertia or idle-decay term applied to `zoom`.

**Validates: Requirements 109.7**

### Property 19: Zoom-at-bound disables the corresponding button (Part B)

For any zoom value exactly equal to `cameraZ` (Min_Zoom), the Zoom_Out control's `disabled` prop is `true`; for any zoom value exactly equal to `minCameraZ` (Max_Zoom), the Zoom_In control's `disabled` prop is `true`. For any zoom value strictly between the two bounds, both controls' `disabled` prop is `false`.

**Validates: Requirements 109.12**

### Property 20: Non-interactive state blocks all zoom input identically to existing input (Part B)

For any `Control` state, when `interactive` is `false`, calling the wheel handler, the pinch-move handler, or either zoom button's click handler leaves `zoom` unchanged — the same guard-clause pattern already proven in Property 13, extended to the three new zoom entry points.

**Validates: Requirements 109.9, 13.1**

### Property 21: `clampZoom` is a pure, state-free function regardless of reduced-motion (Part B)

For any two calls to `clampZoom` with identical arguments, the return value is identical — the function reads no ref, no timer and no `osReduced` flag, so "reduced motion applies zoom as a direct jump, not an eased animation" holds by construction: there is no separate eased code path to disable, because none is ever added for zoom.

**Validates: Requirements 109.13**

## Testing Strategy

**Unit tests** (`lib/__tests__/dashboard.property.test.ts` and similar, example-based):
- `parsePlaces` drops a representative set of malformed entries (missing `slug`, out-of-range `lat`, wrong-typed `lng`, duplicate `slug`) and keeps the valid ones (already present; REQ-10.7, REQ-30).
- `formatClock`/`formatCoordinates`/`fileNumber`-style example checks are out of scope for this spec; listed here only to show the existing file's pattern that the new tests below should follow.
- Initial render: the instruction prompt shows the "drag to rotate" string before any rotation (REQ-12.1).
- A click on a place's hit-area mesh with `e.delta` over `clickSlopPx` does not call `onSelect` (REQ-14.2, example case alongside Property 14).
- `landFromTopology` returns `[]` (not a throw) for a malformed topology object (REQ-101.5 fallback path).
- **(Part B)** The Zoom_In/Zoom_Out buttons are real `<button>` elements reachable by Tab, each calling the shared zoom-step function on click, Enter and Space (REQ-109.3, REQ-109.11).
- **(Part B)** A second pointer lifting mid-pinch leaves the gesture tracking exactly one remaining pointer, and a subsequent move from that pointer behaves like an ordinary single-finger drag (REQ-109's pinch-to-drag fallback, see Error Handling).

**Property tests** (extend `lib/__tests__/dashboard.property.test.ts`, `fast-check`, minimum 100 iterations each, tagged `Feature: globe, Property N: <text>`):
- One test per property above (Properties 1-21), reusing the existing file's generators for latitude/longitude pairs, spins and tilts where it already has them (`latLngToVector`/`vectorToLatLng`/`spinForLongitude`/`longitudeForSpin` are already covered there today) and adding new generators for: pointer-move deltas, velocity sequences, elapsed-idle durations, arrow-key sequences, place-list lengths (including zero), pointer-travel distances spanning `clickSlopPx`, and — for Part B — zoom deltas and current-zoom values spanning `[minCameraZ, cameraZ]` plus values outside that range to confirm clamping.
- Properties 13 and 20 share the same "interactive=false blocks mutation" generator/harness, parameterized by which handler is under test, rather than duplicating the harness.
- Property 16 and Property 2 (`clampTilt`) share the same test structure, since `clampZoom` is designed to mirror `clampTilt`'s signature and behavior exactly.
