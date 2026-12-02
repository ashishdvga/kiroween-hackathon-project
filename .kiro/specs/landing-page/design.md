# Design Document

## Overview

This document describes the built architecture of the TV room landing page (REQ-49 to REQ-55) and proposes designs for the five open gaps listed in `requirements.md`: Room_Image size reduction, phone drift/tilt, the 100 ms cut measurement, and the flashing-lights warning decision.

The landing page is a client-only screen rendered before the Preloader. It shows a looping room scene with one activation prompt. A click unlocks the shared Audio_Engine and swaps synchronously to the Preloader, which is statically imported so there is no loading gap at the cut.

## Architecture

```
LandingRoot (dynamic, ssr: false)
  -> LandingGate (client, reads sessionStorage)
       screen === "landing"  -> Landing
       screen === "preloader" -> PreloaderRoot -> Preloader
```

- **LandingRoot.tsx**: Wraps `LandingGate` in `next/dynamic` with `ssr: false`. This is the only reason `LandingGate` is allowed to call `sessionStorage` in a state initializer — there is no server render to mismatch against.
- **LandingGate.tsx**: Owns a single `screen` state (`"landing" | "preloader"`), initialized once from `hasActivatedCta()`. On mount into `"landing"`, it applies the `phase-landing` class to `<html>`, starts `startDashboardLoad()`, and prefetches the Preloader_Assets (background image, VCR OSD Mono font). `handleActivate` calls `getSharedAudioEngine().unlock()` and `setScreen("preloader")` synchronously, in that order, inside the click/keydown handler.
- **Landing.tsx**: Pure presentational component plus three effects: (1) draw the Still_Frame to a canvas when `Reduced_Motion_Mode` is true, (2) desktop cursor-shift pointer listener, (3) none — hover/focus/touch visuals are pure CSS, no JS state. Reads copy from `content/settings.json` (`landing.promptLabel`, `landing.promptAriaLabel`, `landing.imageSrc`).
- **CSS (`app/globals.css`, `.landing-*` and `.phase-landing`)**: All geometry, blink timing, and reduced-motion overrides are declarative. `.landing-scene` exposes `--shift-x`/`--shift-y` custom properties that `Landing.tsx` writes on `pointermove`. `@media (hover: hover)` and `@media (hover: none)` branch pill/dot visibility and blink; `@media (prefers-reduced-motion: reduce)` strips all animation/transition.
- **`content/settings.json`**: Holds the `landing` object (`promptLabel`, `promptAriaLabel`, `imageSrc`). No timing values live here — timings belong to `config/opening.config.ts` per REQ-18.2, and the landing page currently has none of its own (blink/beacon durations are CSS constants, not visitor-configurable).
- **Gate decision (`hasActivatedCta`, `resolveMountRoute` in `lib/visitStorage.ts`)**: `LandingGate` does not call `resolveMountRoute` directly — it only needs the binary landing-vs-preloader split, so it reads `hasActivatedCta()` directly. `resolveMountRoute` is the finer-grained three-way router used inside `Preloader.tsx` once the preloader path is reached. Both are pure functions over `VisitFlags`/booleans read from `sessionStorage`, with an in-memory fallback when storage throws.
- **Audio unlock (`lib/audioEngine.ts`)**: `getSharedAudioEngine()` returns a module-level singleton. `unlock()` creates/resumes the `AudioContext` and is safe to call multiple times. Calling it before `setScreen` keeps the unlock inside the gesture handler without awaiting a promise, so the screen swap is not delayed by audio setup.
- **Preloading (`lib/dashboardLoad.ts`)**: `startDashboardLoad()` is idempotent (`pending` memoized at module scope) and never rejects — every sub-promise is caught and coerced to `undefined`. It starts the opening-asset manifest load and the `DashboardShell` code-split import in parallel, both while the visitor is still looking at the landing scene.

## Components and Interfaces

