# Design Document

## Overview

The Globe is a client-only `react-three-fiber` scene mounted into the `globe` slot of `DashboardShell` (`components/dashboard/DashboardShell.tsx`). It renders a low-poly textured sphere, one glowing `Place_Point` per entry in the compiled `places.json`, a DOM `Hover_Label` overlay, and a one-at-a-time `Instruction_Prompt`. It takes its `Phase` from the existing `usePhaseState()` hook (`.kiro/specs/atmosphere-sequence/design.md`) and runs no timer of its own. Every tunable number lives in a new `globeConfig` block in `config/opening.config.ts`; the two prompt strings live in `content/settings.json` next to the other visitor-facing copy.

Design goals, in priority order:

1. **Pure logic separated from the R3F tree.** Rotation math, inertia decay, idle-spin timing, lat/lng projection, tap/drag classification and the instruction-prompt threshold are plain functions in `lib/globe.ts`, independent of Three.js and React, so they are directly property-testable.
2. **One interactivity gate.** The existing `isInteractive(phase)` predicate (`lib/phaseMachine.ts`) is the single switch that disables drag, hover, tap, keyboard input and zeroes any in-flight motion. No second "is glitch" check is written anywhere else.
3. **No literals in components.** Every duration, angle, speed, threshold, amplitude and pixel-ratio cap is read from `globeConfig`; components import the config object, never a bare number.
4. **Fail open, not closed.** A missing texture, zero places, or no WebGL degrade to simpler but working output (flat colour sphere, no points, plain text list) rather than throwing.
5. **Respect Reduced_Motion the same way the rest of the app does.** `useReducedMotionMode()` (`lib/reducedMotion.ts`) is read once per frame/update and gates idle spin, inertia and jitter, matching the pattern already used by the preloader and atmosphere specs.

This spec covers REQ-8 to REQ-14 and the related assumption requirements (101-108). It reads `Phase` from `usePhaseState()` and writes nothing back to the phase machine. It does not render the place preview; it only exposes the `onSelectPlace` seam.

## Architecture

```
components/globe/
 ├─ GlobeRoot.tsx            (dynamic import, ssr:false; WebGL / zero-place fallback; mounts Canvas)
 ├─ Globe.tsx                (R3F scene: sphere mesh, texture, points, jitter, pixel-ratio cap, frame pause)
 ├─ PlacePoints.tsx          (renders one <PlacePoint> per entry in Places_Data)
 ├─ PlacePoint.tsx           (single point mesh; raycast target for hover/tap/click; calls onSelectPlace)
 ├─ HoverLabel.tsx           (DOM overlay, positioned from a projected screen coordinate passed in by Globe.tsx)
 ├─ InstructionPrompt.tsx    (reads prompt list + index; renders current string without animation)
 └─ AccessiblePlaceList.tsx  (visually-hidden <ul> of every place, for screen readers)

lib/globe.ts                 (new: all pure functions - rotation, inertia, idle timer, tilt clamp,
                               lat/lng <-> xyz, tap/drag classification, prompt-advance, jitter, pixel-ratio cap)
lib/globePlaces.ts            (new: typed Place shape + loader for /places.json, used by GlobeRoot)

lib/phaseMachine.ts           (existing: Phase, isInteractive - read only, not extended)
lib/reducedMotion.ts          (existing: useReducedMotionMode - read only)
config/opening.config.ts      (extended: globeConfig block)
content/settings.json         (extended: globe.prompts array)

scripts/build-places.mjs      (rewritten: content/places/*.json -> public/places.json,
                               filtered to status "published", new field shape)
content/places/*.json         (migrated: id/lon/placeholder -> slug/lng/status, kit field shape)
```

**Why a new `lib/globe.ts` instead of putting math in the components.** Every requirement that mentions a number (drag proportionality, inertia decay, idle delay, tilt clamp, the 45° threshold, jitter amplitude, pixel-ratio breakpoint, tap/drag distance) is a pure function of (previous state, input, config) → next state. Keeping these in one dependency-free module means they can be property-tested with `fast-check` exactly like `lib/anomalyMeter.ts` and `lib/loadProgress.ts` already are (see `lib/__tests__/anomalyMeter.property.test.ts`), and the R3F components become thin wiring that calls these functions once per frame/event.

