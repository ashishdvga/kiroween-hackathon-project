# Design Document

## Overview

The Atmosphere Sequence extends the existing `preloader` → `warm` handoff in `lib/phaseMachine.ts` into the full 30 s opening: `warm` (0-10 s) → `dark` (10-15 s) → `glitch` (15-25 s) → `recovery` (25-30 s) → `beige` (30 s+, terminal). These numbers come from the table in `docs/Ōma Gate Archive — Animation flow map.md`; two earlier readings of a garbled copy of that document (120 s, then 105 s) were wrong. One `Opening_Timer`, started when the Dashboard_Shell enters `warm`, drives every phase boundary. The phase is always a pure function of elapsed active time (time while the tab is visible), so the same timer that paints the palette also gates audio crossfades, the screen overlay and whether the dashboard responds to input.

Design goals, in priority order:

1. **One timer, one source of truth.** Every visual, audio and interactivity decision reads the current `Phase` and `Elapsed_Time` from the same reducer; nothing keeps its own clock.
2. **A phase change is one class change.** All palette, grain and vignette differences are CSS custom properties switched by the root element's class (REQ-16.2, REQ-34.4).
3. **Never lose or invent time.** Pausing on tab-hide and resuming must reproduce exactly the elapsed active time; the visitor should never see a jump or a stall caused by the pause itself.
4. **Stay safe.** No more than 3 flashes per second, no saturated red, and a defined reduced-motion variant for every animation this spec introduces (REQ-34, REQ-35).
5. **Fail silently, continue regardless.** A missing audio file, a blocked AudioContext, or a scrambled idea of "now" must never block a phase transition.

This spec extends `lib/phaseMachine.ts` (owned by the preloader spec, which defines the `preloader` → `warm` leg only) and covers REQ-15 through REQ-22, plus the REQ-34/REQ-35 clauses that apply to the atmosphere visuals. The Anomaly_Meter and the Sound/Calm mode/Skip intro controls are out of scope; this design only exposes the `Phase_State_Hook`, the `Phase_Change_Event` subscription, the Skip intro event acceptor, and `AudioEngine` mute/volume hooks that those specs consume.

## Architecture

```
components/dashboard/DashboardShell.tsx     (hosts the sequence; renders Screen_Overlay, applies phase class to root)
 ├─ lib/phaseMachine.ts                     (extended: warm → dark → glitch → recovery → beige, timer pause/resume, skip)
 ├─ lib/atmosphereOverlay.ts                 (new: pure helpers for overlay/grain/glitch params and Scramble_Text, per phase)
 ├─ lib/flashSafety.ts                       (existing: reused to validate the glitch flash timeline)
 ├─ lib/reducedMotion.ts                     (existing: extended with atmosphere phases in getMotionVariant)
 ├─ lib/audioEngine.ts                       (existing: crossfade/playLayer/setAmbientGain reused per phase)
 ├─ lib/visitStorage.ts                      (existing pattern: extended with an "opening completed" flag)
 └─ config/opening.config.ts                 (extended: phase start times, durations, audio layers for dark/glitch/recovery)

app/globals.css                              (extended: .phase-dark / .phase-glitch palettes already present; glitch overlay CSS added)
```

**Why the phase machine, not a new state machine.** The preloader spec already established the "reducer owns phase and timer" pattern in `lib/phaseMachine.ts`, with `Phase`, `OpeningTimerState` and `phaseReducer`. This spec extends that same file rather than introducing a second machine, because there is exactly one timer and exactly one phase value; splitting them would let the two disagree about "now."

**Why elapsed time is a derived value, not a stored field.** `OpeningTimerState` stores `startedAt` (and, once paused, an accumulated `pausedMs` offset) rather than a ticking `elapsed` field. `Elapsed_Time` is always computed as `now - startedAt - pausedMs` (clamped to 0). This makes "phase at time T" a pure function with no hidden mutable state, which is what the correctness properties below rely on.

### Extended `Phase` and timer state