| Component/Module | Responsibility | Key interface |
| --- | --- | --- |
| `LandingGate` | Screen selection, activation handling, prefetch kickoff | `useState<Screen>`, no props |
| `Landing` | Room scene, prompt, still-frame swap, cursor shift | `{ onActivate: () => void }` |
| `PreloaderRoot` | Phase class management, hands to `Preloader` | no props |
| `lib/visitStorage.ts` | Visit flags, pure routing decision | `hasActivatedCta(): boolean`, `resolveMountRoute(flags): MountRoute` |
| `lib/audioEngine.ts` | Shared Audio_Engine singleton | `getSharedAudioEngine(): AudioEngine` |
| `lib/dashboardLoad.ts` | Memoized background preload | `startDashboardLoad(): Promise<void>` |
| `lib/reducedMotion.ts` | Reduced_Motion_Mode source of truth | `useReducedMotionMode(): boolean` |

### New pure functions proposed by this design

To make the open gaps and the existing implicit logic testable, three small pure functions are extracted (no behavior change, just naming what already exists or is proposed):

```ts
// lib/landingGate.ts (extraction of existing inline logic, for testability)
export type GateScreen = "landing" | "preloader";

/** REQ-3.7 / REQ-16.1-16.2: pure mapping from the Visit flag to the initial screen. */
export function resolveGateScreen(ctaActivated: boolean): GateScreen {
  return ctaActivated ? "preloader" : "landing";
}
```

```ts
// lib/landingPill.ts (new, backs the pill-visibility correctness property)
export interface PillVisibilityInput {
  isTouchDevice: boolean;
  isHoveredOrFocused: boolean;
}

/** REQ-3.2, REQ-5.1-5.2: pure restatement of the CSS media-query rules. */
export function isPillVisible(input: PillVisibilityInput): boolean {
  if (input.isTouchDevice) return true;
  return input.isHoveredOrFocused;
}
```

```ts
// lib/landingStillFrame.ts (new, backs the reduced-motion swap property)
export interface StillFrameDecision {
  showStill: boolean;
  hideRoomImage: boolean;
}

/** REQ-12.1-12.4: pure restatement of the still/room-image swap logic in Landing.tsx. */
export function resolveStillFrameDecision(reduced: boolean, stillReady: boolean): StillFrameDecision {
  const showStill = reduced && stillReady;
  return { showStill, hideRoomImage: showStill };
}
```

```ts
// lib/landingCursorShift.ts (new, backs the cursor-shift bound property)
export interface ShiftConfig {
  maxXPx: number; // 10
  maxYPx: number; // 6
}

/** REQ-13.1, REQ-13.3: pure version of the pointermove handler's shift math. */
export function computeShift(
  clientX: number,
  clientY: number,
  viewportW: number,
  viewportH: number,
  reduced: boolean,
  config: ShiftConfig,
): { shiftX: number; shiftY: number } {
  if (reduced || viewportW <= 0 || viewportH <= 0) return { shiftX: 0, shiftY: 0 };
  const x = (clientX / viewportW - 0.5) * 2;
  const y = (clientY / viewportH - 0.5) * 2;
  const shiftX = Math.max(-config.maxXPx, Math.min(config.maxXPx, -x * config.maxXPx));
  const shiftY = Math.max(-config.maxYPx, Math.min(config.maxYPx, -y * config.maxYPx));
  return { shiftX, shiftY };
}
```

```ts
// lib/landingBlink.ts (new, backs the blink-frequency safety property)
/** REQ-5.6 / REQ-34 (flash safety): cycles per second for an alternating CSS animation of period `cycleMs`. */
export function blinkFrequencyHz(cycleMs: number): number {
  if (cycleMs <= 0) return Infinity;
  return 1000 / cycleMs;
}
```

These extractions let `Landing.tsx` and the CSS stay exactly as built; the modules just name the decision logic so it can be unit/property tested without a DOM.

## Design for the open gaps

### Gap A — Room_Image over budget (REQ-11, REQ-54)

Current: `/images/landing.gif` is 731,128 bytes against an ~500 KB budget for landing images + prompt combined.

Two options, both compatible with the existing `<img src={landing.imageSrc}>` markup (no component change needed beyond possibly adding a `<picture>` fallback):