**Why `GlobeRoot` is a separate file from `Globe`.** REQ-101.1 requires SSR to be disabled for the Three.js tree. `GlobeRoot` is the `next/dynamic(..., { ssr: false })` boundary and the single place that decides, before any WebGL call, whether to render `Globe`, the flat-colour fallback, or the plain-text list (REQ-101.6). `DashboardShell` imports only `GlobeRoot`.

**Why places flow through a loader instead of a static import.** `places.json` is a build artifact (REQ-45), not source; `lib/globePlaces.ts` fetches it once (client-side, already covered by the preloader's asset manifest, REQ-101.4) and validates/normalizes each entry defensively, so a malformed compiled file degrades (drops the bad entry) rather than crashing the globe.

### Config: `globeConfig` (new block in `config/opening.config.ts`)

```typescript
/**
 * Globe configuration (REQ-8 to REQ-14, REQ-101 to REQ-108).
 * Every number the Globe uses at runtime is read from here; none is a
 * literal in components/globe/* or lib/globe.ts.
 */
export const globeConfig = {
  sphere: {
    radius: 1,
    /** Low-poly segment counts for the sphere geometry (REQ-101.3). */
    widthSegments: 48,
    heightSegments: 32,
  },
  rotation: {
    /** Degrees of rotation per pixel of pointer/finger movement (REQ-8.1, REQ-8.2). */
    dragSensitivityDegPerPixel: 0.25,
    /** Vertical tilt (polar angle, degrees from equator) clamp while dragging (REQ-8.5). */
    tiltLimitDeg: 75,
    /** Degrees per arrow-key press (REQ-104.2). */
    keyboardStepDeg: 5,
  },
  inertia: {
    /** Multiplier applied to angular velocity once per frame; 0-1, exclusive of 1 (REQ-8.3, REQ-8.4). */
    decayPerFrame: 0.94,
    /** Below this angular speed (deg/frame), velocity snaps to exactly 0 (REQ-8.3). */
    stopThresholdDegPerFrame: 0.01,
  },
  idleSpin: {
    /** Milliseconds of no input before Idle_Spin starts (REQ-9.1, REQ-9.2). */
    delayMs: 5000,
    /** Idle_Spin speed in degrees per second (REQ-9.2). */
    speedDegPerSec: 2,
  },
  instructionPrompt: {
    /** Rotation_Total magnitude (degrees) that advances the prompt (REQ-12.2). */
    advanceThresholdDeg: 45,
  },
  hoverLabel: {
    /** Tap-to-reveal label duration in ms before auto-hide (REQ-11.4). */
    tapDurationMs: 2500,
  },
  glitchJitter: {
    /** Max positional jitter offset, in world units (REQ-13.2). */
    amplitude: 0.01,
    /** Jitter update rate in milliseconds (REQ-13.2). */
    intervalMs: 80,
  },
  touch: {
    /** Total finger movement in pixels below which a touch is a tap, not a drag (REQ-107.3). */
    tapMaxDistancePx: 10,
  },
  pixelRatio: {
    /** Viewport width (px) at and above which the desktop cap applies (REQ-102.3, REQ-102.4). */
    breakpointPx: 768,
    desktopCap: 2,
    mobileCap: 1.5,
  },
} as const;

export type GlobeConfig = typeof globeConfig;
```

### Prompts: `content/settings.json` (extended)

```json
{
  "landing": { "...": "unchanged" },
  "globe": {
    "prompts": [
      "Drag to rotate the globe.",
      "Each light is a haunted place."
    ]
  }
}
```

`InstructionPrompt` reads `settings.globe.prompts[index]`; the 45° numeric threshold stays in `globeConfig.instructionPrompt.advanceThresholdDeg` per REQ-12.3's note that the dev spec files prompts under settings while the threshold is a tuning number.

## Components and Interfaces

### `lib/globe.ts` (pure, dependency-free)

```typescript
export interface Vec2 { x: number; y: number }
export interface Vec3 { x: number; y: number; z: number }

/** Degrees. yaw is rotation about the vertical axis, pitch is tilt from the equator. */
export interface GlobeOrientation { yawDeg: number; pitchDeg: number }

export interface AngularVelocity { yawDegPerFrame: number; pitchDegPerFrame: number }

/** REQ-8.1, REQ-8.2, REQ-8.5: pointer/finger delta -> orientation delta, tilt-clamped. */
export function applyDragDelta(
  orientation: GlobeOrientation,
  pointerDelta: Vec2,
  config: GlobeConfig["rotation"],
): GlobeOrientation;

/** REQ-104.2: one arrow-key press -> orientation delta of exactly one step. */
export function applyKeyboardStep(
  orientation: GlobeOrientation,
  direction: "up" | "down" | "left" | "right",
  config: GlobeConfig["rotation"],
): GlobeOrientation;

/** REQ-8.3, REQ-8.4, REQ-8.6: one inertia tick. Returns velocity unchanged in direction, shrunk in
 * magnitude, snapped to exactly zero below the stop threshold. reducedMotion=true returns zero velocity
 * immediately regardless of input velocity. */
export function decayVelocity(
  velocity: AngularVelocity,
  config: GlobeConfig["inertia"],
  reducedMotion: boolean,
): AngularVelocity;

/** REQ-9.1, REQ-9.3, REQ-9.4: pure decision from elapsed idle time. */
export function isIdleSpinActive(
  msSinceLastInput: number,
  config: GlobeConfig["idleSpin"],
  reducedMotion: boolean,
): boolean;

/** REQ-10.2: place lat/lng (degrees) -> unit-sphere-scaled xyz. */
export function latLngToVector3(lat: number, lng: number, radius: number): Vec3;

/** REQ-10.2 (inverse): xyz on the sphere -> lat/lng (degrees). Inverse of latLngToVector3. */
export function vector3ToLatLng(v: Vec3, radius: number): { lat: number; lng: number };

/** REQ-11.5: true when the point's surface normal faces the camera (near side), using the
 * current yaw/pitch orientation as the camera-facing direction. */
export function isFacingCamera(pointLatLngDeg: { lat: number; lng: number }, orientation: GlobeOrientation): boolean;

/** REQ-12.2, REQ-104.3: accumulate an accepted rotation delta (degrees, unsigned magnitude) into
 * Rotation_Total and report whether this call crosses the threshold for the first time. */
export function accumulateRotation(
  rotationTotalDeg: number,
  deltaDeg: number,
  config: GlobeConfig["instructionPrompt"],
): { rotationTotalDeg: number; crossedThreshold: boolean };

/** REQ-107.3: classify a touch gesture from total movement distance since touch-start. */
export function classifyTouch(totalMovementPx: number, config: GlobeConfig["touch"]): "tap" | "drag";

/** REQ-13.2, REQ-13.6: jitter offset for a glitch tick; zero under reduced motion. */
export function jitterOffset(
  tickIndex: number,
  config: GlobeConfig["glitchJitter"],
  reducedMotion: boolean,
): Vec3;

/** REQ-102.3, REQ-102.4: pixel-ratio cap for a given viewport width. */
export function pixelRatioCap(viewportWidthPx: number, config: GlobeConfig["pixelRatio"]): number;

/** REQ-11.4: whether a tap-revealed label is still visible, given ms since the tap. */
export function isTapLabelVisible(msSinceTap: number, config: GlobeConfig["hoverLabel"]): boolean;
```

### `lib/globePlaces.ts`

```typescript
export interface Place {
  slug: string;
  name: string;
  country: string;
  lat: number;
  lng: number;
}

/** Narrows an unknown compiled places.json entry to a valid Place, or null (dropped) if malformed
 * (missing field, lat/lng out of range, or wrong type). REQ-101.5's "keep points working" relies on
 * this being defensive rather than throwing. */
export function parsePlace(raw: unknown): Place | null;

/** Loads and parses public/places.json, dropping invalid entries. Never rejects; an empty or
 * unreachable file resolves to []. */
export async function loadPlaces(fetchImpl: typeof fetch): Promise<Place[]>;
```

### `components/globe/GlobeRoot.tsx`

```typescript
export interface GlobeRootProps {
  /** REQ-14.1: optional seam for the place-preview spec. */
  onSelectPlace?: (place: Place) => void;
}
// Dynamically imports Globe with { ssr: false }. Before mount, detects WebGL support
// (a cheap canvas.getContext probe). If unsupported, renders a plain <ul> of place names/countries
// instead of <Globe> (REQ-101.6). Always renders AccessiblePlaceList alongside whichever visual it picks.
export function GlobeRoot(props: GlobeRootProps): JSX.Element;
```

### `components/globe/Globe.tsx`

```typescript
export interface GlobeProps {
  places: Place[];
  phase: Phase;              // from usePhaseState(); read-only
  reducedMotion: boolean;    // from useReducedMotionMode()
  onSelectPlace?: (place: Place) => void;
  onRotationTotalChange?: (totalDeg: number, crossedThreshold: boolean) => void;
}
// Owns: GlobeOrientation + AngularVelocity (useRef, mutated per-frame via useFrame),
// last-input timestamp (for idle spin), hovered/tapped place id, drag-gesture state.
// Every per-frame/per-event state change calls a lib/globe.ts function; the component
// itself holds state and dispatches, it does not compute decay/clamp/threshold math.
// Interactivity: all pointer/touch/keyboard handlers check isInteractive(phase) first and
// no-op entirely when false (REQ-13.1). On transition INTO a phase where isInteractive is
// false, velocity is zeroed, drag-active is cleared, and hover/tap label state is cleared
// in the same effect (REQ-13.5, REQ-13.7).
// Texture: useTexture with a try/catch-equivalent onError -> falls back to a flat
// MeshBasicMaterial color from the active CSS custom property (REQ-101.5).
// Visibility: a `document.visibilitychange` listener stops the R3F render loop while hidden
// (REQ-102.5), restored via frameloop="demand"/invalidate on visible.
export function Globe(props: GlobeProps): JSX.Element;
```

### `components/globe/HoverLabel.tsx`, `InstructionPrompt.tsx`, `AccessiblePlaceList.tsx`

```typescript
export interface HoverLabelProps {
  place: Place | null;        // null = hidden
  screenPosition: Vec2 | null;
}
export function HoverLabel(props: HoverLabelProps): JSX.Element | null;

export interface InstructionPromptProps {
  prompts: readonly string[]; // settings.globe.prompts
  index: number;
}
export function InstructionPrompt(props: InstructionPromptProps): JSX.Element;

export interface AccessiblePlaceListProps { places: Place[] }
export function AccessiblePlaceList(props: AccessiblePlaceListProps): JSX.Element;
```

`DashboardShell` wires it together:

```tsx
<DashboardShell
  state={phaseState}
  globe={<GlobeRoot />}
  meter={...}
/>
```

`GlobeRoot` internally calls `usePhaseState()` and `useReducedMotionMode()` itself rather than requiring `DashboardShell` to thread them through, matching REQ-108's "globe receives phase from the phase state machine" without widening `DashboardShellProps`.

## Data Models

### Place (compiled, runtime shape — `lib/globePlaces.ts`)

```typescript
interface Place {
  slug: string;   // kebab-case, unique, file-name-derived
  name: string;
  country: string;
  lat: number;    // -90..90
  lng: number;    // -180..180
}
```

This is a deliberately small projection of the full Decap record (`public/admin/config.yml` / kit field shape) — the globe only needs identity, display name, country and coordinates. `region`, `city`, `legend`, `images`, etc. belong to the place-preview spec and are not read here, but flow through the compiled file unused so that spec can read the same `places.json` without a second build step.

### Source place file (`content/places/<slug>.json`) — migrated shape

The three existing sample files use the old ad hoc shape (`id`, `lon`, `placeholder`, no `status`). The data kit (`erebos-kiro-data-kit.zip`, `.kiro/steering/place-data.md`) defines the real shape used going forward: `slug`, `lat`, `lng`, `status: "draft" | "published"`, plus the full editorial fields (`images`, `chips`, `sources`, etc.) enforced by `scripts/validate-places.mjs`. This spec:

- Migrates `content/places/harbour-lighthouse.json`, `night-library.json`, `old-assembly-hall.json` to the kit shape (`id`→`slug`, `lon`→`lng`, add `status: "published"`, drop `placeholder`), keeping `name`, `country`, `lat` and adding minimal `region`/`city` values inferred from the existing `summary`/`legend` text so the files stay internally consistent. Full editorial fields the globe does not read (`images`, `chips`, `sources`, `phenomena`, etc.) are added with minimal valid placeholder content so the files remain compatible with the kit's shape and validator; `legend` keeps the existing text (already within the kit's voice).
- Rewrites `scripts/build-places.mjs` to filter on `status === "published"` (REQ-47) and to map each source file to the runtime `Place` shape (`slug`, `name`, `country`, `lat`, `lng`), dropping editorial-only fields from the compiled output so `public/places.json` stays small.

