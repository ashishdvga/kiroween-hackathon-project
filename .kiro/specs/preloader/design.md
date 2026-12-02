# Design Document

## Overview

The Preloader follows the Landing_Page (specified separately, REQ-49 to REQ-55). The Landing_Click creates and unlocks the shared `AudioEngine` and swaps the Landing_Page for the Preloader in the same React update, so the Loading_Screen appears instantly with no transition (REQ-3.2). Asset loading and the Loading_Background image have already been started while the Landing_Page was mounted (REQ-1.1, REQ-54).

The Preloader shows a steady red Loading_Screen with a paced percentage Counter and a rotating Subtitle, and loops the `preloaderMusic` layer. There is no turn-on animation and no CTA. When the Counter reaches 100% (or the 45 s Safety_Cap fires) the Preloader cuts to the dashboard automatically, stops the music, plays the CRT click, starts the warm hum and starts the 120 s Opening_Timer.

### Changes from the earlier design

These parts are removed from the active design. They match the "Deviations from the dev spec" list in requirements.md.

| Removed | Replaced by | Left in the repo |
|---|---|---|
| CRT turn-on sequence (REQ-3) | Loading_Screen at first frame | `components/preloader/TurnOnSequence.tsx` and the `.turnon-*` rules in `app/globals.css`, unused by the Preloader |
| CTA component and "Open Monitor" label (REQ-4) | Automatic Dashboard_Entry | none (`Cta.tsx` is not built) |
| Flash-safety timeline for the turn-on (old Property 6) | Steady background, no animated luminance on the Loading_Screen | `lib/flashSafety.ts`, unused by the Preloader |
| Jingle, then looping Static_Hiss (old REQ-5.1 to 5.2) | One looping `preloaderMusic` layer | `startStaticHiss`/`stopStaticHiss` still exist in `AudioEngine` and are still called by `activateFromCta()` (harmless no-ops here) |
| Progress as `settled / total` file count (old REQ-2) | Paced counter (owner-requested deviation) | `computeProgress` is still used as the reducer's input mapping |
| 15 s timeout | 45 s Safety_Cap | none |

Design goals, in priority order:

1. **Never trap the visitor.** The 45 s Safety_Cap, counted from Preloader_Appearance, guarantees entry on a slow connection.
2. **Never reach 100% early or go backwards.** The Counter is at most 95% until both 9 s have elapsed and Dashboard_Ready is reported, and it never decreases.
3. **Play exactly once per Visit.** A reload after Dashboard_Entry goes to the beige dashboard. A reload before it shows the Landing_Page again (a fresh click is needed to unlock audio).
4. **Stay safe.** The red background is steady, there are no flashes, and every animation has a Reduced_Motion_Mode alternative.
5. **Keep the budget.** Opening_Assets total at most 8 MB (audio at most 3 MB, globe texture at most 1 MB). Nothing post-opening loads here.

This spec covers REQ-1 to REQ-7, Loading screen layout, Loading messages, Mount routes, and the cross-cutting REQ-34 and REQ-35 as they apply to the Preloader. The Landing_Page is out of scope. This design only defines the hand-off from it.

## Architecture

```
app/page.tsx                                  (mounts LandingGate client-only, ssr: false)
 └─ components/landing/LandingGate.tsx        (landing or preloader screen; click creates + unlocks engine)
     ├─ Landing                               (separate spec; effect starts startDashboardLoad() and prefetches bg + font)
     └─ components/preloader/PreloaderRoot.tsx (swaps the phase-* class on <html>; static import of Preloader)
         └─ components/preloader/Preloader.tsx (owns reducers, counter loop, cap, music, auto-cut)
             ├─ components/preloader/LoadingScreen.tsx  (Counter + Subtitle)
             └─ components/dashboard/DashboardShell.tsx (rendered after the cut)

lib/loadProgress.ts       loadProgressAt(), createLoadKnots(): pure counter model
lib/dashboardLoad.ts      startDashboardLoad(): shared "Dashboard_Ready" promise
lib/preloaderMachine.ts   reducer: loading -> ctaReady -> activating -> done
lib/audioEngine.ts        AudioEngine, getSharedAudioEngine(), preloaderMusic layer
lib/visitStorage.ts       sessionStorage flags, resolveMountRoute()
lib/messageRotation.ts    currentMessageIndex()
lib/phaseMachine.ts       dashboard phase machine (preloader -> warm -> ...), Opening_Timer

config/opening.config.ts  preloaderConfig, openingAssets, audioConfig
```

