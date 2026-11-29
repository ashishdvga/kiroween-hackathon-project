# Design Document

## Overview

The Preloader is the first thing a visitor sees. It runs a CRT-television turn-on animation while real assets load in the background, shows honest progress on a steady red Loading_Screen, and hands control to the visitor through a single CTA. Activating the CTA is the one user gesture in the whole experience: it must unlock the `AudioContext`, stop the static hiss, play a CRT click, and move the `State_Machine` out of the `preloader` phase into `warm`, starting the 120 s Opening_Timer.

Design goals, in priority order:

1. **Never lie about progress.** The Progress_Value is always `settled / total`, never a time-based fake.
2. **Never trap the visitor.** A 15 s timeout guarantees the CTA appears even on a slow connection.
3. **Play exactly once per Visit.** `sessionStorage` tracks whether the turn-on has already played; a same-Visit reload after the CTA skips straight to the dashboard.
4. **Stay safe.** No more than 3 flashes per second, no saturated red flash, full Reduced_Motion_Mode alternative for every animation.
5. **Keep the budget.** Preload set ≤ 8 MB total (audio ≤ 3 MB, globe texture ≤ 1 MB); nothing post-opening loads here.

This spec covers REQ-1 through REQ-7, plus the cross-cutting REQ-34 (flash safety) and REQ-35 (reduced motion) as they apply to the Preloader.

## Architecture

```
app/page.tsx
 └─ components/preloader/Preloader.tsx      (phase router, owns mount-time Visit check)
     ├─ components/preloader/TurnOnSequence.tsx   (black → line → expand → static → stabilise)
     ├─ components/preloader/LoadingScreen.tsx    (red screen, Progress_Value, messages)
     └─ components/preloader/Cta.tsx               (button, focus management)

lib/preloaderMachine.ts     state machine: idle → turnOn → loading → ctaReady → activating → done
lib/assetLoader.ts          fetches Opening_Assets, reports settled/total, exposes Progress_Value
lib/audioEngine.ts          Web Audio API wrapper, one GainNode per layer (static hiss, click, warm hum...)
lib/visitStorage.ts         sessionStorage helpers: hasPlayedTurnOn(), hasActivatedCta(), markers

config/opening.config.ts    minTurnOnDurationMs, timeoutMs, messages[], rotationIntervalMs, flash timing
content/settings.json       CTA label, content-warning text
```

**Why a dedicated `preloaderMachine` separate from the dashboard's phase machine:** the steering rule says "a small reducer or XState machine owns phase and timer." The Preloader's internal phase (`turnOn` → `loading` → `ctaReady` → `activating`) is a sub-machine that only exists to decide when to show the CTA; it hands off to the dashboard's phase machine (`preloader` → `warm` → `dark` → `glitch` → `recovery`) via a single `ACTIVATE_CTA` transition. Keeping them separate avoids a single reducer that mixes "is the CTA visible" concerns with "which of the four 30 s phases are we in."

### Mount-time routing (REQ-3.7)

`Preloader.tsx` reads `visitStorage` synchronously on mount, before first paint of the turn-on sequence:

- **First Visit, CTA not yet activated:** render `turnOn` → `loading` → `ctaReady`, as normal.
- **Same Visit, CTA already activated (page reload):** skip the Preloader entirely. Render the restored beige dashboard immediately, while `assetLoader` continues fetching any assets not yet cached, in the background. The Opening_Timer is neither resumed nor restarted: the opening sequence runs once per Visit, so the dashboard stays in its calm beige end state with the timer stopped. The `AudioContext` is not unlocked on reload (no user gesture has happened yet), so sound stays off until the visitor interacts with the page or uses the Sound control.
- **Same Visit, turn-on already played but CTA not yet activated** (e.g. a reload mid-loading-screen): skip `TurnOnSequence`, go straight to `loading`/`ctaReady`, since REQ-3.4 forbids a second turn-on play in the Visit.

```mermaid
stateDiagram-v2
    [*] --> CheckVisit
    CheckVisit --> TurnOn: first visit in session
    CheckVisit --> Loading: turn-on played, CTA not activated
    CheckVisit --> Dashboard: CTA already activated
    TurnOn --> Loading: min duration elapsed AND progress < 100
    TurnOn --> CtaReady: min duration elapsed AND progress = 100
    Loading --> CtaReady: progress=100% AND minDuration elapsed
    Loading --> CtaReady: timeout elapsed (REQ-6.1)
    CtaReady --> Activating: visitor activates CTA
    Activating --> Dashboard: audio unlocked, timer started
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

export function initialPreloaderState(skipTurnOn: boolean): PreloaderState;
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

export function buildManifest(): AssetManifestEntry[];     // excludes post-opening assets, REQ-1.4
export function loadAssets(
  manifest: AssetManifestEntry[],
  onSettle: (settled: number, total: number) => void
): Promise<LoadResult[]>;
```

