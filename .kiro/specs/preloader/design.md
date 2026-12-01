# Design Document

## Overview

The Preloader follows the Landing_Page (specified separately, REQ-49 to REQ-55). The Landing_Click is the gesture that creates and unlocks the shared `AudioEngine`, and asset loading has already started when the Landing_Page mounted. The Preloader then runs a CRT-television turn-on animation, plays the Jingle once and then the looping Static_Hiss, shows honest progress on a steady red Loading_Screen, and hands control to the visitor through a single CTA. Activating the CTA stops the Jingle (if still playing) and the hiss, plays a CRT click, and moves the `State_Machine` out of the `preloader` phase into `warm`, starting the 120 s Opening_Timer. The CTA does not unlock audio; the Landing_Click already did.

Design goals, in priority order:

1. **Never lie about progress.** The Progress_Value is always `settled / total`, never a time-based fake.
2. **Never trap the visitor.** A 15 s timeout, counted from Preloader_Appearance, guarantees the CTA appears even on a slow connection.
3. **Play exactly once per Visit.** `sessionStorage` tracks whether the turn-on has already played; a same-Visit reload after the CTA skips straight to the dashboard, and a reload before the CTA shows the Landing_Page again (a fresh click is needed to unlock audio).
4. **Stay safe.** No more than 3 flashes per second, no saturated red flash, full Reduced_Motion_Mode alternative for every animation.
5. **Keep the budget.** Preload set ≤ 8 MB total (audio ≤ 3 MB, globe texture ≤ 1 MB); nothing post-opening loads here.

This spec covers REQ-1 through REQ-7, the mount routes, the loading messages, plus the cross-cutting REQ-34 (flash safety) and REQ-35 (reduced motion) as they apply to the Preloader. The Landing_Page itself is out of scope; this design only defines the hand-off from it (mount route, shared `AudioEngine`, loader start).

## Architecture

```
app/page.tsx                                (calls resolveMountRoute, mounts one of three routes)
 ├─ Landing_Page                            (separate spec; on mount starts assetLoader; on click creates + unlocks AudioEngine)
 ├─ components/preloader/Preloader.tsx      (receives shared AudioEngine + loader handle; starts timeout and Jingle on mount)
 │   ├─ components/preloader/TurnOnSequence.tsx   (black → line → expand → static → stabilise)
 │   ├─ components/preloader/LoadingScreen.tsx    (red screen, Progress_Value, messages)
 │   └─ components/preloader/Cta.tsx               (button, focus management)
 └─ restored beige dashboard                (reload after CTA; loader runs in background)

lib/preloaderMachine.ts     state machine: idle → turnOn → loading → ctaReady → activating → done
lib/assetLoader.ts          fetches Opening_Assets, reports settled/total; started by Landing_Page (or dashboard route); shared handle with getSnapshot/subscribe
lib/audioEngine.ts          Web Audio API wrapper, one GainNode per layer (jingle, static hiss, click, warm hum...); created + unlocked in the Landing_Click
lib/visitStorage.ts         sessionStorage helpers, markers, and resolveMountRoute()

config/opening.config.ts    minTurnOnDurationMs, timeoutMs, messages[], rotationIntervalMs, flash timing
content/settings.json       CTA label, content-warning text
```

**Why a dedicated `preloaderMachine` separate from the dashboard's phase machine:** the steering rule says "a small reducer or XState machine owns phase and timer." The Preloader's internal phase (`turnOn` → `loading` → `ctaReady` → `activating`) is a sub-machine that only exists to decide when to show the CTA; it hands off to the dashboard's phase machine (`preloader` → `warm` → `dark` → `glitch` → `recovery`) via a single `ACTIVATE_CTA` transition. Keeping them separate avoids a single reducer that mixes "is the CTA visible" concerns with "which of the four 30 s phases are we in."

### Mount routes (REQ-3.7, Mount routes 1-6)

`app/page.tsx` calls `resolveMountRoute()` (in `lib/visitStorage.ts`) synchronously on mount, before first paint, and mounts exactly one of three routes:

- **`landing`:** first Visit, and also a reload in the same Visit before the CTA was activated. The browser needs a fresh click to unlock audio, so the Landing_Page is shown again. The Landing_Page starts `assetLoader` on mount (REQ-1.1) and, on the Landing_Click, creates and unlocks the `AudioEngine` and mounts the Preloader, passing the same engine instance and the loader handle.
- **`preloader`:** reached only from the Landing_Click, never from page load. It is a client-side transition, so `resolveMountRoute()` never returns it.
- **`dashboard`:** same Visit, CTA already activated (reload). Render the restored beige dashboard immediately while `assetLoader` runs in the background (Mount routes 5). The Opening_Timer is neither resumed nor restarted, so the dashboard stays in its calm beige end state with the timer stopped. No `AudioEngine` is created because no gesture has happened, so sound stays off until the visitor interacts with the page or uses the Sound control.

The Opening_Timer stays stopped on every route until `CTA_ACTIVATED`.

If the turn-on already played in this Visit (a reload before the CTA, then a new Landing_Click), the Preloader skips `TurnOnSequence` and starts in `loading` (REQ-3.4). `initialPreloaderState(skipTurnOn, initialProgress)` then sets `minDurationElapsed = true`, since there is no turn-on to hold.

The Preloader starts its 15 s timeout and the Jingle when it mounts (Preloader_Appearance), not when the Landing_Page mounted. Assets may already be partly or fully loaded at that moment, so the Preloader reads the loader's current snapshot to seed `progress`.

```mermaid
stateDiagram-v2
    [*] --> ResolveRoute
    ResolveRoute --> Landing: first visit, or reload before CTA activated
    ResolveRoute --> Dashboard: CTA already activated
    Landing --> Preloader: Landing_Click (engine created + unlocked, loader already running)
    Preloader --> Dashboard: CTA activated, timer started
    state Preloader {
        [*] --> TurnOn: turn-on not yet played
        [*] --> Loading: turn-on already played
        TurnOn --> Loading: min duration elapsed AND progress < 100
        TurnOn --> CtaReady: min duration elapsed AND progress = 100
        Loading --> CtaReady: progress=100% AND minDuration elapsed
        Loading --> CtaReady: timeout elapsed (REQ-6.1)
        CtaReady --> Activating: visitor activates CTA
    }
```

### State machine detail

```mermaid
stateDiagram-v2
    direction LR
    idle --> turnOn: mount (first visit)
    idle --> loading: mount (turn-on already played)
    turnOn --> loading: MIN_DURATION_ELAPSED [progress < 100]
    turnOn --> ctaReady: MIN_DURATION_ELAPSED [progress = 100]
    loading --> ctaReady: PROGRESS_100 [minDurationElapsed]
    loading --> ctaReady: TIMEOUT_ELAPSED
    ctaReady --> activating: CTA_ACTIVATED
    activating --> done: AUDIO_UNLOCKED
```

When assets finish loading during the turn-on (progress is already 100 when `MIN_DURATION_ELAPSED` fires), the reducer goes directly from `turnOn` to `ctaReady`. It never passes through `loading` to wait for something that has already happened, so the CTA never waits for the 15 s timeout. `LOADER_PROGRESS` events received during `turnOn` still update `progress`.

Transition guards live in `lib/preloaderMachine.ts` as pure predicate functions so they are unit- and property-testable without mounting React.

## Components and Interfaces

### `lib/preloaderMachine.ts`

```ts
export type PreloaderPhase = "turnOn" | "loading" | "ctaReady" | "activating" | "done";

export interface PreloaderState {
  phase: PreloaderPhase;
  progress: number;        // 0-100, integer
  minDurationElapsed: boolean;
  timeoutElapsed: boolean;
}

export type PreloaderEvent =
  | { type: "MIN_DURATION_ELAPSED" }
  | { type: "LOADER_PROGRESS"; settled: number; total: number }
  | { type: "TIMEOUT_ELAPSED" }
  | { type: "CTA_ACTIVATED" }
  | { type: "AUDIO_UNLOCKED" };

// initialProgress comes from the loader snapshot at Preloader_Appearance (loading began on the Landing_Page).
// skipTurnOn = true starts in "loading" with minDurationElapsed = true.
export function initialPreloaderState(skipTurnOn: boolean, initialProgress: number): PreloaderState;
export function preloaderReducer(state: PreloaderState, event: PreloaderEvent): PreloaderState;

// Pure helpers, independently testable:
export function computeProgress(settled: number, total: number): number;     // REQ-2.2
export function isCtaVisible(state: PreloaderState): boolean;                 // REQ-4.1, REQ-6.1
```