The `preloaderMachine` is kept separate from the dashboard `phaseMachine`. The Preloader's internal phase only decides when to cut. The cut is a single `ACTIVATE_CTA` transition on the dashboard phase machine (`preloader` to `warm`). The event name `ACTIVATE_CTA` and the `ctaReady`/`CTA_ACTIVATED` names are historical. They now mean "enter the dashboard" and no button is involved.

### Mount routes

`LandingGate` reads `hasActivatedCta()` in its `useState` initializer (client-only, so `sessionStorage` exists):

- **Landing:** first Visit, or a reload before Dashboard_Entry. On mount it starts `startDashboardLoad()`, preloads `/images/preloader-bg.jpg` and the VCR OSD Mono font. `handleActivate` (the Landing_Click) calls `getSharedAudioEngine().unlock()` synchronously in the click handler and then calls `setScreen("preloader")`, which swaps in `PreloaderRoot`.
- **Preloader:** reached only from the Landing_Click, never from page load unless the CTA flag is already set.
- **Restored dashboard:** `hasActivatedCta()` is true, so `LandingGate` renders `PreloaderRoot` directly. `Preloader` resolves its internal route to `"dashboard"`, runs no counter, plays no music, and renders `DashboardShell` with the phase machine in its end state. The Opening_Timer is neither resumed nor restarted. The asset load runs in the background and no `AudioEngine` is unlocked until a gesture occurs.

`resolveMountRoute(flags)` in `lib/visitStorage.ts` is a pure function that returns `"dashboard"` if `ctaActivated`, `"loading"` if only `turnOnPlayed`, and `"turnOn"` otherwise. The Preloader treats `"turnOn"` and `"loading"` identically because the turn-on no longer exists. The `turnOnPlayed` flag and `markTurnOnPlayed()` remain in `visitStorage.ts` but nothing sets the flag.

```mermaid
stateDiagram-v2
    [*] --> ResolveMount
    ResolveMount --> Landing: no CTA flag
    ResolveMount --> RestoredDashboard: CTA flag set
    Landing --> Loading: Landing_Click (engine unlocked)
    state Loading {
        [*] --> Counting
        Counting --> Holding: counter at 95%, dashboard not ready
        Counting --> Finishing: 9 s elapsed and ready
        Holding --> Finishing: dashboard ready
        Finishing --> Cut: counter reaches 100%
        Counting --> Cut: 45 s cap
        Holding --> Cut: 45 s cap
    }
    Loading --> Dashboard: Dashboard_Entry (timer starts, music stops)
```

### Paced counter model

The Counter is a pure function of elapsed time, the time Dashboard_Ready was reported, and a random schedule of knots. It is not file-count progress.

```mermaid
flowchart LR
    A["t = 0, 0%"] -->|"random knots, uneven pace"| B["t = 9000 ms, 95% (Hold_Value)"]
    B -->|"dashboard not ready"| B
    B -->|"ready, Finish_Ramp 500 ms"| C["100%"]
```

- **Knots.** At Preloader_Appearance, `createLoadKnots(Math.random, loadingMinDurationMs, holdPercent, loadPacing)` builds a list of `{ t, p }` points from `(0, 0)` to `(9000, 95)`. The segment count `n` is a random integer in `[7, 11]`. Each segment draws a time weight and a percent weight from `[0.25, 1.75]`. The weights are normalised so the times sum to 9000 ms and the percents sum to 95. Every segment therefore has positive length and positive rise, and the pace varies (fast, slow, fast). The last knot is set exactly to `(9000, 95)` to remove float drift.
- **Climb.** `loadProgressAt(elapsed, readyAt, cfg)` interpolates linearly between knots. Without knots it is a straight line from 0 to `holdPercent`.
- **Hold.** From `minDurationMs` on, the value is `holdPercent` until `readyAt` is non-null.
- **Ready ramp (Finish_Ramp).** `finishStart = max(minDurationMs, readyAt)`. After that the value goes linearly from `holdPercent` to 100 over `finishDurationMs` (500 ms).
- **Ready time.** `Preloader` calls `startDashboardLoad()` (idempotent, already started on the Landing_Page) and sets `readyAt = performance.now() - startedAt` when it resolves. If the load finished while the visitor was on the Landing_Page, `readyAt` is about 0 and the Counter still takes 9 s to reach 95, then 0.5 s to reach 100.
- **Loop.** A `requestAnimationFrame` loop computes `Math.floor(loadProgressAt(...))` and dispatches `LOADER_PROGRESS { settled: percent, total: 100 }` only when the integer changes. The loop stops when the value reaches 100. `computeProgress(settled, 100)` maps it back to the reducer's `progress`.
- **Where state lives.** `knots`, `startedAt`, `readyAt` are locals of the effect closure keyed on `route`. No resize or orientation listener exists, so rotating the device cannot restart the plan or reset the Counter (REQ-7.4).