1. **Animated WebP (recommended)**. Re-encode the same frames as lossy animated WebP (`cwebp`/`img2webp` or `ffmpeg -c:v libwebp`). WebP's intra-frame delta compression typically beats GIF's palette-based LZW by 60-80% at comparable visual quality, which should bring a 731 KB GIF under 300 KB. Risk: Safari < 14 lacks animated WebP support, and the still-frame canvas draw (`drawImage` on an `<img>`) works identically for WebP. Mitigate with a `<picture>` element:
   ```html
   <picture>
     <source srcSet="/images/landing.webp" type="image/webp" />
     <img src="/images/landing.gif" ... />
   </picture>
   ```
   The GIF becomes the fallback asset and can be recompressed too (option 2) so the fallback itself is reasonably sized.
2. **Re-encoded GIF within ~500 KB**. Reduce frame count (drop every other frame if source is >15 fps), reduce palette to 128 colors, and crop to the exact scene bounds already defined by `.landing-scene`'s cover math (476×355 native aspect — no extra margin is rendered, so no visual loss from tighter cropping). `gifsicle -O3 --lossy=40` is the standard tool. Expect 40-55% reduction, landing around 330-420 KB. Simpler (one file, no `<picture>`, no Safari gap) but a smaller win than WebP.

Decision for `landing.imageSrc`: keep it as a single settings-driven path either way — if WebP is adopted, `imageSrc` still points at the GIF fallback and a sibling `imageSrcWebp` key (or the `<picture>` markup) is added to `content/settings.json`. No code change to `LandingGate`'s prefetch logic is required since `Landing.tsx` already loads the image eagerly with `fetchPriority="high"`.

This stays **open** pending the owner picking an option; this design does not pick for them, since it is a content/asset decision with a measurable file-size outcome, not an architecture decision.

### Gap B — Phone tilt / auto-drift (REQ-14, REQ-51)