Each asset fetch is wrapped so a rejection resolves to `{ ok: false }` rather than rejecting the `Promise.all` — this is what lets REQ-1.6 ("count failed files as settled, keep going") hold. `onSettle` fires after every individual settle (success or failure), feeding `LOADER_PROGRESS` to the reducer.

### `lib/audioEngine.ts`

```ts
export interface AudioLayer { id: string; gainNode: GainNode; buffer: AudioBuffer | null; loop: boolean; }

export class AudioEngine {
  startStaticHiss(): void;                      // pre-click, REQ-5.1; HTMLAudioElement-based, failure is silent
  unlock(): Promise<void>;                     // called inside the CTA click handler, REQ-5.3
  playLayer(id: string): void;                  // no-op + no throw if buffer missing, REQ-6.3
  stopLayer(id: string): void;
  crossfade(fromId: string, toId: string, durationMs: number): void;
  setAmbientGain(id: string, gain: number): void;
  playOneShot(id: string, maxDbAboveAmbient: number): void;   // clamps gain, REQ-5.7
}

export function clampOneShotGain(ambientGain: number, requestedGain: number, maxDb: number): number;
```

`clampOneShotGain` is the pure function behind REQ-5.7: `min(requestedGain, ambientGain * 10^(maxDb/20))`. Pulling it out as a pure function (rather than inline in `playOneShot`) is what makes it property-testable without a real `AudioContext`.

**Pre-click Static_Hiss:** before the CTA click no user gesture exists, so the hiss is played through a looping `HTMLAudioElement` (alternatively a suspended `AudioContext` that is resumed on the CTA click). An autoplay block is a rejected `play()` promise (or a context that stays `suspended`), which is caught and ignored, so the failure is silent and the static visual keeps running. The element is paused and discarded on CTA activation, and the Web Audio graph (one GainNode per layer) takes over from there. After a same-Visit reload, no gesture has occurred, so sound stays off until the visitor interacts with the page or uses the Sound control.

Any `play()` promise rejection (autoplay block) is caught and swallowed; the engine exposes no error to the UI (REQ-5.2, REQ-6.4). If `new AudioContext()` throws or is unavailable, `AudioEngine` degrades to a no-op implementation behind the same interface, so callers never branch on audio availability.

### `lib/visitStorage.ts`

```ts
export function hasPlayedTurnOn(): boolean;
export function markTurnOnPlayed(): void;
export function hasActivatedCta(): boolean;
export function markCtaActivated(): void;
```

Backed by `sessionStorage` under two keys (`preloader:turnOnPlayed`, `preloader:ctaActivated`), scoped to the tab/Visit per REQ semantics.

### Components

- **`Preloader.tsx`**: reads `visitStorage` once on mount (`useState` initializer, not an effect, to avoid a flash of the wrong phase), renders the sub-component matching the current `PreloaderPhase`, and owns the `useReducer(preloaderReducer, ...)` instance. Starts `loadAssets` and a `setTimeout` for `timeoutMs` on mount.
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
  timeoutMs: 15000,                // REQ-6.1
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

For any loading-finished time `t_load` and configured `minTurnOnDurationMs`, the time at which the reducer first reports `minDurationElapsed === true` is `max(t_load, minTurnOnDurationMs)` when no timeout intervenes, and never earlier than `minTurnOnDurationMs`. When `progress` is already 100 at that moment, the reducer moves directly from `turnOn` to `ctaReady` (never to `loading`).

**Validates: Requirements 3.2, 3.3**

### Property 5: Turn-on plays at most once per Visit

For any sequence of `N` remounts of `Preloader` within the same simulated `sessionStorage` (`N >= 1`), the `TurnOnSequence` is selected for rendering on at most one of those mounts; every mount after the first that calls `markTurnOnPlayed()` renders the `loading` or later phase instead.

**Validates: Requirements 3.4**

### Property 6: No animation timeline exceeds the flash-safety budget

For any animation timeline generated from `preloaderConfig` timing values (turn-on, static, and any other Preloader animation that toggles luminance), every sliding 1-second window contains no more than `maxFlashesPerSecond` (3) discrete flashes.

**Validates: Requirements 3.6, 34.1**

### Property 7: Opening_Timer never starts before CTA activation