### Auto-cut to the dashboard

When the reducer reaches `ctaReady`, an effect in `Preloader` calls `handleActivate()` once (guarded by `enteredRef`). `handleActivate` is the former CTA handler, reused unchanged:

1. `dispatch({ type: "CTA_ACTIVATED" })` moves the reducer to `activating`.
2. `markCtaActivated()` sets the `sessionStorage` flag.
3. `phaseDispatch({ type: "ACTIVATE_CTA", at: Date.now() })` moves the dashboard phase machine from `preloader` to `warm` and starts the Opening_Timer.
4. `audio.activateFromCta()` runs: `unlock()` (a no-op resume if already running), `stopStaticHiss()`, `stopLayer("preloaderMusic")`, `playOneShot("crtClick", 6)`, `playLayer("warmHum")`. Rejections are swallowed, and `.finally` dispatches `AUDIO_UNLOCKED`.
5. Once `phaseState.phase !== "preloader"`, `Preloader` renders `DashboardShell` instead of `LoadingScreen`, calls `onPhaseChange` (so `PreloaderRoot` swaps the `phase-*` class on `<html>`), and calls `onEnterDashboard` once.

**TODO (REQ-4.5):** the `/dashboard` route does not exist. When it does, replace the in-place `DashboardShell` render with a navigation to `/dashboard` at this point, and add that route's prefetch to `startDashboardLoad()` so Dashboard_Ready includes it.

### Safety cap

The effect also starts `setTimeout(() => dispatch({ type: "TIMEOUT_ELAPSED" }), timeoutMs)` with `timeoutMs = 45000`, counted from Preloader_Appearance and not from the Landing_Page mount. The reducer moves `loading` to `ctaReady` on that event, which triggers the same auto-cut. The cleanup clears the timer and cancels the animation frame. Assets that settle after the cap keep loading in `assetLoader` and are available to the dashboard through its cache (REQ-6.4).

**Known gap against REQ-6.1:** the requirement says the Preloader runs the Finish_Ramp before entering. The built code cuts immediately at the cap and the Counter stops at whatever it last showed. See Open Items.

### Music layer lifecycle

`preloaderMusic` is a looping layer in `audioConfig.layers` (gain 0.3) with its own `GainNode`, sourced from `/audio/preloader-music.mp3` for both the `ogg` and `aac` slots (REQ-5.7).

| Moment | Action |
|---|---|
| Landing_Click | `unlock()` creates or resumes the `AudioContext` and starts decoding every layer, including `preloaderMusic` (buffers come from the asset cache when preloaded). |
| Preloader mount (route is not `dashboard`) | Effect calls `audio.playLayer("preloaderMusic")`. `playLayer` marks the layer wanted, waits for the decode, then starts a looping source. |
| While visible | The loop runs until stopped. |
| Dashboard_Entry | `activateFromCta()` calls `stopLayer("preloaderMusic")`. It removes the layer from `wanted`, ramps the gain to 0 over `stopFadeMs` (60 ms) and stops the source. The effect cleanup calls `stopLayer` again on unmount, which is a no-op. |
| Decode failed, file missing, context blocked | `buffer` is `null` or `enabled` is false, so `startSource` returns and nothing is shown. |

Because `wanted` is cleared before the stop, a late decode cannot start the music after the cut.