`computeProgress` is `Math.round((settled / total) * 100)` clamped to `[0, 100]`, with `total === 0` treated as `100` (nothing to load). `isCtaVisible` is `(state.progress === 100 && state.minDurationElapsed) || state.timeoutElapsed`.

### `lib/assetLoader.ts`

```ts
export interface AssetManifestEntry { url: string; category: "font" | "texture" | "audio" | "data" | "geometry"; }
export interface LoadResult { url: string; ok: boolean; }

export function buildManifest(): AssetManifestEntry[];     // excludes post-opening assets, REQ-1.4; includes the Jingle
export function loadAssets(
  manifest: AssetManifestEntry[],
  onSettle: (settled: number, total: number) => void
): Promise<LoadResult[]>;

// Started once by the Landing_Page on mount (REQ-1.1) or by the dashboard route on reload (Mount routes 5).
// Idempotent: a second call returns the same handle. The Preloader subscribes; it never starts loading.
export interface LoaderHandle {
  getSnapshot(): { settled: number; total: number };
  subscribe(listener: (settled: number, total: number) => void): () => void;
}
export function startOpeningLoad(): LoaderHandle;
```

Each asset fetch is wrapped so a rejection resolves to `{ ok: false }` rather than rejecting the `Promise.all` — this is what lets REQ-1.6 ("count failed files as settled, keep going") hold. `onSettle` fires after every individual settle (success or failure), feeding `LOADER_PROGRESS` to the reducer.

### `lib/audioEngine.ts`

```ts
export interface AudioLayer { id: string; gainNode: GainNode; buffer: AudioBuffer | null; loop: boolean; }

// Layer ids: "jingle" (one-shot), "staticHiss" (loop), "crtClick" (one-shot), "warmHum" (loop), ...
export class AudioEngine {
  static create(): AudioEngine;                 // called in the Landing_Click; never throws, returns a no-op engine on failure (REQ-6.4)
  unlock(): Promise<void>;                     // called inside the Landing_Click handler (REQ-7.5); the CTA does not call it
  attachBuffers(buffers: Record<string, AudioBuffer | null>): void;  // decoded from preloaded files; missing = null
  playJingle(): void;                           // REQ-5.1; on natural end, calls startStaticHiss(); on missing buffer, calls startStaticHiss() immediately
  startStaticHiss(): void;                      // REQ-5.2; looping layer, no-op if already playing, if cancelled, or if buffer missing
  stopPreloaderAudio(): void;                   // REQ-5.4; stops Jingle and hiss and cancels any pending hiss start
  playLayer(id: string): void;                  // no-op + no throw if buffer missing, REQ-6.3
  stopLayer(id: string): void;
  crossfade(fromId: string, toId: string, durationMs: number): void;
  setAmbientGain(id: string, gain: number): void;
  playOneShot(id: string, maxDbAboveAmbient: number): void;   // clamps gain, REQ-5.7
}

export function clampOneShotGain(ambientGain: number, requestedGain: number, maxDb: number): number;
```

`clampOneShotGain` is the pure function behind REQ-5.7: `min(requestedGain, ambientGain * 10^(maxDb/20))`. Pulling it out as a pure function (rather than inline in `playOneShot`) is what makes it property-testable without a real `AudioContext`.