For all sequences of non-`CTA_ACTIVATED` events applied to the preloader/dashboard machine (progress updates, timeouts, resize, orientation changes, in any order and quantity), the Opening_Timer remains stopped at its initial value; only a sequence containing `CTA_ACTIVATED` starts it, and it starts exactly once.

**Validates: Requirements 4.2, 4.6**

### Property 8: CTA activation transitions phase and starts the timer exactly once

For any `PreloaderState` in phase `ctaReady`, dispatching `CTA_ACTIVATED` moves the combined state machine out of the `preloader` phase into `warm` and starts the Opening_Timer; dispatching it a second time has no further effect (the timer does not restart or double-advance).

**Validates: Requirements 4.6**

### Property 9: One-shot gain never exceeds the configured headroom

For all non-negative `ambientGain` values and all requested one-shot gains, `clampOneShotGain(ambientGain, requestedGain, 6)` returns a value `<= ambientGain * 10^(6/20)`, and returns `requestedGain` unchanged whenever `requestedGain` is already within that bound.

**Validates: Requirements 5.7**

### Property 10: Missing audio layers never throw and never play

For any set of layers marked as failed-to-load, calling `playLayer(id)` for a failed layer is a no-op that does not throw, while calling it for a successfully loaded layer plays that layer; the set of layers actually played equals exactly the set that loaded successfully.

**Validates: Requirements 6.3**

### Property 11: Orientation/resize events never mutate phase or progress

For any sequence of simulated `resize`/`orientationchange` events dispatched while the Preloader is in any phase, the `PreloaderState.phase` and `PreloaderState.progress` immediately after the sequence equal their values immediately before it.

**Validates: Requirements 7.4**

### Property 12: Rotating message index is a pure function of elapsed time

For all non-negative `elapsedMs`, positive `intervalMs`, and `messageCount >= 1`, `currentMessageIndex(elapsedMs, intervalMs, messageCount)` equals `floor(elapsedMs / intervalMs) % messageCount`, and is therefore always in `[0, messageCount - 1]`. This covers the rotating loading-message behaviour in the "Loading messages" section of requirements.md.

**Validates: Requirements L.1**

### Property 13: Every phase has a defined Reduced_Motion_Mode alternative

For every `PreloaderPhase` that has an associated animation (`turnOn`, `loading` message rotation, `ctaReady` entrance), the Reduced_Motion_Mode variant lookup returns a defined non-animated or fade alternative — no phase's lookup is `undefined`. This also covers the loading-message rule and the cross-cutting reduced-motion rule, REQ-35.

**Validates: Requirements 3.5**, REQ-L.4

## Error Handling