### Instant appearance

`PreloaderRoot` imports `Preloader` statically, and `LandingGate` imports `PreloaderRoot` statically, so the code is in the same chunk as the Landing_Page. The Landing_Page effect starts the opening asset load, an `Image` fetch of `preloader-bg.jpg` and `document.fonts.load('150px "VCR OSD Mono"')`. The Landing_Click handler sets state synchronously, so the Loading_Screen paints on the next frame with nothing to wait for and no fade.

### Reduced_Motion_Mode and CSS

- The Loading_Screen colours are CSS custom properties: `--preloader-bg: #5c1f1f`, `--preloader-fg`, `--preloader-focus`. `.phase-preloader` maps them onto `--bg`, `--fg` and the rest, so the phase change is one class change on `<html>` (REQ-34.4).
- `.preloader-screen` draws the Loading_Background on a `::before` layer with `filter: brightness(0.785)`, so the text is not dimmed. `.preloader-column` is the fixed 450 px by 240 px column. `.preloader-counter` is 150 px with a 1 px blur glow and `tabular` figures. `.preloader-subtitle` is 20 px in `#FFCD62`. Below 480 px width the Counter is 90 px and the Subtitle 14 px (REQ-7.2).
- The background has no animation or keyframes (REQ-2.8).
- Under `prefers-reduced-motion: reduce`, a global rule sets `animation: none` and `transition: none` on `.preloader`, its descendants and any `[class*="preloader-"]`. The Counter and Subtitle only swap text, so full motion and Reduced_Motion_Mode look the same apart from the glow effect, which has no animation. `LoadingScreen` exposes the mode as `data-reduced-motion`.

## Components and Interfaces

### `lib/loadProgress.ts`

```ts
export interface LoadKnot { t: number; p: number }          // elapsed ms, percent reached
export interface LoadProgressConfig {
  minDurationMs: number;       // 9000
  holdPercent: number;         // 95
  finishDurationMs: number;    // 500
  knots?: readonly LoadKnot[]; // starts (0,0), ends (minDurationMs, holdPercent)
}
export interface LoadPacingConfig {
  minSegments: number; maxSegments: number;   // 7, 11
  minWeight: number;   maxWeight: number;     // 0.25, 1.75
}
export function createLoadKnots(rand: () => number, minDurationMs: number, holdPercent: number, pacing: LoadPacingConfig): LoadKnot[];
export function loadProgressAt(elapsedMs: number, readyAtMs: number | null, cfg: LoadProgressConfig): number; // 0-100, not rounded
```

`loadProgressAt` clamps non-finite or negative `elapsedMs` to 0. `rand` is injected so tests can seed it.

### `lib/dashboardLoad.ts`

```ts
export function startDashboardLoad(): Promise<void>;
```

Memoised in a module variable. It resolves when `loadAssets(buildManifest(), () => {})` has settled and `import("@/components/dashboard/DashboardShell")` has resolved. Both branches have `.catch(() => undefined)`, so the promise never rejects, and a failed asset still counts as settled (REQ-1.5). Call sites: Landing_Page mount effect, and `Preloader` (any route, same promise). When `/dashboard` exists, its prefetch is added here.

### `lib/preloaderMachine.ts`

```ts
export type PreloaderPhase = "turnOn" | "loading" | "ctaReady" | "activating" | "done";
export interface PreloaderState { phase: PreloaderPhase; progress: number; minDurationElapsed: boolean; timeoutElapsed: boolean }
export type PreloaderEvent =
  | { type: "MIN_DURATION_ELAPSED" }
  | { type: "LOADER_PROGRESS"; settled: number; total: number }
  | { type: "TIMEOUT_ELAPSED" }
  | { type: "CTA_ACTIVATED" }
  | { type: "AUDIO_UNLOCKED" };
export function initialPreloaderState(skipTurnOn: boolean): PreloaderState;
export function preloaderReducer(state: PreloaderState, event: PreloaderEvent): PreloaderState;
export function computeProgress(settled: number, total: number): number;
export function isCtaVisible(state: PreloaderState): boolean;
```