```typescript
// lib/phaseMachine.ts (extended)
export type Phase = "preloader" | "warm" | "dark" | "glitch" | "recovery" | "beige";

export type OpeningTimerState =
  | { status: "stopped" }
  | { status: "running"; startedAt: number; pausedMs: number }
  | { status: "paused"; startedAt: number; pausedMs: number; pausedAt: number };

export interface PhaseState {
  phase: Phase;
  timer: OpeningTimerState;
}

export type PhaseEvent =
  | { type: "ACTIVATE_CTA"; at?: number }       // existing, preloader spec
  | { type: "TICK"; now: number }                // re-evaluates phase from elapsed time
  | { type: "TAB_HIDDEN"; at: number }
  | { type: "TAB_VISIBLE"; at: number }
  | { type: "SKIP_INTRO"; at: number };
```

`TICK` does not advance anything by itself; it just asks the reducer to recompute `phase` from `elapsedMs(state.timer, event.now)`. The Dashboard_Shell drives `TICK` from a `requestAnimationFrame` loop (or a 250 ms interval — precision only needs to catch 1 s boundaries), but a slow or dropped frame never loses time because elapsed time is computed from `startedAt`, not incremented per tick.

### Phase timing table (REQ-15.1)

Read entirely from `Opening_Config`; no component or `lib` file hardcodes a number:

```typescript
// config/opening.config.ts (extended)
export const atmosphereConfig = {
  totalDurationMs: 30_000,
  phaseStarts: { warm: 0, dark: 10_000, glitch: 15_000, recovery: 25_000 },
  darkTransitionMs: 4_000,
  recoveryRestoreMs: 4_000,
  returnToResponsiveMs: 1_000,
  glitchDurationMs: 10_000,
  audioCrossfadeMs: 3_000, // within audioConfig.crossfadeMinMs/MaxMs
} as const;
```

`validateAtmosphereConfig(config)` checks (REQ-15.9):
- `warm < dark < glitch < recovery < totalDurationMs` (strictly increasing)
- `glitch + glitchDurationMs === recovery`

If invalid, the module logs a configuration error (`console.error`) once at load and `phaseForElapsed` always returns `beige` regardless of elapsed time, so the Atmosphere_System fails to its safe, static end state rather than cycling through a broken sequence.

### Core pure function: phase at elapsed time

```typescript
// lib/phaseMachine.ts
export function phaseForElapsed(elapsedMs: number, config: AtmosphereConfig): Phase {
  if (!isValidAtmosphereConfig(config)) return "beige";
  if (elapsedMs >= config.totalDurationMs) return "beige";
  const entries = Object.entries(config.phaseStarts) as [Phase, number][];
  // Latest start time not greater than elapsedMs.
  let best: Phase = "warm";
  let bestStart = -Infinity;
  for (const [phase, start] of entries) {
    if (start <= elapsedMs && start > bestStart) { best = phase; bestStart = start; }
  }
  return best;
}
```

`phaseReducer` calls `phaseForElapsed` on every `TICK`, `TAB_VISIBLE` (resume) and `ACTIVATE_CTA` (the moment `warm` starts), and compares the result to `state.phase`; a change emits exactly one `Phase_Change_Event` with `{ previous, next }` (REQ-15.8). `SKIP_INTRO` and reaching `elapsedMs >= totalDurationMs` both set `phase: "beige"` and `timer: { status: "stopped" }` directly, bypassing `phaseForElapsed`, and are absorbing: once `beige`, every subsequent event is a no-op on `phase` and `timer` (REQ-21.4, REQ-22.8).

During `glitch`, the reducer ignores every event type except `TICK`, `TAB_HIDDEN`, `TAB_VISIBLE` and `SKIP_INTRO` (REQ-20.4) — in practice this is automatic, since no other `PhaseEvent` variant exists that could change `phase` once past `ACTIVATE_CTA`, but the reducer's `default` branch makes the exclusion explicit for future event types.

### Tab pause/resume (REQ-22.1, REQ-22.2)

```typescript
function elapsedMs(timer: OpeningTimerState, now: number): number {
  switch (timer.status) {
    case "stopped": return 0;
    case "running": return Math.max(0, now - timer.startedAt - timer.pausedMs);
    case "paused": return Math.max(0, timer.pausedAt - timer.startedAt - timer.pausedMs);
  }
}
```

`TAB_HIDDEN` moves `running` → `paused`, recording `pausedAt: event.at`. `TAB_VISIBLE` moves `paused` → `running`, adding the hidden duration to `pausedMs`: `pausedMs: timer.pausedMs + (event.at - timer.pausedAt)`. Because `elapsedMs` always subtracts the accumulated `pausedMs`, hidden time never counts, and because `pausedAt`/`startedAt` are wall-clock timestamps supplied by the caller (not incremented per tick), no tick can be skipped or double-counted. The Dashboard_Shell wires `document.visibilitychange` to dispatch `TAB_HIDDEN`/`TAB_VISIBLE` with `Date.now()`.