```javascript
// scripts/build-places.mjs (rewritten)
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const dir = "content/places";
const places = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8")))
  .filter((p) => p.status === "published") // REQ-47
  .map((p) => ({ slug: p.slug, name: p.name, country: p.country, lat: p.lat, lng: p.lng })); // REQ-45

writeFileSync("public/places.json", JSON.stringify(places));
console.log(`compiled ${places.length} published place(s) of ${readdirSync(dir).filter((f) => f.endsWith(".json")).length} total`);
```

- Adds an npm script, since none compiles places today: `"build:places": "node scripts/build-places.mjs"`, run before `next build` (mirroring the kit README's suggested `validate:places` step): `"build": "npm run build:places && next build"`.
- Leaves `scripts/validate-places.mjs` (from the unpacked kit, once the user runs its setup step) as the authority on full-record shape; `build-places.mjs` only needs the five fields above and does not duplicate that validation.

### `GlobeOrientation` / `AngularVelocity` / `Vec2` / `Vec3`

Plain data, defined in `lib/globe.ts` above. `GlobeOrientation` is the single source of truth for the sphere's `rotation.y` (yaw) and an additional camera/mesh tilt (pitch); `AngularVelocity` drives inertia and idle spin uses a separate scalar (constant yaw speed, no pitch).

## Error Handling

| Failure | Handling |
|---|---|
| `places.json` fails to fetch or returns invalid JSON | `loadPlaces` resolves to `[]`; `Globe` renders the sphere with zero points, no error (REQ-10.7). |
| An individual place entry is missing a field or has out-of-range lat/lng | `parsePlace` returns `null` for that entry; it is filtered out before rendering; other places render normally. |
| `globe.png` texture fails to load | `useTexture`'s error path sets a `textureFailed` flag; material falls back to a flat colour read from the active CSS custom property; points continue to render (REQ-101.5). |
| WebGL unavailable | `GlobeRoot` detects this before mounting `Globe` and renders `AccessiblePlaceList` as a visible plain list instead of a canvas (REQ-101.6). |
| Phase becomes `glitch` mid-drag or mid-inertia | The same effect that reacts to `isInteractive(phase)` turning false zeroes velocity and clears drag/hover/tap state; no error, just a state reset (REQ-13.5). |
| Tab becomes hidden | Render loop pauses (`frameloop="demand"`); no simulation time elapses, so inertia/idle-spin/jitter do not "jump" on return (consistent with the atmosphere spec's elapsed-time model). |
| Reduced motion toggles mid-interaction | Every per-frame function (`decayVelocity`, `isIdleSpinActive`, `jitterOffset`) takes `reducedMotion` as a plain argument evaluated fresh each call, so a toggle takes effect on the next frame with no special-case transition code. |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Rotation input is proportional and accumulates correctly

For any current `GlobeOrientation`, any pointer/finger delta, and any arrow-key press, applying `applyDragDelta` or `applyKeyboardStep` changes yaw/pitch by an amount proportional to (for drag) or equal to one configured step of (for keyboard) the input, in the same direction as the input, using only `globeConfig.rotation` values.

**Validates: Requirements 8.1, 8.2, 8.7, 104.2**

### Property 2: Inertia decays monotonically to exactly zero, and is skipped under reduced motion

For any starting `AngularVelocity` and any number of successive `decayVelocity` calls with `reducedMotion = false`, each call's resulting magnitude is less than or equal to the previous magnitude, the sign never flips, and after enough calls the velocity becomes exactly `{ yawDegPerFrame: 0, pitchDegPerFrame: 0 }` and stays there. For any starting velocity with `reducedMotion = true`, a single `decayVelocity` call returns exactly zero velocity.

**Validates: Requirements 8.3, 8.4, 8.6**

### Property 3: Drag tilt stays within the configured limit

For any starting pitch within the configured tilt range and any sequence of drag deltas applied via `applyDragDelta`, the resulting pitch is always within `[-tiltLimitDeg, tiltLimitDeg]` from `globeConfig.rotation`.

**Validates: Requirements 8.5**

### Property 4: Idle spin starts only after the configured delay, resets on input, and is suppressed under reduced motion

For any elapsed time since the last input, `isIdleSpinActive` returns `true` if and only if that elapsed time is at least `globeConfig.idleSpin.delayMs` and `reducedMotion` is `false`; for `reducedMotion = true`, it returns `false` for any elapsed time. For any sequence where a new input event resets "elapsed time since last input" to zero, `isIdleSpinActive` immediately returns `false` again regardless of how long it had been active beforehand.

**Validates: Requirements 9.1, 9.3, 9.4**

### Property 5: Exactly one point per place, positioned on the sphere, regardless of texture state

For any list of places (including the empty list, and including a list where the texture-load flag is either true or false), the number of rendered `Place_Point`s equals the number of places in that list, and no error is thrown. For any single valid place, the point's position is the result of `latLngToVector3(place.lat, place.lng, radius)`, which has magnitude equal to `radius`.

**Validates: Requirements 10.1, 10.2, 10.7, 101.5**

### Property 6: Latitude/longitude to XYZ projection round-trips

For any latitude in `[-90, 90]` and any longitude in `[-180, 180]`, and any positive radius, `vector3ToLatLng(latLngToVector3(lat, lng, radius), radius)` returns a latitude and longitude equal to the original values within a small floating-point tolerance (accounting for the pole case where longitude is not uniquely defined).

**Validates: Requirements 10.2**

### Property 7: Hover label shows the hovered place and hides on unhover or far-side position

For any place and any `GlobeOrientation`, if that place is hovered and `isFacingCamera` is `true` for it, the computed `Hover_Label` content contains the place's name and country. For any place that was hovered and then unhovered, or whose `isFacingCamera` becomes `false` while still "hovered," the computed label is hidden (`null`).

**Validates: Requirements 11.1, 11.2, 11.5**

### Property 8: Tap-revealed label is visible immediately and hides after the configured duration

For any tap event, `isTapLabelVisible(0, config)` is `true`, and for any elapsed time at least `globeConfig.hoverLabel.tapDurationMs` since that tap with no further tap, `isTapLabelVisible` is `false`.

**Validates: Requirements 11.4**

### Property 9: Rotation_Total accumulates accepted deltas and crosses the threshold exactly once

For any starting `rotationTotalDeg` below `globeConfig.instructionPrompt.advanceThresholdDeg` and any sequence of non-negative rotation deltas from drag or keyboard input applied via `accumulateRotation`, `crossedThreshold` is `true` on exactly the first call whose cumulative sum reaches or exceeds the threshold, and `false` on every call before and after that one; the returned `rotationTotalDeg` always equals the sum of the starting value and all deltas applied so far.

**Validates: Requirements 12.2, 104.3**

### Property 10: Non-interactive phases accept no input and force motion state to neutral

For any phase where `isInteractive(phase)` is `false` (currently only `glitch`), applying any drag delta, keyboard step, hover event, or tap event leaves `GlobeOrientation`, `AngularVelocity`, `rotationTotalDeg`, and the hover/tap label state unchanged from their values immediately before the event. For any prior state with non-zero velocity, an active drag, or a visible label, the moment the phase transitions to a non-interactive phase, velocity becomes zero, the drag-active flag becomes `false`, and the label becomes hidden.

**Validates: Requirements 12.4, 13.1, 13.5, 13.7**

### Property 11: Glitch jitter stays within the configured amplitude and is zero under reduced motion

For any tick index and `reducedMotion = false`, the magnitude of `jitterOffset(tickIndex, config, false)` is less than or equal to `globeConfig.glitchJitter.amplitude`. For any tick index with `reducedMotion = true`, `jitterOffset` returns exactly `{ x: 0, y: 0, z: 0 }`.

**Validates: Requirements 13.2, 13.6**

### Property 12: Pixel ratio cap follows the configured breakpoint

For any viewport width greater than or equal to `globeConfig.pixelRatio.breakpointPx`, `pixelRatioCap` returns `globeConfig.pixelRatio.desktopCap`. For any viewport width less than the breakpoint, it returns `globeConfig.pixelRatio.mobileCap`.

**Validates: Requirements 102.3, 102.4**

### Property 13: The accessible place list has exactly one entry per place with correct text

For any list of places, `AccessiblePlaceList` renders exactly one list item per place, and each item's text content includes that place's name and country.

**Validates: Requirements 104.1**

### Property 14: Touch gesture classification has a hard threshold

For any total movement distance strictly less than `globeConfig.touch.tapMaxDistancePx`, `classifyTouch` returns `"tap"`. For any total movement distance greater than or equal to that threshold, it returns `"drag"`.

**Validates: Requirements 107.3**

## Testing Strategy

**Unit tests** (example-based, in `components/globe/__tests__/` and `lib/__tests__/`):
- Initial `Instruction_Prompt` text is `settings.globe.prompts[0]` on first render (REQ-12.1).
- `GlobeRoot` renders `AccessiblePlaceList` as the visible UI (not `Globe`) when the WebGL probe fails (REQ-101.6).
- `places.json`'s URL is present in `buildManifest()`'s output (REQ-101.4), following the existing pattern in `scripts/check-asset-budget.ts`.
- Clicking a `Place_Point` with no `onSelectPlace` passed causes no visible state change (REQ-14.2).
- `visibilitychange` to hidden stops the `useFrame` callback from running; visible resumes it (REQ-102.5).
- One-finger drag calls `event.preventDefault()` / relies on `touch-action: none` so the page does not scroll (REQ-107.1).
- Phase `glitch` → `recovery` clears jitter and re-enables input (checked via `isInteractive`) (REQ-13.4).
- Skip-intro path: once phase is `beige`, `isInteractive(beige)` is `true` and the globe shows the warm/beige look (REQ-108.3).
- `parsePlace` rejects a representative malformed entry (missing `slug`, out-of-range `lat`) and accepts a representative valid one.
- `scripts/build-places.mjs` output contains only `status: "published"` entries when run against a fixture directory with a mix of draft/published files.

**Property tests** (`lib/__tests__/globe.property.test.ts`, `fast-check`, minimum 100 iterations each, tagged `Feature: globe, Property N: <text>`):
- One test per property above (Properties 1-14), generating orientations, velocities, deltas, place lists (including the empty list and lists with duplicate slugs), lat/lng pairs across the full valid range including poles (`lat = ±90`), viewport widths spanning the breakpoint, and touch distances spanning the tap/drag threshold.
- Property 5 and Property 6 share place/lat-lng generators; Property 10 shares a phase generator with the existing `isInteractive` tests in the atmosphere-sequence spec rather than redefining phase enumeration.