`Preloader` always calls `initialPreloaderState(true)`: phase `loading`, `progress` 0, `minDurationElapsed` true. The `turnOn` phase and `MIN_DURATION_ELAPSED` stay in the reducer and its tests but nothing dispatches `MIN_DURATION_ELAPSED` any more. The 9 s minimum is enforced by the counter model, not by this flag. `LOADER_PROGRESS` moves `loading` to `ctaReady` when `progress === 100`. `TIMEOUT_ELAPSED` moves `loading` to `ctaReady` regardless of progress. `isCtaVisible` is not called by the component.

### `lib/audioEngine.ts` (Preloader-relevant surface)

```ts
class AudioEngine {
  unlock(): Promise<void>;                          // Landing_Click; never throws
  playLayer(id: string): void;                      // "preloaderMusic" on Preloader mount
  stopLayer(id: string): void;                      // 60 ms fade; clears the wanted flag
  playOneShot(id: string, maxDbAboveAmbient?: number): void;
  activateFromCta(): Promise<void>;                 // unlock, stopStaticHiss, stopLayer("preloaderMusic"), crtClick, warmHum
}
export function getSharedAudioEngine(): AudioEngine; // one instance per page load
export function clampOneShotGain(ambientGain: number, requestedGain: number, maxDb: number): number;
```

A missing buffer, an unavailable `AudioContext`, or a rejected `resume()` leaves the engine silent and never surfaces an error (REQ-5.8, REQ-5.9).

### `lib/visitStorage.ts`

`hasActivatedCta()` and `markCtaActivated()` are the flags in use. `hasPlayedTurnOn()` and `markTurnOnPlayed()` remain but nothing in the active flow sets the turn-on flag. Storage calls are wrapped in `try/catch` with an in-memory fallback.

### Components

- **`Preloader.tsx`**: props `{ onEnterDashboard?, onPhaseChange? }`. Reads the route and the shared engine in `useState` initializers. Owns `useReducer(preloaderReducer)` and `useReducer(phaseReducer)`. Contains the music effect, the counter and cap effect, `handleActivate`, and the auto-cut effect. Renders `DashboardShell` or `LoadingScreen`.
- **`LoadingScreen.tsx`**: props `{ progress: number }`. Clamps and rounds for display, renders `{value}%` with `role="progressbar"` and `aria-valuenow`, and one Subtitle chosen by `currentMessageIndex`. A `setTimeout` chain advances to each rotation boundary and only changes text.
- **`PreloaderRoot.tsx`**: renders `Preloader` and swaps the `phase-*` class on `document.documentElement` through `onPhaseChange`.

### Rotating message logic

```ts
export function currentMessageIndex(elapsedMs: number, intervalMs: number, messageCount: number): number;
// floor(elapsedMs / intervalMs) % messageCount
```

## Data Models

```ts
// config/opening.config.ts (Preloader slice)
export const preloaderConfig = {
  timeoutMs: 45000,                 // Safety_Cap (REQ-6.2)
  loadingMinDurationMs: 9000,       // climb duration (REQ-2.3)
  holdPercent: 95,                  // Hold_Value (REQ-2.3, 2.4)
  loadPacing: { minSegments: 7, maxSegments: 11, minWeight: 0.25, maxWeight: 1.75 },
  finishDurationMs: 500,            // Finish_Ramp (REQ-2.5)
  messageRotationIntervalMs: 3000,  // REQ-L.3
  rotatingMessages: [ /* three Subtitles, REQ-L.2 */ ],
  reducedMotionFadeMs: 400,
  calmModeStorageKey: "calmMode",
  maxFlashesPerSecond: 3,
  oneShotMaxDbAboveAmbient: 6,      // REQ-5.6
  // minTurnOnDurationMs, turnOnStagesMs, ctaEntranceMs: still defined, unused by the Preloader
} as const;
```

```ts
// Audio (audioConfig.layers, openingAssets.audio)
preloaderMusic: { loop: true, gain: 0.3 }   // /audio/preloader-music.mp3 in both format slots
```

There is no persisted data beyond the `sessionStorage` flag `preloader:ctaActivated`. The CTA label and `Cta` settings are no longer used by the Preloader.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system, essentially a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Numbering is kept from the earlier design where a property is still valid. Removed properties keep their number and are listed as removed so that references in tasks.md and commit messages stay stable. New properties continue from 16.