### Audio per phase (REQ-17)

`atmosphereConfig` adds four layer ids to `audioConfig.layers` (`warmHum` already exists; `darkDrone`, `glitchBursts`, `recoveryHum` are added) and four paths to `openingAssets.audio`, each with an ogg/aac pair, listed even before the files exist (REQ-17.10). The Dashboard_Shell subscribes to `Phase_Change_Event` and calls:

```typescript
const layerForPhase: Record<Phase, AudioLayerId | null> = {
  preloader: null, warm: "warmHum", dark: "darkDrone",
  glitch: "glitchBursts", recovery: "recoveryHum", beige: "warmHum",
};

function onPhaseChange(previous: Phase, next: Phase, engine: AudioEngine) {
  const from = layerForPhase[previous];
  const to = layerForPhase[next];
  if (from && to && from !== to) engine.crossfade(from, to, atmosphereConfig.audioCrossfadeMs);
  else if (to && !from) engine.playLayer(to);
}
```

`clampCrossfadeMs` (existing, `lib/audioEngine.ts`) already clamps any requested duration into `[crossfadeMinMs, crossfadeMaxMs]`, so `audioCrossfadeMs` is guaranteed in-range even if misconfigured (REQ-17.3). `beige` maps to `warmHum` so the `recovery → beige` transition is a crossfade back onto the layer already fading in during `recovery`, which the engine's existing `from === to` behavior degrades into a no-op continuation (REQ-17.4). `playOneShot`/`setAmbientGain` are reused unchanged for the glitch bursts' 6 dB cap (`clampOneShotGain`, REQ-17.7). Every `AudioEngine` call already swallows missing files and a blocked/absent `AudioContext` (REQ-17.5, REQ-17.6); this spec adds no new error handling there, only new layer ids. While the timer is `paused`, the Dashboard_Shell calls `engine.setAmbientGain(currentLayer, 0)` and restores the configured gain on resume (REQ-22.3).

### Screen overlay and glitch (REQ-16, REQ-18)

`lib/atmosphereOverlay.ts` (new, pure, no DOM):

```typescript
export interface OverlayParams {
  grain: "light" | "heavy" | "static";
  vignette: "light" | "heavy";
  glitch: { tears: boolean; rgbSplit: boolean; jitter: boolean } | null;
  signalLost: boolean;
}

export function overlayForPhase(phase: Phase, reduced: boolean): OverlayParams {
  if (phase === "glitch") {
    return reduced
      ? { grain: "static", vignette: "heavy", glitch: null, signalLost: true }
      : { grain: "heavy", vignette: "heavy", glitch: { tears: true, rgbSplit: true, jitter: true }, signalLost: false };
  }
  if (phase === "dark") return { grain: "heavy", vignette: "heavy", glitch: null, signalLost: false };
  return { grain: "light", vignette: "light", glitch: null, signalLost: false }; // warm, recovery, beige, preloader
}
```

The `Screen_Overlay` React component reads `overlayForPhase(phase, reducedMotion)` and renders a CSS/canvas-2D layer accordingly; `glitch: null` or `reduced` means no canvas drawing happens at all, satisfying "no shake, no tears, no RGB split" directly rather than by disabling CSS after the fact (REQ-35.1). `signalLost: true` renders the static `Signal_Lost_Frame` (OSD monospace "SIGNAL LOST", contrast checked the same way as the existing warm/dark palette contrast test) instead of the canvas overlay (REQ-18.7, REQ-18.8).

The glitch flash timeline (jitter/tear onsets) is generated the same way the preloader turn-on is: a list of `{ atMs, colour }` events built from the glitch's own sub-timing, and validated at module load with the existing `maxFlashesInAnyWindow` and `isSaturatedRed` from `lib/flashSafety.ts` (REQ-18.6, REQ-34.1, REQ-34.2). No new flash-safety logic is written; the existing module is reused with a second timeline input.

### Scramble_Text (REQ-18.1, REQ-18.3, REQ-18.5)