Current: only desktop pointer-driven shift (`Landing.tsx`'s `pointermove` effect, gated on `(hover: hover) and (pointer: fine)`) is built. Touch devices render a static scene (REQ-14.3).

Two options for closing the gap, both reusing `computeShift`'s bounds (±10 px / ±6 px) so the visual magnitude matches desktop:

1. **Android tilt via `DeviceOrientationMotionEvent`**. Listen for `deviceorientation`, map `event.gamma` (left-right tilt, °) and `event.beta` (front-back tilt, °) into the same `[-1, 1]` range `computeShift` expects (e.g. `clamp(gamma / 30, -1, 1)`), then feed through the existing `--shift-x`/`--shift-y` CSS variables. iOS Safari requires `DeviceOrientationEvent.requestPermission()` behind a user gesture — the landing click itself (`handleActivate`) is too late since the shift must play before activation, so permission would need its own opt-in affordance, which conflicts with the "one clean prompt" requirement (REQ-2.1). This makes iOS tilt impractical without an extra UI element.
2. **iPhone auto-drift (no permission needed)**. A slow, requestAnimationFrame-driven sine/cosine oscillation (period ~6-10 s, amplitude within the same ±10/±6 px bounds) applied identically on all touch devices regardless of sensor access. This needs no permission prompt, degrades gracefully to "static" under reduced motion via the same `reduced` check `computeShift` already takes, and gives both Android and iPhone the same behavior — simpler to build and test than per-platform sensor code.

Recommendation: build option 2 (auto-drift) for all Touch_Devices, since it is permission-free, works identically cross-platform, and is implementable as a pure time-based variant of `computeShift` (`computeDriftShift(elapsedMs, config)` driven by `performance.now()` instead of pointer position). Reserve Android tilt as optional future work if sensor-driven motion is specifically wanted later. Either way this remains **open** until the owner accepts the descope or schedules the build.

### Gap C — 100 ms cut measurement (REQ-8, REQ-52.6)

Current: the cut is implemented as a synchronous state update (`unlock()` then `setScreen("preloader")` in the same handler, with `PreloaderRoot`/`Preloader` statically imported so there's no suspense/dynamic-import delay). This satisfies the *mechanism* for a sub-100ms cut but the actual time has not been measured.

Design for measuring it, without adding runtime overhead in production:

1. Add a dev-only measurement using the Performance API around the click handler:
   ```ts
   const t0 = performance.now();
   void getSharedAudioEngine().unlock();
   setScreen("preloader");
   // measured on the next paint, not here directly:
   requestAnimationFrame(() => {
     const t1 = performance.now();
     if (process.env.NODE_ENV !== "production") {
       console.debug(`landing->preloader cut: ${(t1 - t0).toFixed(1)}ms`);
     }
   });
   ```
   This measures handler-to-next-paint, which is the real latency a visitor perceives (React's synchronous `setScreen` plus the browser's paint of the new screen).
2. Record the measured number (median of 5 runs on a mid-range laptop, throttled "Fast 3G"/"Mid-tier mobile" CPU in DevTools is not needed since this is a CPU/paint cost, not network) directly in this document and in `requirements.md` Requirement 8.2, replacing "Status: open" with "Status: measured, Xms, accepted".
3. No code changes are needed to the shipped bundle — the `console.debug` is gated behind `NODE_ENV !== "production"` and can be removed after the measurement is recorded, or left as a permanent dev diagnostic since it has no production cost.

This stays **open** only in the sense that the actual number has not yet been recorded — the method above is the design for resolving it.

### Gap D — Flashing-lights warning decision (REQ-15, REQ-55)

Current: the landing page shows no warning; the Preloader already shows the always-visible warning text "Contains flickering lights, flashing images and sudden sounds." (per the preloader spec), so a warning does reach the visitor before the opening sequence's glitch phase — just one screen later than the dev spec originally specified.

Three options for the owner to choose from (no code is written for this gap until a decision is made, per REQ-15.3/15.4):

1. **Drop REQ-55**: accept that the Preloader's warning is sufa cient, since it appears before any glitch/strobe content plays and the landing page itself has no flashing content (the beacon ring and blink cycles are well under the 1 Hz / REQ-34 flash-safety limit, verified below). Lowest effort; matches current shipped behavior.
2. **Restore a lightweight landing warning**: add a small fixed-position text line (not a modal, to avoid a second required interaction) near the bottom of `.landing-root`, sourced from a new `landing.warningLabel` key in `content/settings.json`, styled to meet the 4.5:1 contrast rule. This duplicates the Preloader's warning one screen earlier, which is more conservative but slightly redundant.
3. **Move the warning earlier but keep it a single occurrence**: show it only on the landing page and remove it from the Preloader, so the visitor is warned exactly once before any sound or motion starts (currently the warning appears after the click, not before). This is the most spec-faithful reading of "before the opening sequence" but requires a cross-spec change (removing text from the Preloader spec).

Recommendation: option 1 (drop) is lowest-risk since the current behavior already warns before the hazardous content; option 3 is most faithful to visitor safety intent if the owner wants the warning strictly pre-click. This decision is left **pending owner decision** per the existing status; this design does not resolve it unilaterally.

## Data Models

No new persisted data models. Existing shapes used by this feature:

```ts
// content/settings.json (existing)
interface LandingSettings {
  promptLabel: string;
  promptAriaLabel: string;
  imageSrc: string;
  // Proposed addition for Gap A, option 1 (WebP), optional:
  imageSrcWebp?: string;
  // Proposed addition for Gap D, option 2, optional:
  warningLabel?: string;
}

// lib/visitStorage.ts (existing)
interface VisitFlags {
  turnOnPlayed: boolean;
  ctaActivated: boolean;
}
type MountRoute = "turnOn" | "loading" | "dashboard";
```

## Error Handling

- **Audio unlock failure**: `unlock()` failures are swallowed (`void getSharedAudioEngine().unlock()`, no `.catch` needed because the engine internally no-ops on a failing `AudioContext`); the gate proceeds to the Preloader regardless (REQ-7.5).
- **sessionStorage unavailable**: every read/write in `visitStorage.ts` is wrapped in try/catch with an in-memory `Map` fallback, so private-mode or storage-disabled browsers still get correct per-page-load routing, just not persistence across reloads.
- **Preloader_Assets prefetch failure**: `Landing.tsx`/`LandingGate.tsx` issue the background-image and font-load fetches without awaiting or checking their result (`new Image()` with no `onerror` handler; `document.fonts.load(...).catch(() => {})`), so a failure is inherently ignored and never surfaces to the visitor (REQ-10.4).
- **Still_Frame draw failure**: the `try/catch` around `canvas.getContext("2d")?.drawImage(...)` in `Landing.tsx` falls back to `setStillReady(false)`, keeping the (possibly animating, if motion isn't actually reduced by the browser) Room_Image visible rather than showing a blank canvas (REQ-12.3).
- **`startDashboardLoad()` sub-task failure**: each of the two parallel promises (`loadAssets`, the `DashboardShell` dynamic import) is individually `.catch(() => undefined)`-wrapped before the `Promise.all`, so one failing asset or a failing code-split chunk doesn't reject the combined promise the Preloader later awaits.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — a formal statement about what the system should do. The properties below cover only the acceptance criteria that are genuinely testable as pure-function properties; most landing-page criteria are static DOM/CSS facts better suited to example-based or visual tests, as noted in the prework analysis.*

### Property 1: Gate decision is a pure function of the activated flag

For any boolean value of `ctaActivated`, `resolveGateScreen(ctaActivated)` returns `"preloader"` when `ctaActivated` is `true` and `"landing"` when it is `false`, with no dependence on any other state.

**Validates: Requirements 1.1, 16.1, 16.2**

### Property 2: Pill visibility follows the touch-or-hover rule

For any combination of `isTouchDevice` and `isHoveredOrFocused` booleans, `isPillVisible(input)` returns `true` whenever `isTouchDevice` is `true`, and otherwise returns exactly the value of `isHoveredOrFocused`.

**Validates: Requirements 3.2, 5.1, 5.2**

### Property 3: Reduced motion swaps the Room_Image for the Still_Frame only when both conditions hold

For any combination of `reduced` and `stillReady` booleans, `resolveStillFrameDecision(reduced, stillReady).showStill` is `true` if and only if both `reduced` and `stillReady` are `true`, and `hideRoomImage` always equals `showStill`.

**Validates: Requirements 12.1, 12.2, 12.3**

### Property 4: Cursor shift is bounded by the configured maximum and zero under reduced motion

For any finite pointer position within the viewport and any `ShiftConfig`, `computeShift(...)` returns `shiftX` within `[-config.maxXPx, config.maxXPx]` and `shiftY` within `[-config.maxYPx, config.maxYPx]`; and for any pointer position, when `reduced` is `true`, `computeShift(...)` returns `{ shiftX: 0, shiftY: 0 }`.

**Validates: Requirements 13.1, 13.3**

### Property 5: Blink cycles never exceed 1 cycle per second

For any alternating-animation cycle duration `cycleMs` greater than or equal to the 1000 ms minimum required by the flash-safety rule, `blinkFrequencyHz(cycleMs)` is less than or equal to 1. Applied to the shipped 1600 ms dot/pill blink cycle, this holds (0.625 Hz &lt; 1 Hz).

**Validates: Requirements 5.6**

## Testing Strategy

**Unit tests** (example-based, for specific DOM/behavior facts not suited to PBT):
- `LandingGate` renders `Landing` when `hasActivatedCta()` is false and `PreloaderRoot` when true (REQ-1.1, REQ-16.1-16.2).
- `Landing` calls `getSharedAudioEngine().unlock()` before `onActivate` on click and on Enter/Space while focused (REQ-7.1, REQ-7.4).
- `LandingGate` applies `phase-landing` and removes other `phase-*` classes on mount into the landing screen (REQ-1.4).
- `LandingGate` calls `startDashboardLoad()` and issues the background-image/font prefetch exactly once per mount into `"landing"`, and not at all when it mounts directly into `"preloader"` (REQ-10.2-10.3, REQ-16.3).
- `Landing`'s still-frame effect falls back to keeping the Room_Image visible when `drawImage` throws (REQ-12.3).

**Property tests** (minimum 100 iterations each, per the five properties above):
- Property 1 over the 2-element boolean domain (exhaustive, but still expressed as a property for documentation and regression value).
- Property 2 over the 4-element boolean-pair domain (exhaustive).
- Property 3 over the 4-element boolean-pair domain (exhaustive).
- Property 4 over randomized `(clientX, clientY, viewportW, viewportH, reduced, maxXPx, maxYPx)` tuples, including boundary values (0, viewport edges, zero-size viewport).
- Property 5 over randomized `cycleMs` values ≥ 1000 ms, plus the concrete shipped value (1600 ms) as a regression example.

**Tag format**: `Feature: landing-page, Property {number}: {property_text}`.