### Property 1: Progress mapping is a valid percentage

For all non-negative integers `settled` and positive integers `total` with `settled <= total`, `computeProgress(settled, total)` returns an integer in `[0, 100]` equal to `round((settled / total) * 100)`, and `computeProgress(0, 0)` returns `100`. The Preloader relies on this for `settled = percent, total = 100`.

**Validates: Requirements 2.1**

### Property 2: Failed assets still settle and loading continues

For any manifest of `N` assets and any subset marked to fail, `loadAssets` resolves with exactly `N` results, each `ok: true` or `ok: false`, `onSettle` fires exactly `N` times with a strictly increasing `settled` count ending at `N`, and no failure stops the remaining assets from loading.

**Validates: Requirements 1.5**

### Property 3: Dashboard entry happens only at 100% or at the cap

For all sequences of `LOADER_PROGRESS`, `TIMEOUT_ELAPSED` events applied to `initialPreloaderState(true)`, the phase is `ctaReady` if and only if some `LOADER_PROGRESS` event computed progress 100 or a `TIMEOUT_ELAPSED` event occurred. It is `loading` for every other sequence.

**Validates: Requirements 4.1, 6.1**

### Property 4: Removed (turn-on hold)

Removed with the turn-on sequence (old REQ-3.2, 3.3). The minimum 9 s on screen is now covered by Property 16.

### Property 5: Removed (turn-on once per Visit)

Removed with the turn-on sequence (old REQ-3.4). Once-per-Visit entry is covered by Property 14.

### Property 6: Removed (turn-on flash budget)

Removed. The Loading_Screen has no animated luminance, so there is no timeline to check. `lib/flashSafety.ts` remains in the repo but the Preloader does not use it. REQ-34 for the Preloader is covered by the steady-background example test.

### Property 7: Opening_Timer never starts before Dashboard_Entry

For all mount routes and all sequences of events other than `ACTIVATE_CTA` applied to the dashboard phase machine, the Opening_Timer remains stopped at its initial value. Only a sequence containing `ACTIVATE_CTA` starts it.

**Validates: Requirements 4.4, Mount routes 6**

### Property 8: Dashboard_Entry transitions phase and starts the timer exactly once

For any state of the Preloader, dispatching `ACTIVATE_CTA` moves the phase machine out of `preloader` into `warm` and starts the Opening_Timer. Dispatching it a second time has no further effect.

**Validates: Requirements 4.3**

### Property 9: One-shot gain never exceeds the configured headroom

For all non-negative `ambientGain` values and requested gains, `clampOneShotGain(ambientGain, requestedGain, 6)` is at most `ambientGain * 10^(6/20)`, and equals `requestedGain` whenever that is already within the bound.

**Validates: Requirements 5.6**

### Property 10: A missing music layer never throws and never plays

For any set of layers (including `preloaderMusic`) marked failed-to-load, or an engine whose `AudioContext` is unavailable, `playLayer(id)` and `stopLayer(id)` do not throw, and a failed layer never starts a source. For a loaded layer, `playLayer` starts exactly one source until `stopLayer` is called.

**Validates: Requirements 5.8, 5.9, 6.3**

### Property 11: Orientation and resize events never mutate phase or progress

For any sequence of simulated `resize` and `orientationchange` events dispatched while the Preloader is in any phase, `PreloaderState.phase` and `PreloaderState.progress` after the sequence equal their values before it.

**Validates: Requirements 7.4**

### Property 12: Rotating message index is a pure function of elapsed time

For all non-negative `elapsedMs`, positive `intervalMs` and `messageCount >= 1`, `currentMessageIndex(elapsedMs, intervalMs, messageCount)` equals `floor(elapsedMs / intervalMs) % messageCount` and lies in `[0, messageCount - 1]`.

**Validates: Requirements L.1**

### Property 13: Reduced_Motion_Mode swaps text without transitions

For every Preloader element that changes over time (Counter, Subtitle), the Reduced_Motion_Mode variant defines no animation and no transition. For all Counter values `v` in `[0, 100]`, the rendered text is `v%` in both modes.

**Validates: Requirements 2.10, L.4, 35.3**

### Property 14: Mount route depends only on CTA activation