```typescript
// lib/scrambleText.ts (new)
export function scrambleText(text: string, scrambling: boolean, seed: number): string {
  if (!scrambling) return text;
  // Deterministic per-call PRNG seeded by `seed` (e.g. a tick count),
  // replaces a subset of characters with glyphs from a fixed charset,
  // preserving length and preserving whitespace positions.
}
```

A `<ScrambleText>` component wraps this: it renders the scrambled string visually (`aria-hidden="true"`) alongside a visually-hidden element carrying the real `text` for screen readers (`REQ-18.5`), and passes `scrambling = phase === "glitch" && !reducedMotion` (REQ-18.1, REQ-18.3, REQ-18.7). Because `scrambling` is false in every phase except non-reduced `glitch`, "stop scrambling and show true text" on entering `recovery` is just the normal consequence of `phase` changing, not a separate code path.

### Interactivity gate (REQ-19)

```typescript
// lib/phaseMachine.ts
export function isInteractive(phase: Phase): boolean {
  return phase !== "glitch";
}
```

The Dashboard_Shell applies this once, at the root: when `false`, a full-bleed pointer-events-blocking layer (or `inert` on a wrapper around everything except the Exempt_Controls) covers the interactive content and sets `aria-disabled="true"` on it, while the Exempt_Controls subtree sits outside that wrapper and is never touched (REQ-19.1, REQ-19.2, REQ-19.5). `Phase_State_Hook` exposes `isInteractive` directly from this function (REQ-19.3).

### Phase_State_Hook

```typescript
export function usePhaseState(): {
  phase: Phase;
  elapsedMs: number;
  timerStatus: OpeningTimerState["status"];
  isInteractive: boolean;
} {
  // useSyncExternalStore over the phaseReducer's dispatched state,
  // recomputing elapsedMs via a rAF-driven TICK while timer.status === "running".
}
```

### Session storage (REQ-22.4-22.8)

`lib/visitStorage.ts` gains `hasCompletedOpening()` / `markOpeningCompleted()`, following the exact `readFlag`/`writeFlag` pattern already used for `turnOnPlayed`/`ctaActivated` (in-memory `Map` fallback, try/catch around every `sessionStorage` call). `resolveMountRoute` is extended: if `openingCompleted` is set, the mount route is `dashboard` with `phaseMountState` returning `beigeEndState` regardless of `ctaActivated` (this subsumes the existing reload-after-CTA case, since completion is always recorded together with or after CTA activation). The reducer calls `markOpeningCompleted()` exactly once, at the moment `phase` becomes `beige` (whether by reaching 30 s or by `SKIP_INTRO`).

### Reduced motion (REQ-35)

`lib/reducedMotion.ts`'s `getMotionVariant` is extended with the four new phases, reusing the existing `MotionVariant` union:

```typescript
export function getMotionVariant(phase: Phase | PreloaderPhase, reduced: boolean): MotionVariant {
  // existing preloader cases unchanged
  switch (phase) {
    case "warm": case "recovery": case "beige":
      return reduced ? { kind: "fade", durationMs: reduced_duration_for(phase) } : FULL;
    case "dark":
      return reduced ? { kind: "fade", durationMs: preloaderConfig... } : FULL;
    case "glitch":
      return reduced ? NONE /* Signal_Lost_Frame is a static swap, not an animation */ : FULL;
    default: return NONE;
  }
}
```

Critically, `reduced` never changes `phaseForElapsed`'s output or the timing of `Phase_Change_Event`s — it only changes which `MotionVariant`/`OverlayParams` the same phase value maps to (REQ-35.2). This is why `overlayForPhase` and `getMotionVariant` both take `(phase, reduced)` as two independent arguments rather than baking reduced-motion into a different phase sequence.

## Components and Interfaces