**Engine lifecycle:** one `AudioEngine` instance exists per page load. The Landing_Page creates it with `AudioEngine.create()` and calls `unlock()` inside the Landing_Click handler (same tick as the tap on touch devices, REQ-7.5). The instance is passed to the Preloader as a prop and then to the dashboard, so the Preloader never creates or unlocks a context. The Web Audio graph (one GainNode per layer) is therefore live from the Preloader's first frame, and the pre-click `HTMLAudioElement` workaround is no longer needed.

**Jingle then hiss (REQ-5.1, 5.2):** on Preloader_Appearance the Preloader calls `playJingle()`. The Jingle is a non-looping `AudioBufferSourceNode`; its `onended` starts the looping `staticHiss` layer, which runs until CTA activation, including while loading is still in progress. `stopPreloaderAudio()` sets a cancelled flag before stopping the Jingle, so the Jingle's `onended` cannot start the hiss after the CTA. If the Jingle buffer failed to load, `playJingle()` skips it and starts the hiss immediately. If the hiss buffer failed to load, the hiss is skipped. Neither case surfaces an error (REQ-5.9).

**CTA activation (REQ-5.3 to 5.6):** the handler calls `stopPreloaderAudio()`, then `playOneShot("crtClick", 6)`, then starts the warm layer, with no `unlock()` call.

Any `play()` or `resume()` rejection is caught and swallowed; the engine exposes no error to the UI (REQ-6.4). If `new AudioContext()` throws or is unavailable, `create()` returns a no-op implementation behind the same interface, so callers never branch on audio availability. After a same-Visit reload to the dashboard, no engine exists until a gesture occurs, so sound stays off until the visitor interacts with the page or uses the Sound control.

### `lib/visitStorage.ts`

```ts
export function hasPlayedTurnOn(): boolean;
export function markTurnOnPlayed(): void;
export function hasActivatedCta(): boolean;
export function markCtaActivated(): void;

export type MountRoute = "landing" | "preloader" | "dashboard";
// Pure decision from the two flags; only "landing" or "dashboard" can result from a page load.
export function resolveMountRoute(flags: { turnOnPlayed: boolean; ctaActivated: boolean }): "landing" | "dashboard";
```

Backed by `sessionStorage` under two keys (`preloader:turnOnPlayed`, `preloader:ctaActivated`), scoped to the tab/Visit per REQ semantics. `resolveMountRoute` returns `"dashboard"` if and only if `ctaActivated` is true, otherwise `"landing"` (the `turnOnPlayed` flag only affects whether the Preloader later skips the turn-on). `"preloader"` is entered only by the Landing_Click.

### Components

- **`Preloader.tsx`**: props `{ engine: AudioEngine; loader: LoaderHandle }`. Reads `hasPlayedTurnOn()` once on mount (`useState` initializer, not an effect, to avoid a flash of the wrong phase), seeds the reducer from `loader.getSnapshot()`, subscribes to the loader, renders the sub-component matching the current `PreloaderPhase`, and owns the `useReducer(preloaderReducer, ...)` instance. On mount (Preloader_Appearance) it starts the `setTimeout` for `timeoutMs` and calls `engine.playJingle()`. It does not start asset loading.
- **`TurnOnSequence.tsx`**: a CSS-keyframe/Framer Motion timeline (black → line → expand → static) gated entirely by `config/opening.config.ts` durations. Under `prefers-reduced-motion` or Calm mode, renders a single CSS fade from black to the Loading_Screen background colour instead (REQ-3.5).
- **`LoadingScreen.tsx`**: renders `Progress_Value` with `font-variant-numeric: tabular-nums`, the fixed content-warning line, and the rotating advice message. Background colour is a CSS custom property (`--preloader-bg`) fixed at a steady, non-pulsing, non-saturated red (validated against WCAG contrast in a build-time check, see Testing Strategy).
- **`Cta.tsx`**: a native `<button>` (free keyboard/touch operability), `autoFocus`-equivalent imperative `.focus()` when it mounts (REQ-4.7), visible `:focus-visible` outline defined once in global CSS so it applies in both palettes, minimum 44×44 CSS px hit target via padding.

### Rotating message logic

```ts
// lib/messageRotation.ts
export function currentMessageIndex(elapsedMs: number, intervalMs: number, messageCount: number): number;
```