- **Asset fetch failure (REQ-1.6):** `loadAssets` never rejects on an individual asset failure; each fetch is wrapped in a try/catch (or `.catch`) that resolves to `{ ok: false }`. The overall `Promise.all` always resolves. The failing asset's category determines graceful degradation: a missing audio layer is simply absent from playback (Property 10); a missing texture falls back to a flat colour material; a missing font falls back to the CSS `font-family` stack's next entry.
- **Loading finished during turn-on:** if progress is 100 when the minimum turn-on duration elapses, the machine goes `turnOn` → `ctaReady` directly. The CTA never depends on the timeout in this case.
- **Timeout reached before 100% (REQ-6.1):** the `TIMEOUT_ELAPSED` event forces `isCtaVisible` to `true` regardless of `progress`. The Loading_Screen keeps displaying whatever `Progress_Value` it last computed — it is not reset or hidden.
- **Late-arriving asset after timeout (REQ-6.5):** `assetLoader` keeps running after the timeout fires; its `onSettle`/final `Promise.all` resolution still updates a shared asset cache (e.g. a module-level map or React context) that the dashboard reads from, so the asset becomes available without remounting the Preloader.
- **Autoplay block on Static_Hiss (REQ-5.2):** the `HTMLAudioElement.play()` promise rejection in `startStaticHiss()` (or a suspended `AudioContext`) is caught internally and logged at most to `console.debug`, never surfaced as UI state. The static *visual* (CSS/WebGL noise) is driven independently of the audio call, so it keeps running either way.
- **AudioContext unavailable or throws (REQ-6.4):** `AudioEngine`'s constructor wraps `new (window.AudioContext || window.webkitAudioContext)()` in a try/catch. On failure it sets an internal `enabled = false` flag; every public method becomes a no-op. No component checks `enabled` directly — they just call the engine normally and get silence.
- **Reduced_Motion_Mode detection failure:** `window.matchMedia` is read defensively; if `matchMedia` itself is unavailable (very old browser), the code treats it as `false` (full motion) rather than throwing, since Calm mode (an explicit user toggle persisted separately) remains available as the primary accessible path.
- **sessionStorage unavailable (private browsing edge cases in some browsers):** `visitStorage` wraps every `sessionStorage` call in a try/catch; on failure it falls back to an in-memory flag for the lifetime of the page (so within-page re-renders still don't replay the turn-on), accepting that a hard reload in that edge case may replay the sequence once more.

## Testing Strategy

**Unit tests** (Vitest + React Testing Library):
- `Preloader` mount routing: first Visit → turn-on; turn-on-already-played → loading; CTA-already-activated → restored beige dashboard with the Opening_Timer neither resumed nor restarted and audio left off (REQ-3.1, 3.7).
- Reducer: `MIN_DURATION_ELAPSED` with `progress === 100` yields `ctaReady` directly; with `progress < 100` it yields `loading` (REQ-4.1).
- `startStaticHiss()`: a rejected `HTMLAudioElement.play()` produces no thrown error and no UI state.
- `TurnOnSequence` plays the five stages in the documented order (REQ-3.1); minimum duration enforced with fake timers (REQ-3.2).
- `LoadingScreen` renders `Progress_Value` with `tabular-nums` styling; fixed warning text always present and never rotated; background colour token is steady (no animation/keyframe applied) (REQ-2.4, 2.5, L.2).
- Contrast check: a small script/test computes the WCAG contrast ratio between the `--preloader-bg` and text colour custom properties and asserts `>= 4.5` (REQ-2.6).
- `Cta`: focus moves to the button on mount when shown (REQ-4.7); label sourced from `content/settings.json` and equal to "Open Monitor" (REQ-4.3); computed style has a visible `outline` on `:focus-visible` in both palettes (REQ-4.5); computed hit-target size `>= 44x44` px (REQ-7.2).
- `AudioEngine` mock-based: `unlock()` called inside the CTA click handler before any playback call (REQ-5.3); CTA activation stops the Static_Hiss element then `playOneShot("crtClick")` then `crossfade`/`playLayer("warmHum")` in that order (REQ-5.4, 5.5, 5.6); constructor failure leaves every method callable with no throw (REQ-6.4); rejected `play()` promise is swallowed (REQ-5.2).
- `assetLoader.buildManifest()` excludes any fixture post-opening asset and includes one entry per required category (REQ-1.2, 1.4).
- Build-time/CI script asserts the total byte size of files under `public/audio` and `public/textures` referenced by the manifest against the 8 MB / 3 MB / 1 MB budgets (REQ-1.5) — not a runtime test.
- Late-asset-after-timeout integration test: simulate one asset resolving after `TIMEOUT_ELAPSED`, assert the dashboard's asset cache picks it up without the Preloader remounting (REQ-6.5).
- Touch unlock: simulate a `touchend` on the CTA and assert `AudioEngine.unlock()` is invoked within that handler (REQ-7.5).

**Property-based tests** (`fast-check`, since the project is TypeScript/React):
- One `fast-check` test per Correctness Property above, each run with a minimum of 100 iterations.
- Each test file includes a comment tag in the form **Feature: preloader, Property N: <property text>** directly above the test, so the test traces back to this document.
- Properties 1, 9, 12 generate numeric ranges directly (`fc.integer`, `fc.nat`, `fc.float`) against the pure functions `computeProgress`, `clampOneShotGain`, `currentMessageIndex` — no mocking needed since these are pure.
- Properties 2, 10 generate random manifests/layer-sets (`fc.array` of booleans/outcomes) and run against `loadAssets`/`playLayer` with a mocked `fetch`/`AudioBuffer` loader, asserting the settle/no-throw invariants.
- Properties 3, 7, 8, 11 generate random event sequences (`fc.array(fc.constantFrom(...events))`) and run them through `preloaderReducer`, asserting the invariants hold for every reachable state — this is model-based testing of the reducer's full state space.
- Property 4 generates random `(t_load, minDuration)` pairs and asserts the hold-time function; Property 5 generates a random mount count and asserts the sessionStorage-gated sequence plays exactly once; Property 6 generates random timing configs and checks the sliding-window flash count; Property 13 iterates the fixed, small set of phases (enumerable, not randomly generated) and asserts every lookup is defined.

**Reduced_Motion_Mode / Calm mode coverage:** every unit test file that exercises an animated component is paired with a second assertion (or a `describe.each(["normal", "reduced"])` block) rendering under `prefers-reduced-motion: reduce`, confirming the calm alternative is used instead of the animated one (REQ-3.5, L.4, REQ-35).