| Component / Module | Responsibility | Key exports |
|---|---|---|
| `lib/phaseMachine.ts` (extended) | Owns `Phase`, `OpeningTimerState`, the reducer, and the pure phase-at-time function. Single source of truth for timing. | `Phase`, `OpeningTimerState`, `PhaseState`, `PhaseEvent`, `phaseReducer`, `phaseForElapsed`, `isInteractive`, `isValidAtmosphereConfig` |
| `lib/scrambleText.ts` (new) | Pure string transform for the glitch text effect. No DOM, no React. | `scrambleText(text, scrambling, seed)` |
| `components/dashboard/ScrambleText.tsx` (new) | Wraps `scrambleText`; renders the scrambled text (`aria-hidden`) plus a visually-hidden node carrying the real text. | `<ScrambleText text scrambling />` |
| `lib/atmosphereOverlay.ts` (new) | Pure mapping from `(phase, reduced)` to overlay parameters (grain, vignette, glitch flags, Signal_Lost_Frame). | `overlayForPhase`, `OverlayParams` |
| `components/dashboard/ScreenOverlay.tsx` (new) | Renders the CSS/canvas-2D overlay driven by `overlayForPhase`; owns the glitch flash timeline and validates it with `lib/flashSafety.ts`. | `<ScreenOverlay phase reduced />` |
| `lib/reducedMotion.ts` (extended) | Adds the four atmosphere phases to `getMotionVariant`. Unchanged API shape. | `getMotionVariant(phase, reduced)` |
| `lib/audioEngine.ts` (unchanged) | Reused as-is: `crossfade`, `playLayer`, `setAmbientGain`, `clampCrossfadeMs`, `clampOneShotGain`. | *(existing)* |
| `lib/visitStorage.ts` (extended) | Adds the opening-completed flag, following the existing `readFlag`/`writeFlag` pattern. | `hasCompletedOpening`, `markOpeningCompleted` |
| `lib/phaseState.ts` (new) | `Phase_State_Hook`: subscribes to the reducer, drives `TICK` via `requestAnimationFrame`, exposes derived values. | `usePhaseState()` |
| `components/dashboard/DashboardShell.tsx` (extended) | Hosts the reducer instance, wires `visibilitychange` and the Skip intro event, applies the phase class to the root, gates interactivity, mounts `ScreenOverlay`. | `DashboardShell` (existing props extended) |
| `config/opening.config.ts` (extended) | Adds `atmosphereConfig` and the three new audio layers/paths. | `atmosphereConfig` |

**Integration points exposed to other specs (REQ-15.10):** the `Phase_Change_Event` subscription (via `usePhaseState` or a direct `subscribe` export from `phaseMachine.ts`), the Skip intro event acceptor (`dispatch({ type: "SKIP_INTRO", at })`), `usePhaseState()` itself, and the `AudioEngine` mute/volume hooks (`setAmbientGain`, existing). This spec renders none of the Anomaly_Meter, Sound, Calm mode, or Skip intro UI.

## Data Models

```typescript
type Phase = "preloader" | "warm" | "dark" | "glitch" | "recovery" | "beige";

type OpeningTimerState =
  | { status: "stopped" }
  | { status: "running"; startedAt: number; pausedMs: number }
  | { status: "paused"; startedAt: number; pausedMs: number; pausedAt: number };

interface PhaseState {
  phase: Phase;
  timer: OpeningTimerState;
}

interface AtmosphereConfig {
  totalDurationMs: number;
  phaseStarts: Record<"warm" | "dark" | "glitch" | "recovery", number>;
  darkTransitionMs: number;
  recoveryRestoreMs: number;
  returnToResponsiveMs: number;
  glitchDurationMs: number;
  audioCrossfadeMs: number;
}

interface OverlayParams {
  grain: "light" | "heavy" | "static";
  vignette: "light" | "heavy";
  glitch: { tears: boolean; rgbSplit: boolean; jitter: boolean } | null;
  signalLost: boolean;
}

interface PhaseChangeEvent {
  previous: Phase;
  next: Phase;
}

/** Added to lib/visitStorage.ts's VisitFlags. */
interface VisitFlags {
  turnOnPlayed: boolean;
  ctaActivated: boolean;
  openingCompleted: boolean;
}
```

These types carry no UI concerns: `Phase`, `OpeningTimerState` and `AtmosphereConfig` are consumed by `phaseForElapsed`/`phaseReducer` only, `OverlayParams` is consumed by `ScreenOverlay` only, and `PhaseChangeEvent` is the sole payload crossing the boundary into the Anomaly_Meter and Exempt_Controls specs.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Phase is a pure function of elapsed time

For any valid `Opening_Config` and for any non-negative elapsed time `t`, `phaseForElapsed(t, config)` returns the phase whose start time is the latest start time not greater than `t` (or `beige` once `t >= totalDurationMs`), and calling it again with the same `(t, config)` always returns the same result.

**Validates: Requirements 15.4, 15.5**