Pure function: `Math.floor(elapsedMs / intervalMs) % messageCount`. The component recomputes this from a `requestAnimationFrame`-driven elapsed-time value (or, under Reduced_Motion_Mode, a plain `setInterval` that swaps text with no CSS transition — REQ-L.4).

## Data Models

```ts
// config/opening.config.ts (relevant slice)
export const preloaderConfig = {
  minTurnOnDurationMs: 2500,       // REQ-3.2
  timeoutMs: 15000,                // REQ-6.1, counted from Preloader_Appearance
  messageRotationIntervalMs: 4000, // REQ-L.3
  rotatingMessages: [
    "Wear earphones for the best experience.",
    "Turn your volume up.",
  ],
  fixedWarningMessage: "Contains flickering lights, flashing images and sudden sounds.",
  maxFlashesPerSecond: 3,          // REQ-34 / REQ-3.6
  oneShotMaxDbAboveAmbient: 6,     // REQ-5.7
} as const;
```

```ts
// content/settings.json (relevant slice)
{
  "cta": { "label": "Open Monitor" }
}
```

The CTA label is read from `content/settings.json` rather than hardcoded (REQ-4.3), and its value is "Open Monitor". This resolves the Open Item in requirements.md about the wording ("Open Monitor" vs "Turn on Monitor"). The component still treats the label as an opaque string from settings.

```ts
// Asset manifest entry shape (lib/assetLoader.ts)
interface AssetManifestEntry {
  url: string;
  category: "font" | "texture" | "audio" | "data" | "geometry";
  bytesBudget?: number; // optional, used by the build-time budget check only
}
```

`PreloaderState` and `AudioLayer` are as defined in Components and Interfaces above; there is no persisted data model beyond the two `sessionStorage` boolean flags in `visitStorage.ts`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Progress is always a valid, correctly computed percentage

For all non-negative integers `settled` and positive integers `total` with `settled <= total`, `computeProgress(settled, total)` returns an integer in `[0, 100]` equal to `round((settled / total) * 100)`, and `computeProgress(0, 0)` returns `100`.

**Validates: Requirements 2.1, 2.2**

### Property 2: Failed assets still settle and loading continues

For any manifest of `N` assets and any subset marked to fail, `loadAssets` resolves with exactly `N` results, every result is either `{ ok: true }` or `{ ok: false }`, the `onSettle` callback fires exactly `N` times with a strictly increasing `settled` count ending at `N`, and no single failure stops the remaining assets from loading.

**Validates: Requirements 1.6**

### Property 3: CTA visibility is exactly the timeout-or-complete decision

For all `PreloaderState` values (random `progress` in `[0,100]`, random `minDurationElapsed` and `timeoutElapsed` booleans), `isCtaVisible(state)` returns `true` if and only if `(progress === 100 && minDurationElapsed) || timeoutElapsed`, and the CTA stays hidden for every other combination.

**Validates: Requirements 1.3, 4.1, 6.1**

### Property 4: Turn-on hold respects the minimum duration

For any loading-finished time `t_load` and configured `minTurnOnDurationMs`, with times measured from Preloader_Appearance and no timeout intervening, `minDurationElapsed` becomes `true` at exactly `minTurnOnDurationMs` (independent of `t_load`), and the reducer first reaches `ctaReady` at exactly `max(t_load, minTurnOnDurationMs)`. When `progress` is already 100 when `MIN_DURATION_ELAPSED` fires, the reducer moves directly from `turnOn` to `ctaReady` (never to `loading`).

**Validates: Requirements 3.2, 3.3**

### Property 5: Turn-on plays at most once per Visit

For any sequence of `N` Preloader mounts (each following a Landing_Click) within the same simulated `sessionStorage` (`N >= 1`), the `TurnOnSequence` is selected for rendering on at most one of those mounts; every mount after the first that calls `markTurnOnPlayed()` starts in the `loading` phase with `minDurationElapsed === true`.

**Validates: Requirements 3.4**