For all combinations of `turnOnPlayed` and `ctaActivated`, `resolveMountRoute` returns `"dashboard"` if and only if `ctaActivated` is `true`. Every other combination returns a route that shows the Loading_Screen (`"turnOn"` or `"loading"`), and `LandingGate` shows the Landing_Page whenever `hasActivatedCta()` is `false`.

**Validates: Requirements Mount routes 1, 3, 4**

### Property 15: Removed (hiss after jingle)

Removed with the Jingle-then-Static_Hiss design (old REQ-5.1, 5.2, 5.4). The music lifecycle is covered by Property 10 and by the example tests for stopping the music at Dashboard_Entry.

### Property 16: The counter never reaches 100 early or without readiness

For all `elapsedMs` in `[0, 120000]` and all `readyAtMs` that are `null` or in `[0, 120000]`, with `cfg = { 9000, 95, 500 }`: if `elapsedMs < 9000` then `loadProgressAt < 100`. If `readyAtMs` is `null` then `loadProgressAt <= 95`. If `loadProgressAt >= 100` then `elapsedMs >= 9000` and `readyAtMs` is not `null`.

**Validates: Requirements 2.3, 2.4**

### Property 17: The counter is monotonic and bounded

For all non-decreasing sequences of `elapsedMs` and any ready time (where readiness is only reported from `readyAtMs` onward), every `loadProgressAt` value is in `[0, 100]` and is at least the previous value.

**Validates: Requirements 2.1, 2.6**

### Property 18: Random knots are strictly increasing and end at the Hold_Value

For all seeds of the random source, `createLoadKnots` returns knots whose first element is `{ t: 0, p: 0 }` and whose last element is `{ t: 9000, p: 95 }`, with strictly increasing `t` and strictly increasing `p`. The number of segments is in `[7, 11]`. With those knots and `readyAtMs = null`, `loadProgressAt` is monotonic over `t` in `[0, 9000]`, never exceeds 95, equals 95 at 9000, and `loadProgressAt(8999, 0)` is below 100.

**Validates: Requirements 2.2, 2.3**

### Property 19: The Finish_Ramp runs from 95 to 100 after both conditions hold

For all `readyAtMs >= 0`, with `finishStart = max(9000, readyAtMs)`: `loadProgressAt(t, readyAtMs) = 95` for `t` in `[9000, finishStart]`, increases linearly to 100 at `finishStart + 500`, and equals 100 for every later `t`. In the case `readyAtMs = 0`, the value is 0 at `t = 0`, 95 at `t = 9000`, and 100 at `t = 9500`.

**Validates: Requirements 2.4, 2.5**

## Error Handling

- **Asset fetch failure (REQ-1.5):** `loadAssets` never rejects on one failed asset. Each fetch resolves to `{ ok: false }`, so `startDashboardLoad()` always resolves and the Counter can finish. A missing audio layer is silent. A missing texture falls back to a flat colour.
- **Dashboard never ready (REQ-6.1):** the 45 s Safety_Cap dispatches `TIMEOUT_ELAPSED`, which cuts to the dashboard with whatever loaded. The Counter shows the last value it reached.
- **Asset arrives after the cap (REQ-6.4):** `assetLoader` keeps running and fills its cache. The dashboard reads from the cache, so nothing restarts.
- **Preloader_Music missing, undecodable or blocked (REQ-5.8):** `buffer` stays `null`, `startSource` returns, the Loading_Screen runs without sound and no error is shown.
- **AudioContext unavailable or `resume()` rejected (REQ-5.9):** `unlock()` catches and sets `enabled = false`. Every engine method then returns early. No component checks audio availability.
- **Late decode after the cut:** `stopLayer` clears the `wanted` flag, so a decode that finishes later does not start the music.
- **Background image or font late:** both are fetched on the Landing_Page. If they are still loading at the click, the browser swaps them in when ready. The red `--preloader-bg` colour is already set, so the screen is never white.
- **`sessionStorage` unavailable:** `visitStorage` falls back to an in-memory flag. A hard reload in that case replays the opening once more.
- **`matchMedia` unavailable:** treated as no reduced motion. Calm mode remains available.

## Testing Strategy