### Property 2: Phase changes emit exactly one event per transition, no more, no fewer

For any sequence of `TICK`/`TAB_HIDDEN`/`TAB_VISIBLE`/`SKIP_INTRO` events applied in order to the reducer starting from `warm` at elapsed 0, the number of emitted `Phase_Change_Event`s equals the number of indices where the computed phase differs from the previous phase, and each emitted event's `{ previous, next }` matches that transition.

**Validates: Requirements 15.8**

### Property 3: Invalid configuration always falls back to beige

For any `Opening_Config` whose phase start times are not strictly increasing, or whose `glitch start + glitch duration` does not equal `recovery start`, `phaseForElapsed` returns `beige` for every elapsed time, including 0.

**Validates: Requirements 15.9**

### Property 4: Reduced motion never changes phase timing or event order

For any valid config and any sequence of timer events, the sequence of phases and the sequence of `Phase_Change_Event`s produced by the reducer is identical whether `reducedMotion` is true or false; only `getMotionVariant` and `overlayForPhase`'s return values differ.

**Validates: Requirements 35.2**

### Property 5: Every phase has a defined reduced-motion variant

For any phase value and for `reduced = true`, `getMotionVariant(phase, true)` and `overlayForPhase(phase, true)` return a defined, non-throwing result whose animation kind is `"fade"`, `"none"`, or a static frame, and whose duration (when present) is less than or equal to the corresponding full-motion duration for that phase.

**Validates: Requirements 16.7, 18.7, 21.5, 35.1, 35.4**

### Property 6: Timer pause/resume never loses or gains elapsed time

For any `startedAt` timestamp and any sequence of alternating `TAB_HIDDEN`/`TAB_VISIBLE` events at arbitrary later timestamps, the elapsed time computed immediately after each `TAB_VISIBLE` equals the sum of the durations of the visible intervals only, excluding every hidden interval, and is unaffected by how long any individual hidden interval lasted.

**Validates: Requirements 22.1, 22.2**

### Property 7: Beige is an absorbing terminal state

For any `PhaseState` whose `phase` is `beige`, applying any `PhaseEvent` (including further `TICK`s with larger `now` values, `TAB_HIDDEN`, `TAB_VISIBLE`, or `SKIP_INTRO`) leaves `phase` as `beige` and `timer.status` as `stopped`.

**Validates: Requirements 21.4, 15.5**

### Property 8: Skip intro always resolves to the beige end state

For any starting `PhaseState` (any phase, any timer status, any elapsed time, including before `warm` has started), dispatching `SKIP_INTRO` produces `phase: "beige"` and `timer: { status: "stopped" }`, and results in `hasCompletedOpening()` becoming true.

**Validates: Requirements 22.8, 22.4**

### Property 9: Glitch ignores unrelated events but keeps the escape hatches working

For any `PhaseState` with `phase === "glitch"` and for any `PhaseEvent` other than `TICK`, `TAB_HIDDEN`, `TAB_VISIBLE`, or `SKIP_INTRO`, the reducer returns the state unchanged; for `TICK`, `TAB_HIDDEN`, `TAB_VISIBLE`, and `SKIP_INTRO` specifically, the reducer processes them exactly as it would in any other phase.

**Validates: Requirements 20.4**

### Property 10: Interactivity and its assistive-tech signal are driven by one boolean

For any phase value, `isInteractive(phase)` is `false` if and only if `phase === "glitch"`, and the computed `aria-disabled` state of a generic Interactive_Element equals `!isInteractive(phase)` for every phase.

**Validates: Requirements 19.1, 19.3, 19.5**

### Property 11: Exempt controls are always enabled regardless of phase

For any phase value, including `glitch`, the computed enabled/interactive state of the Exempt_Controls is `true`.

**Validates: Requirements 19.2**

### Property 12: Audio crossfade duration is always clamped into the safe window

For any requested crossfade duration (including values far outside the configured range, zero, or negative), the duration actually applied by `AudioEngine.crossfade` via `clampCrossfadeMs` is within `[crossfadeMinMs, crossfadeMaxMs]` (2000-4000 ms).

**Validates: Requirements 17.3, 17.8**

### Property 13: One-shot and glitch-burst gain never exceeds the ambient cap

For any non-negative ambient gain and any requested layer gain, the gain actually applied by `clampOneShotGain` is less than or equal to `ambientGain * 10^(6/20)`.