### Property 6: No animation timeline exceeds the flash-safety budget

For any animation timeline generated from `preloaderConfig` timing values (turn-on, static, and any other Preloader animation that toggles luminance), every sliding 1-second window contains no more than `maxFlashesPerSecond` (3) discrete flashes.

**Validates: Requirements 3.6, 34.1**

### Property 7: Opening_Timer never starts before CTA activation

For all mount routes (`landing`, `preloader`, `dashboard`) and all sequences of non-`CTA_ACTIVATED` events applied to the preloader/dashboard machine (Landing_Click, progress updates, timeouts, resize, orientation changes, in any order and quantity), the Opening_Timer remains stopped at its initial value; only a sequence containing `CTA_ACTIVATED` starts it, and it starts exactly once.

**Validates: Requirements 4.2, 4.6, Mount routes 6**

### Property 8: CTA activation transitions phase and starts the timer exactly once

For any `PreloaderState` in phase `ctaReady`, dispatching `CTA_ACTIVATED` moves the combined state machine out of the `preloader` phase into `warm` and starts the Opening_Timer; dispatching it a second time has no further effect (the timer does not restart or double-advance).

**Validates: Requirements 4.6**

### Property 9: One-shot gain never exceeds the configured headroom

For all non-negative `ambientGain` values and all requested one-shot gains, `clampOneShotGain(ambientGain, requestedGain, 6)` returns a value `<= ambientGain * 10^(6/20)`, and returns `requestedGain` unchanged whenever `requestedGain` is already within that bound.

**Validates: Requirements 5.7**

### Property 10: Missing audio layers never throw and never play

For any set of layers (including `jingle` and `staticHiss`) marked as failed-to-load, calling `playLayer(id)`, `playJingle()` or `startStaticHiss()` for a failed layer is a no-op that does not throw, while calling it for a successfully loaded layer plays that layer; the set of layers actually played equals exactly the set that loaded successfully.

**Validates: Requirements 5.9, 6.3**

### Property 11: Orientation/resize events never mutate phase or progress

For any sequence of simulated `resize`/`orientationchange` events dispatched while the Preloader is in any phase, the `PreloaderState.phase` and `PreloaderState.progress` immediately after the sequence equal their values immediately before it.

**Validates: Requirements 7.4**

### Property 12: Rotating message index is a pure function of elapsed time

For all non-negative `elapsedMs`, positive `intervalMs`, and `messageCount >= 1`, `currentMessageIndex(elapsedMs, intervalMs, messageCount)` equals `floor(elapsedMs / intervalMs) % messageCount`, and is therefore always in `[0, messageCount - 1]`. This covers the rotating loading-message behaviour in the "Loading messages" section of requirements.md.

**Validates: Requirements L.1**

### Property 13: Every phase has a defined Reduced_Motion_Mode alternative

For every `PreloaderPhase` that has an associated animation (`turnOn`, `loading` message rotation, `ctaReady` entrance), the Reduced_Motion_Mode variant lookup returns a defined non-animated or fade alternative — no phase's lookup is `undefined`. This also covers the loading-message rule and the cross-cutting reduced-motion rule, REQ-35.

**Validates: Requirements 3.5**, REQ-L.4

### Property 14: Mount route depends only on CTA activation

For all combinations of `turnOnPlayed` and `ctaActivated`, `resolveMountRoute` returns `"dashboard"` if and only if `ctaActivated` is `true`, and `"landing"` otherwise. It never returns `"preloader"`.

**Validates: Requirements 3.7, Mount routes 1, 3, 4**

### Property 15: Hiss plays only after the Jingle ends and never after the CTA

For all event orderings of {Jingle ends, CTA activated} and all combinations of Jingle/hiss buffers loaded or failed, the hiss starts if and only if the hiss buffer loaded and the Jingle ended (or its buffer failed) before the CTA was activated. No audio from the Jingle or hiss layers is active after `stopPreloaderAudio()`, and the hiss never starts after it.

**Validates: Requirements 5.1, 5.2, 5.4, 5.9**

## Error Handling