Property-based testing applies to the pure logic: `loadProgress`, `computeProgress`, `currentMessageIndex`, `clampOneShotGain`, the reducers and `resolveMountRoute`. It does not apply to rendering, CSS or Web Audio wiring, which use example tests with mocks.

**Property tests** use `fast-check` with at least 100 runs per property (the counter tests use 100 to 200). Each test has a comment `Feature: preloader, Property N: <text>` above it.

| Property | Test file |
|---|---|
| 1 | `lib/__tests__/computeProgress.property.test.ts` |
| 2 | asset loader property test with a mocked `fetch` |
| 3, 11 | reducer sequence tests with `fc.array(fc.constantFrom(...events))` |
| 7, 8 | phase machine sequence tests |
| 9 | `lib/__tests__/clampOneShotGain.property.test.ts` |
| 10 | mocked `AudioContext` and buffer outcomes |
| 12 | message rotation property test |
| 13 | rendered text for generated values, plus a CSS rule check |
| 14 | `resolveMountRoute` over the four flag combinations (`fc.record` of booleans) |
| 16, 17, 18, 19 | `lib/__tests__/loadProgress.property.test.ts` |

`loadProgress.property.test.ts` maps to the new properties as follows. The first test ("never reaches 100 before the minimum duration, or while the dashboard is not ready") is Property 16. The second ("never decreases over time and stays within 0 to 100") is Property 17. The fourth ("random knots are monotonic, start at 0 and end at the minimum duration and holdPercent", using a seeded LCG for `rand`) is Property 18. The third test ("hits 95 at the minimum duration and 100 shortly after when the dashboard is already ready") is an example check of Property 19 with `readyAtMs = 0`. Property 19 for general `readyAtMs` has no generated test yet. See tasks.md.

Test files for removed properties that still exist in `lib/__tests__/` (`ctaVisibility`, `timerNotStarted`, `turnOnHold`, `turnOnOncePerVisit`) exercise code that is kept in the repo. They stay green but no longer describe Preloader behaviour, and they can be deleted when the unused code is removed.

**Example and integration tests** (Vitest and React Testing Library, fake timers):

- Landing_Click: `unlock()` is called inside the click handler and `PreloaderRoot` mounts in the same update with no intermediate state.
- Mount routes: first Visit shows the Landing_Page. A reload with the CTA flag unset shows it again. A reload with the flag set renders `DashboardShell`, plays no music and starts no timer.
- Music lifecycle: `playLayer("preloaderMusic")` runs on Preloader mount, and `stopLayer("preloaderMusic")` runs before `playOneShot("crtClick")` and `playLayer("warmHum")` at Dashboard_Entry.
- Cut at 100%: with `startDashboardLoad` resolved immediately, the Loading_Screen shows 95% at 9 s and the dashboard at about 9.5 s. With it never resolving, the Counter holds at 95% until 45 s and then the cut happens (REQ-6.1, with the Finish_Ramp gap noted below).
- Cap origin: a Preloader mounted 10 s after the Landing_Page cuts at 45 s after its own mount.
- `LoadingScreen`: the Counter uses tabular figures, the Subtitle never changes the column height, text swaps with no transition when reduced motion is on, and the background has no `animation` property.
- Contrast check: `--preloader-fg` on `--preloader-bg` is at least 4.5:1.
- Build-time check: `scripts/check-asset-budget.ts` asserts the 8 MB, 3 MB and 1 MB budgets.

## Open Items

- **Safety_Cap and Finish_Ramp (REQ-6.1):** the requirement says the Preloader runs the Finish_Ramp and then enters the dashboard. `Preloader.tsx` instead cuts immediately on `TIMEOUT_ELAPSED`. Either change the code so the cap sets `readyAt` to the current elapsed time and lets the ramp finish, or relax REQ-6.1. This design documents the code as built.
- **`/dashboard` route:** the auto-cut renders `DashboardShell` in place (REQ-4.5). A TODO marks the place where navigation goes once the route exists.
- **Unused code:** `TurnOnSequence.tsx`, `lib/flashSafety.ts`, the `.turnon-*` CSS, the `turnOn` reducer phase, the turn-on and CTA config values, and `startStaticHiss` remain in the repo. They can be removed in a cleanup task.
- **Preloader_Music licence:** the source and licence of `preloader-music.mp3` must be recorded in credits.