**Validates: Requirements 17.7**

### Property 14: A missing or failing audio layer never blocks a phase transition

For any sequence of phase changes, if every call the Dashboard_Shell makes to the `AudioEngine` (`playLayer`, `crossfade`, `setAmbientGain`) throws or silently no-ops (simulating a missing file or a blocked `AudioContext`), the sequence of phases produced by the reducer is unaffected and completes in the same number of ticks as it would with a fully working engine.

**Validates: Requirements 17.5, 17.6**

### Property 15: Scramble_Text is the identity function outside active glitching, and length-preserving inside it

For any string and for `scrambling = false`, `scrambleText(text, false, seed)` returns exactly `text`. For `scrambling = true`, the returned string has the same length as `text`, and the real `text` remains available unchanged to assistive technology through the component's accessible-name output, for every value of `seed`.

**Validates: Requirements 18.1, 18.3, 18.5**

### Property 16: The glitch flash timeline always stays within the flash-safety budget

For any generated glitch overlay flash timeline (tear/jitter onsets built from the glitch sub-timing in `Opening_Config`), the maximum number of flashes in any 1-second window is at most `maxFlashesPerSecond`, and no flash event's colour is a saturated red.

**Validates: Requirements 18.6, 34.1, 34.2**

### Property 17: Session-storage failure never breaks once-per-visit semantics

For any sequence of `markOpeningCompleted`/`hasCompletedOpening` calls where the underlying `sessionStorage` throws on every access, the in-memory fallback still makes `hasCompletedOpening()` return `true` for the remainder of the page's lifetime after the first `markOpeningCompleted()` call, exactly as it would with working storage.

**Validates: Requirements 22.7**

## Error Handling

- **Invalid `atmosphereConfig`:** detected once at module load by `validateAtmosphereConfig`; logs via `console.error` and makes `phaseForElapsed` always return `beige`. No component needs its own guard.
- **Missing or failing audio asset:** unchanged from the existing `AudioEngine` (`lib/audioEngine.ts`): every network/decode call is wrapped in try/catch, leaving `buffer: null` and making `playLayer`/`crossfade` no-ops for that layer. No visible error, no delay.
- **Blocked or absent `AudioContext`:** `AudioEngine.enabled` is set to `false` on construction or on a thrown `unlock()`; every subsequent call becomes a no-op guarded by `this.enabled`.
- **`sessionStorage` unavailable (private mode, disabled storage):** every `visitStorage` read/write is wrapped in try/catch with an in-memory `Map` fallback, matching the existing `turnOnPlayed`/`ctaActivated` pattern; the opening still runs once per page load.
- **Tab visibility API unavailable:** if `document.visibilitychange` cannot be observed, the timer simply never receives `TAB_HIDDEN`/`TAB_VISIBLE` and runs continuously, which is a safe degradation (REQ-22 becomes a no-op rather than a crash).
- **`requestAnimationFrame` throttled or dropped (background tab without visibility API support):** harmless, because `elapsedMs` is computed from wall-clock `startedAt`/`pausedMs`, not incremented per tick; the next `TICK` simply jumps straight to the correct phase.

## Testing Strategy

**Unit tests** cover specific examples and edges: the `atmosphereConfig` values match REQ-15.1 exactly; the four audio layer ids and ogg/aac paths exist in `openingAssets.audio` even without files on disk (REQ-17.10); the warm/dark/beige palette custom properties exist and their fg/bg pairs meet 4.5:1 contrast (extending the existing contrast test); the `Signal_Lost_Frame` text and contrast; a phase change touches only the root element's `className`; `resolveMountRoute` returns `dashboard`/beige when `openingCompleted` is set.

**Property tests** (minimum 100 iterations each, tagged `Feature: atmosphere-sequence, Property {n}: {title}`) cover the 17 properties above, generating random elapsed times, random (valid and deliberately invalid) configs, random event sequences, random hide/show timestamp pairs, random strings for `scrambleText`, and random gain values for the audio clamp functions.

Both layers are necessary: unit tests pin down the fixed, finite facts (exact config numbers, exact palette values, exact frame text) that property generators would otherwise need to special-case, while property tests cover the much larger space of elapsed times, event orderings and pause/resume timing where hand-picked examples would miss edge cases like a hide/show pair that straddles a phase boundary.