- **Asset fetch failure (REQ-1.6):** `loadAssets` never rejects on an individual asset failure; each fetch is wrapped in a try/catch (or `.catch`) that resolves to `{ ok: false }`. The overall `Promise.all` always resolves. The failing asset's category determines graceful degradation: a missing audio layer is simply absent from playback (Property 10); a missing texture falls back to a flat colour material; a missing font falls back to the CSS `font-family` stack's next entry.
- **Loading finished during turn-on:** if progress is 100 when the minimum turn-on duration elapses, the machine goes `turnOn` → `ctaReady` directly. The CTA never depends on the timeout in this case.
- **Timeout reached before 100% (REQ-6.1):** the timer starts at Preloader_Appearance, not at Landing_Page mount, so time spent on the landing page does not count. The `TIMEOUT_ELAPSED` event forces `isCtaVisible` to `true` regardless of `progress`. The Loading_Screen keeps displaying whatever `Progress_Value` it last computed — it is not reset or hidden.
- **Late-arriving asset after timeout (REQ-6.5):** `assetLoader` keeps running after the timeout fires; its `onSettle`/final `Promise.all` resolution still updates a shared asset cache (e.g. a module-level map or React context) that the dashboard reads from, so the asset becomes available without remounting the Preloader.
- **Jingle or Static_Hiss file missing or undecodable (REQ-5.9):** the engine skips the missing sound (a missing Jingle starts the hiss immediately) and the visuals keep running. The static *visual* (CSS/WebGL noise) is driven independently of audio.
- **Context still suspended or `resume()` rejected at the Landing_Click (REQ-6.4):** the rejection is caught and logged at most to `console.debug`. The Preloader continues with no sound and no visible error.
- **AudioContext unavailable or throws (REQ-6.4):** `AudioEngine.create()` wraps `new (window.AudioContext || window.webkitAudioContext)()` in a try/catch. On failure it returns an engine with an internal `enabled = false` flag; every public method becomes a no-op. No component checks `enabled` directly. They call the engine normally and get silence.
- **Preloader reached without a loader handle:** not possible by construction, since `startOpeningLoad()` is idempotent and the Landing_Click handler obtains the handle before mounting the Preloader.
- **Reduced_Motion_Mode detection failure:** `window.matchMedia` is read defensively; if `matchMedia` itself is unavailable (very old browser), the code treats it as `false` (full motion) rather than throwing, since Calm mode (an explicit user toggle persisted separately) remains available as the primary accessible path.
- **sessionStorage unavailable (private browsing edge cases in some browsers):** `visitStorage` wraps every `sessionStorage` call in a try/catch; on failure it falls back to an in-memory flag for the lifetime of the page (so within-page re-renders still don't replay the turn-on), accepting that a hard reload in that edge case may replay the sequence once more.

## Testing Strategy

**Unit tests** (Vitest + React Testing Library):
- Mount routing in `app/page.tsx`: first Visit → Landing_Page; reload before CTA → Landing_Page again; reload after CTA → restored beige dashboard with the Opening_Timer neither resumed nor restarted, no `AudioEngine` created, and the loader running in the background (REQ-3.7, Mount routes 1-5). Landing_Click mounts the Preloader with the same engine instance that was unlocked in the click; with turn-on already played it starts in `loading` and skips `TurnOnSequence` (REQ-3.1, 3.4).
- Loader start and timeout origin: with fake timers, the loader starts at Landing_Page mount; a Preloader mounted after 10 s on the landing page shows the CTA at 15 s after its own mount, not 5 s; a loader already at 100% at Preloader mount reaches `ctaReady` at `minTurnOnDurationMs` (REQ-1.1, 6.1).
- Reducer: `MIN_DURATION_ELAPSED` with `progress === 100` yields `ctaReady` directly; with `progress < 100` it yields `loading` (REQ-4.1).
- Jingle then hiss: `playJingle()` on Preloader mount; the hiss starts from the Jingle's `onended` and loops (REQ-5.1, 5.2); a missing Jingle starts the hiss immediately; a rejected `resume()` produces no thrown error and no UI state.
- `TurnOnSequence` plays the five stages in the documented order (REQ-3.1); minimum duration enforced with fake timers (REQ-3.2).
- `LoadingScreen` renders `Progress_Value` with `tabular-nums` styling; fixed warning text always present and never rotated; background colour token is steady (no animation/keyframe applied) (REQ-2.4, 2.5, L.2).
- Contrast check: a small script/test computes the WCAG contrast ratio between the `--preloader-bg` and text colour custom properties and asserts `>= 4.5` (REQ-2.6).
- `Cta`: focus moves to the button on mount when shown (REQ-4.7); label sourced from `content/settings.json` and equal to "Open Monitor" (REQ-4.3); computed style has a visible `outline` on `:focus-visible` in both palettes (REQ-4.5); computed hit-target size `>= 44x44` px (REQ-7.2).
- `AudioEngine` mock-based: `create()` and `unlock()` are called inside the Landing_Click handler, and the CTA handler never calls `unlock()` (REQ-5.1, REQ-7.5); CTA activation calls `stopPreloaderAudio()` (Jingle and hiss), then `playOneShot("crtClick")`, then `playLayer("warmHum")` in that order (REQ-5.4, 5.5, 5.6); a Jingle still playing at CTA activation is stopped and does not start the hiss (REQ-5.4); `create()` failure leaves every method callable with no throw (REQ-6.4).
- `assetLoader.buildManifest()` excludes any fixture post-opening asset and includes one entry per required category (REQ-1.2, 1.4).
- Build-time/CI script asserts the total byte size of files under `public/audio` and `public/textures` referenced by the manifest against the 8 MB / 3 MB / 1 MB budgets (REQ-1.5) — not a runtime test.
- Late-asset-after-timeout integration test: simulate one asset resolving after `TIMEOUT_ELAPSED`, assert the dashboard's asset cache picks it up without the Preloader remounting (REQ-6.5).
- Touch unlock: simulate a `touchend` on the Landing_Page prompt and assert `AudioEngine.unlock()` is invoked within that handler (REQ-7.5).

**Property-based tests** (`fast-check`, since the project is TypeScript/React):
- One `fast-check` test per Correctness Property above, each run with a minimum of 100 iterations.
- Each test file includes a comment tag in the form **Feature: preloader, Property N: <property text>** directly above the test, so the test traces back to this document.
- Properties 1, 9, 12 generate numeric ranges directly (`fc.integer`, `fc.nat`, `fc.float`) against the pure functions `computeProgress`, `clampOneShotGain`, `currentMessageIndex` — no mocking needed since these are pure.
- Properties 2, 10 generate random manifests/layer-sets (`fc.array` of booleans/outcomes) and run against `loadAssets`/`playLayer` with a mocked `fetch`/`AudioBuffer` loader, asserting the settle/no-throw invariants.
- Properties 3, 7, 8, 11 generate random event sequences (`fc.array(fc.constantFrom(...events))`) and run them through `preloaderReducer`, asserting the invariants hold for every reachable state — this is model-based testing of the reducer's full state space.
- Property 4 generates random `(t_load, minDuration)` pairs and asserts `minDurationElapsed` flips at exactly `minDuration` and `ctaReady` is reached at `max(t_load, minDuration)`; Property 5 generates a random Preloader mount count and asserts the sessionStorage-gated turn-on plays at most once; Property 14 enumerates the four flag combinations through `resolveMountRoute` with generated flag records; Property 15 generates orderings of Jingle-ended/CTA-activated events and buffer-failure sets against a mocked engine clock; Property 6 generates random timing configs and checks the sliding-window flash count; Property 13 iterates the fixed, small set of phases (enumerable, not randomly generated) and asserts every lookup is defined.

**Reduced_Motion_Mode / Calm mode coverage:** every unit test file that exercises an animated component is paired with a second assertion (or a `describe.each(["normal", "reduced"])` block) rendering under `prefers-reduced-motion: reduce`, confirming the calm alternative is used instead of the animated one (REQ-3.5, L.4, REQ-35).
