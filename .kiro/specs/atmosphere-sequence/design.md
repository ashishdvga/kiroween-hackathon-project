# Design Document

## Overview

The Atmosphere Sequence is the 30 s opening on the dashboard: `warm` (0-10 s), `dark` (10-15 s), `glitch` (15-25 s), `recovery` (25-30 s), then `beige` (30 s onward, terminal). One timer, started when the Preloader hands over to the dashboard, drives every boundary. The timings come from the table in `docs/Ōma Gate Archive — Animation flow map.md` and live in `atmosphereConfig` in `config/opening.config.ts`.

This document describes the code as it actually ships today. An earlier version of this design described a larger architecture that was never built: an extended `lib/phaseMachine.ts` reducer with `dark`/`glitch`/`recovery` phases and `TICK`/`TAB_HIDDEN`/`TAB_VISIBLE`/`SKIP_INTRO` events, `lib/atmosphereOverlay.ts` plus a canvas `ScreenOverlay.tsx`, a seeded `scrambleText(text, scrambling, seed)`, a `usePhaseState()` hook over `useSyncExternalStore`, a session-storage `openingCompleted` flag, and four audio layers wired by `lib/atmosphereAudio.ts`. None of those files or names exist in the repository. The real implementation is smaller. The sections below describe it, and "Known gaps and not built" lists every item from the old design that has no shipped equivalent.

The shipped design goals, in priority order:

1. **Phase is a pure function of elapsed active time.** `phaseForElapsed` in `lib/atmosphere.ts` takes elapsed milliseconds and returns a phase. There is no stored phase field and no reducer for the dark, glitch and recovery phases.
2. **One timer.** `useAtmosphere` in `components/dashboard/hooks.ts` is the only clock. Elapsed time is computed from the start timestamp minus accumulated hidden-tab time, so pause and resume cannot drift.
3. **A phase change is one class change.** `DashboardShell` sets `phase-${visual}` on the `.dash` root. All palette values are CSS custom properties per phase in `app/dashboard.css`.
4. **The warm-to-dark change is a literal CSS transition.** `.dash.phase-dark { --dt: 4s }` fades the palette over `darkTransitionMs`. The flicker an earlier build used was removed.
5. **Reduced motion and Calm mode show the finished dashboard.** `useAtmosphere(state, off)` collapses straight to `beige` when `off` is true, so no dark phase, glitch, scramble or audio-driven effect plays.
6. **Every control locks during the glitch, with no exemption.** `DashboardShell` owns the lockout directly.

This spec covers REQ-15 to REQ-22, plus the parts of REQ-34 and REQ-35 that apply to the atmosphere visuals. The Anomaly_Meter (REQ-23 to REQ-28, `lib/meter.ts`) and the Sound and Calm mode controls (REQ-36, REQ-40) are owned by other specs.

## Architecture

This is the real file layout. There is no `ScreenOverlay.tsx`, `atmosphereOverlay.ts`, `atmosphereAudio.ts`, `phaseState.ts` or `flashSafety` wiring for the dashboard.

```
components/dashboard/
 ├─ DashboardShell.tsx   (calls useAtmosphere; applies the phase class to .dash; derives glitch/dark/flushing;
 │                         owns the glitch lockout UI; owns the per-phase audio crossfade effect)
 ├─ hooks.ts             (useAtmosphere: the timer; useScrambled: refresh loop for scrambled text)
 ├─ ScrambleText.tsx     (wraps useScrambled; real text always available to screen readers)
 ├─ Hud.tsx              (Controls, ZoomControls, readouts, clock, meter; each takes a locked/scramble prop)
 └─ Globe.tsx            (receives interactive/glitch/dark/osReduced booleans; holds no phase timer)

lib/atmosphere.ts        (pure: AtmospherePhase, phaseForElapsed, visualPhase)
lib/phaseMachine.ts      (narrow: preloader | warm | beige only; ACTIVATE_CTA starts the timer once)
lib/scrambleText.ts      (pure: scrambleText(text, rand = Math.random))
lib/reducedMotion.ts     (useReducedMotionMode, useCalmMode, usePrefersReducedMotion)
lib/audioEngine.ts       (shared engine: crossfade, preloadLayer, setMuted)
lib/visitStorage.ts      (preloader flags only: hasActivatedCta / markCtaActivated)
config/opening.config.ts (atmosphereConfig, audioConfig.layers, openingAssets.audio, postOpeningAudioLayerIds)

app/dashboard.css        (.dash.phase-* palettes, --dt transition, .glitch-overlay, .glitch-lock-capture,
                           .d-jit jitter, prefers-reduced-motion block)
content/settings.json    (dashboard.instructions: drag, lights, flushing, locked)
```

**Why a pure function and a polling hook instead of a reducer.** The only state the sequence needs is "how long has the opening been running". Everything else (phase, palette, audio layer, interactivity, instruction text) is derived from that number. A reducer with a stored `phase` field would let the stored phase and the elapsed time disagree. `phaseForElapsed` cannot disagree with itself, and `lib/__tests__/dashboard.property.test.ts` tests it directly.

**Why `lib/phaseMachine.ts` stays narrow.** The preloader spec owns it. It knows `preloader`, `warm` and `beige`. `ACTIVATE_CTA` moves `preloader` to `warm` and records `startedAt` once; a repeat is a no-op. `phaseMountState("dashboard")` returns `beigeEndState`, which has a stopped timer. The atmosphere phases `dark`, `glitch` and `recovery` never appear in `PhaseState`. They exist only as the `AtmospherePhase` type in `lib/atmosphere.ts`, computed inside `useAtmosphere`.

### Config: `atmosphereConfig` (real block in `config/opening.config.ts`)

```typescript
export const atmosphereConfig = {
  warmStartMs: 0,
  darkStartMs: 10_000,
  glitchStartMs: 15_000,
  recoveryStartMs: 25_000,
  totalMs: 30_000,
  /** REQ-21: colours restore to beige over this long when recovery begins. */
  recoveryRestoreMs: 4_000,
  /** REQ-16.3: a literal CSS custom-property transition, not a flicker. */
  darkTransitionMs: 4_000,
} as const;
```

The glitch duration is not a field. It is the gap between `glitchStartMs` and `recoveryStartMs` (10 s). `returnToResponsiveMs` and `audioCrossfadeMs` do not exist. The crossfade length is `audioConfig.crossfadeMs` (3000, clamped to 2000-4000 by the engine). The return to responsive is immediate: controls re-enable on the render where the phase leaves `glitch`.

One caveat on `.dash.phase-dark { --dt: 4s }` and `.dash.phase-recovery { --dt: 4s }` in `app/dashboard.css`: the CSS literals match `darkTransitionMs` and `recoveryRestoreMs` but are not read from config. They are a known gap (below).

## Components and Interfaces

### `lib/atmosphere.ts` (pure, real)

```typescript
export type AtmospherePhase = "warm" | "dark" | "glitch" | "recovery" | "beige";

interface PhaseTimes {
  darkStartMs: number;
  glitchStartMs: number;
  recoveryStartMs: number;
  totalMs: number;
}

/** REQ-15: the phase is a pure function of elapsed active time. */
export function phaseForElapsed(elapsedMs: number, cfg: PhaseTimes = atmosphereConfig): AtmospherePhase {
  const t = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  if (t >= cfg.totalMs) return "beige";
  if (t >= cfg.recoveryStartMs) return "recovery";
  if (t >= cfg.glitchStartMs) return "glitch";
  if (t >= cfg.darkStartMs) return "dark";
  return "warm";
}

/** Identity today. Kept as the one seam for a future visual-only divergence. */
export function visualPhase(phase: AtmospherePhase): AtmospherePhase {
  return phase;
}
```

Non-finite and negative inputs clamp to `0` and return `warm`. The function never throws. The thresholds are a chain of `>=` comparisons, so the result is monotonic in elapsed time.

`visualPhase` is an identity function. It once mapped `dark` to a rapid dark/beige alternation. That flicker was removed because the animation flow map says Dark "fades to near-black over 4 s", which the CSS transition now does. The function stays so `Atmosphere.visual` has one place where the real-to-visual mapping is made.

### `useAtmosphere` (`components/dashboard/hooks.ts`, real)

```typescript
export interface Atmosphere {
  phase: AtmospherePhase;   // the real phase for the elapsed time
  visual: AtmospherePhase;  // the palette phase; equal to phase
  elapsedMs: number;
}

export function useAtmosphere(state: PhaseState, off: boolean): Atmosphere;
```

How it works:

- `startedAt` is `state.timer.startedAt` when `state.timer.status === "running"`, otherwise `null`. In development only, a `?t=65` query parameter replaces it with `Date.now() - 65 * 1000` so every phase can be checked. Production builds ignore the parameter.
- A `useEffect` keyed on `startedAt` runs a `setTimeout` loop at 100 ms. Each tick sets `elapsed = Date.now() - startedAt - pause.total - (time hidden right now)`. The loop stops once `elapsed >= atmosphereConfig.totalMs`.
- A `visibilitychange` listener records `hiddenAt` when the tab hides and adds the hidden span to `pause.total` when it shows. Because elapsed time is computed from timestamps, a throttled or dropped tick never loses time; the next tick lands on the correct value.
- The returned value is memoised. If `startedAt === null` (preloader not finished, or a reload straight to the dashboard) or `off` is true, it returns `{ phase: "beige", visual: "beige", elapsedMs: atmosphereConfig.totalMs }`. Otherwise it returns `phaseForElapsed(elapsed)` and `visualPhase(...)`.

`off` is `useReducedMotionMode()`, which is `prefers-reduced-motion` OR Calm mode. The timer keeps running while `off` is true, so turning Calm mode off mid-opening resumes at the phase the elapsed time has reached.

### `DashboardShell` glitch lockout and phase wiring (real)

```tsx
const atm = useAtmosphere(state, reduced);
const glitch = atm.phase === "glitch";
const dark = atm.visual === "dark" || atm.visual === "glitch";
const flushing = atm.phase === "dark" || atm.phase === "glitch";

<div className={`dash phase-${atm.visual}${glitch ? " is-glitch" : ""}`} data-phase={atm.phase} ...>
```

- **Phase class.** The only DOM change per phase is the `phase-${atm.visual}` class on `.dash`. `app/dashboard.css` defines the warm palette on `.dash, .dash.phase-warm, .dash.phase-recovery, .dash.phase-beige` and the dark palette on `.dash.phase-dark, .dash.phase-glitch`, each as `--d-*` custom properties registered with `@property` so they animate.
- **Interactivity.** `Controls` and `ZoomControls` take `locked={glitch}` and set the native `disabled` attribute, which also removes them from tab order and exposes the state to assistive technology. `GlobeRoot` gets `interactive={!glitch}`. A `useEffect` closes the place overlay when the glitch starts.
- **Locked attempt.** While `glitch` is true, a `<div className="glitch-lock-capture" aria-hidden="true" onPointerDown={onLockedAttempt} onKeyDown={onLockedAttempt} />` covers the dashboard above every control. Any pointer-down sets `lockedAttempt` to `true`, and the instruction line switches to `settings.dashboard.instructions.locked` ("You are no longer in control."). A separate effect resets `lockedAttempt` to `false` when `glitch` becomes false. The instruction priority is: locked message, then `flushing` text during dark and glitch, then `lights` after the visitor has rotated the globe, then `drag`.
- **Glitch visual.** While `glitch` is true, `<div className="glitch-overlay" aria-hidden="true"><i /><i /><i /></div>` renders three horizontal bars animated with `steps()` keyframes (`d-bar`) plus a scanline `::before`. The `.is-glitch .d-jit` rule applies a 1 px jitter and a small red/cyan `text-shadow` split. The overlay moves position only. It never changes brightness, so it cannot flash. A `@media (prefers-reduced-motion: reduce)` block sets `animation: none` on the bars and the jitter as a second safeguard; in practice Calm mode and reduced motion never reach the glitch phase because `off` collapses to `beige`.

### Scramble text (real)

```typescript
// lib/scrambleText.ts
const POOL = "#%&*+=?/\\<>[]{}ABCDEFGHJKLMNPQRSTUVWXYZ0123456789";

export function scrambleText(text: string, rand: () => number = Math.random): string {
  let out = "";
  for (const ch of text) {
    if (/[A-Za-z0-9]/.test(ch) && rand() < 0.55) out += POOL[Math.floor(rand() * POOL.length)];
    else out += ch;
  }
  return out;
}
```

Only letters and digits are replaced, so whitespace and punctuation keep their positions, and the output has the same code-point length as the input. The caller injects `rand`; the default is `Math.random`, so the output is not seeded. There is no `scrambling` or `seed` argument.

```tsx
// components/dashboard/ScrambleText.tsx
export default function ScrambleText({ text, active }: { text: string; active: boolean }) {
  const shown = useScrambled(text, active);
  if (!active) return <>{text}</>;
  return (<>
    <span aria-hidden="true">{shown}</span>
    <span className="sr-only">{text}</span>
  </>);
}
```

`useScrambled(text, active)` returns `text` when `active` is false. When `active` is true it schedules one immediate scramble and then a 110 ms `setInterval`, and clears both on cleanup. `Hud.tsx` wraps every label and number in `ScrambleText` and passes `active={glitch}` from `DashboardShell` (readout labels and values, clock, meter label and percentage, and the instruction line). Because `active` is `glitch`, scrambling stops on the render where the phase becomes `recovery`; there is no separate stop path.

### Audio per phase (real)

Two layers carry the atmosphere audio: `warmHum` and `anomalyAudio`. `anomalyAudio` is listed in `audioConfig.layers` and `openingAssets.audio`, and in `postOpeningAudioLayerIds` so it is excluded from the preloader manifest:

| Layer | Plays during | Notes |
|---|---|---|
| `warmHum` | warm, recovery, beige | Started by the CTA click (`AudioEngine.activateFromCta`) and left running as the ambient bed |
| `anomalyAudio` | dark, glitch | CC0 "Creepy choir music", one MP3 in both slots (`public/audio/anomaly-audio.mp3`, sourced from `sound/anomaly-audio.mp3.mpeg`). Crossfades in from `warmHum` when the dark phase starts and loops unchanged through the glitch |

A separate `darkDrone` layer was built for the dark phase and then removed. The existing `anomalyAudio` file already covers both phases, so the dark phase has real audio from the first frame and there is no second layer to source. Moving from `dark` to `glitch` triggers no crossfade, because `layerForPhase` returns `anomalyAudio` for both and the effect only fades when the layer changes. There are no `glitchBursts` or `recoveryHum` layers (planned, never built). Recovery crossfades back to `warmHum`. The crossfade is an inline `useEffect` in `DashboardShell`, not a separate module:

```typescript
const audioPhase = atm.visual === "beige" ? "recovery" : atm.visual;
const layerForPhase = { warm: "warmHum", dark: "anomalyAudio", glitch: "anomalyAudio", recovery: "warmHum" };
const prevAudioLayer = useRef<"warmHum" | "anomalyAudio">("warmHum");
useEffect(() => {
  const next = layerForPhase[audioPhase] ?? "warmHum";
  const prev = prevAudioLayer.current;
  if (next !== prev) {
    getSharedAudioEngine().crossfade(prev, next, audioConfig.crossfadeMs);
    prevAudioLayer.current = next;
  }
}, [audioPhase]);
```

Tracking the previous layer in a ref means a non-adjacent jump (for example `?t=16` in development) still fades from whatever was actually playing. A separate mount effect calls `preloadLayer("anomalyAudio")` so the post-opening layer is decoded before the dark phase starts; without it, a cold fetch could still be in flight when the dark and glitch windows pass, and the layer would be skipped. A third effect calls `setMuted(!soundOn)` for the Sound control.

All engine calls already fail silently for a missing file or a blocked `AudioContext` (`audio.md`), so a missing layer never delays a phase change. The 6 dB cap on sudden sounds (`clampOneShotGain`) applies to one-shots only; `anomalyAudio` is a looping layer, not a one-shot.

### Reduced motion and Calm mode (real)

`useReducedMotionMode()` combines the OS `prefers-reduced-motion` setting and Calm mode. `DashboardShell` passes it to `useAtmosphere` as `off`. When `off` is true the dashboard is the beige end state from the first render: no dark fade, no glitch, no scrambling, no lockout. The OS-only signal `usePrefersReducedMotion()` is passed separately to the globe as `osReduced`. `lib/reducedMotion.ts`'s `getMotionVariant` covers preloader phases only; it has no atmosphere cases.

This is a different design from the old one, which kept the phase sequence running and swapped the glitch for a static "SIGNAL LOST" frame. In the shipped design the reduced-motion visitor skips the atmosphere phases entirely, which satisfies "no shake, no tears, no flashing" by not rendering the effects at all.

### Once per visit (real)

There is no atmosphere-specific completion flag. The once-per-visit behaviour comes from the preloader:

- `markCtaActivated()` (in `lib/visitStorage.ts`) is called when the Preloader hands over. `ACTIVATE_CTA` starts the timer.
- On a reload, `resolveMountRoute` returns `"dashboard"` because `hasActivatedCta()` is true, and `phaseMountState("dashboard")` returns `beigeEndState` (stopped timer). `useAtmosphere` sees `startedAt === null` and returns beige.

A reload mid-opening therefore goes to beige, which satisfies REQ-22.6. Completing the opening and reloading also lands on beige, so the observable result of REQ-22.4 and REQ-22.5 holds, though no flag records completion itself.

## Data Models

```typescript
// lib/atmosphere.ts
type AtmospherePhase = "warm" | "dark" | "glitch" | "recovery" | "beige";

// lib/phaseMachine.ts (preloader spec; narrower than AtmospherePhase)
type Phase = "preloader" | "warm" | "beige";
type OpeningTimerState =
  | { status: "stopped" }
  | { status: "running"; startedAt: number };
interface PhaseState { phase: Phase; timer: OpeningTimerState }

// components/dashboard/hooks.ts
interface Atmosphere { phase: AtmospherePhase; visual: AtmospherePhase; elapsedMs: number }
```

`OpeningTimerState` has no `paused` variant and no `pausedMs`. Pause is tracked inside `useAtmosphere` in a ref (`{ total, hiddenAt }`), not in shared state.

## Error Handling

| Failure | Handling |
|---|---|
| Timer state is `stopped` (reload, or the preloader has not handed over) | `startedAt` is `null`; `useAtmosphere` returns the beige end state with `elapsedMs` set to `totalMs`. |
| Non-finite or negative elapsed value reaches `phaseForElapsed` | Clamped to `0`; returns `warm`. Never throws. |
| Tab hidden and shown during the opening | Hidden time is subtracted, so the phase resumes where it stopped. Audio keeps playing (see gaps). |
| Calm mode or reduced motion on | `off` collapses the hook to `beige`. Toggling it off mid-opening resumes at the phase the running timer has reached. |
| Audio layer file missing, or `AudioContext` blocked | The engine fails silently; the phase sequence is unaffected. Both shipped layers (`warmHum`, `anomalyAudio`) have real files, so this covers a failed fetch or decode only. |
| Visitor clicks, taps or presses a key during the glitch | The capture div swaps the instruction to "You are no longer in control." until the phase ends. Disabled buttons fire no click of their own, which is why the capture div exists. |
| Keyboard press during the glitch | Not caught today: the capture div has `onKeyDown` but no `tabIndex`, so it cannot receive key events (tracked as an open task). Native `disabled` buttons are not focusable, so the keyboard cannot operate a control either. |
| Invalid `atmosphereConfig` (non-increasing starts) | Not detected. `phaseForElapsed` would return whichever branch matches first. |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

These properties describe the shipped pure logic. Properties 1, 2 and 3 have an inline assertion in `lib/__tests__/dashboard.property.test.ts` today, and Property 5 is covered there for length only. The rest have no test yet (see `tasks.md`, open work).

### Property 1: Phase is monotonic in elapsed time

For any elapsed times `a >= 0` and `d >= 0`, the index of `phaseForElapsed(a + d)` in the order `warm, dark, glitch, recovery, beige` is greater than or equal to the index of `phaseForElapsed(a)`.

**Validates: Requirements 15.4, 15.5**

### Property 2: Phase boundaries match the configured start times

For the shipped `atmosphereConfig`, `phaseForElapsed(0)` is `warm`, `phaseForElapsed(darkStartMs)` is `dark`, `phaseForElapsed(glitchStartMs)` is `glitch`, `phaseForElapsed(recoveryStartMs)` is `recovery`, and `phaseForElapsed(totalMs)` is `beige`. For any elapsed time strictly before a boundary, the result is the previous phase.

**Validates: Requirements 15.1, 15.4, 15.5, 20.2, 20.3**

### Property 3: The visual phase equals the real phase

For any `AtmospherePhase` `p`, `visualPhase(p)` equals `p`.

**Validates: Requirements 16.3**

### Property 4: Phase is total and safe on any numeric input

For any number `n`, including `NaN`, `Infinity` and negative values, `phaseForElapsed(n)` returns one of the five phases and does not throw. For any `n <= 0` or `NaN` it returns `warm`. For any `n >= totalMs` it returns `beige`.

**Validates: Requirements 15.4, 15.5**

### Property 5: Scrambling preserves length and non-alphanumeric characters

For any string `s` and any `rand` returning values in `[0, 1)`, `scrambleText(s, rand)` has the same code-point length as `s`, and every code point of `s` that is not `[A-Za-z0-9]` appears unchanged at the same index.

**Validates: Requirements 18.1**

### Property 6: Scrambling is the identity when inactive

For any string `s`, `ScrambleText` with `active = false` renders exactly `s`, and `useScrambled(s, false)` returns `s`.

**Validates: Requirements 18.3, 18.4**

### Property 7: Scrambling keeps the real text available to assistive technology

For any string `s`, `ScrambleText` with `active = true` renders a visually-hidden node whose text content equals `s`, and the scrambled node is `aria-hidden`.

**Validates: Requirements 18.5**

### Property 8: Glitch is the only phase that locks the interface

For any `AtmospherePhase` `p`, the dashboard locks (`glitch` is true) if and only if `p === "glitch"`. For any `p` other than `glitch`, no control is disabled by the lockout and `lockedAttempt` resets to `false`.

**Validates: Requirements 19.1, 19.2, 19.4, 21.1**

### Property 9: Beige is the end state whenever the timer is stopped or motion is off

For any `PhaseState` whose timer is `stopped`, and for any `PhaseState` when `off` is true, `useAtmosphere` returns `phase` `beige`, `visual` `beige`, and `elapsedMs` equal to `totalMs`.

**Validates: Requirements 21.3, 22.5, 22.6, 35.1**

### Property 10: Hidden time never counts toward elapsed time

For any start timestamp and any sequence of hidden intervals, the elapsed time reported after the tab becomes visible equals wall-clock time since start minus the sum of all hidden intervals.

**Validates: Requirements 22.1, 22.2**

## Known gaps and not built

These are called out so the gap is visible to whoever next works on this spec. Items marked "open task" appear in `tasks.md`.

**Architecture from the old design that was never built (and is not planned):**

- **Extended `lib/phaseMachine.ts`.** No `dark`/`glitch`/`recovery` phases in the reducer, no `TICK`/`TAB_HIDDEN`/`TAB_VISIBLE`/`SKIP_INTRO` events, no `paused` timer state, no `Phase_Change_Event` emission or `subscribe` export. The phase lives in `lib/atmosphere.ts` and `useAtmosphere`. (REQ-15.8, REQ-20.4)
- **`usePhaseState()` and `isInteractive`.** No `lib/phaseState.ts`, no `useSyncExternalStore` hook, no exported `isInteractive`. `DashboardShell` computes `glitch = atm.phase === "glitch"` locally. (REQ-15.7, REQ-15.10, REQ-19.3)
- **`lib/atmosphereOverlay.ts` and `ScreenOverlay.tsx`.** No canvas overlay, no `overlayForPhase`, no `Signal_Lost_Frame`. The glitch is the CSS `.glitch-overlay` in `app/dashboard.css`. (REQ-16.4, REQ-16.5, REQ-18.7 to 18.9)
- **Dashboard grain and vignette.** The warm and dark phases have no grain or vignette layer; the palette change is the only texture difference. Grain textures exist for the preloader and landing only. (REQ-16.4, REQ-16.5)
- **Seeded `scrambleText(text, scrambling, seed)`.** The real signature is `scrambleText(text, rand = Math.random)`. Scrambling is driven by an `active` prop on the component. (REQ-18.4)
- **Session-storage `openingCompleted`.** No `hasCompletedOpening()` or `markOpeningCompleted()`, no `VisitFlags.openingCompleted`. The preloader's `ctaActivated` flag covers the reload case. (REQ-22.4, REQ-22.5)
- **`lib/atmosphereAudio.ts`, `glitchBursts` and `recoveryHum`.** Never built. Two layers ship, `warmHum` and `anomalyAudio`; `anomalyAudio` covers both dark and glitch, and the crossfade is an inline effect. A separate `darkDrone` layer was built and then removed, because `anomalyAudio` already covered the dark phase. (REQ-17.1, REQ-17.2, REQ-17.10)
- **Skip intro.** No `SKIP_INTRO` event, no hook, no control. (REQ-15.10, REQ-22.8, REQ-22.9)
- **`getMotionVariant` for atmosphere phases and an `overlayForPhase` reduced variant.** `off` collapses to beige instead. (REQ-35.4)
- **`validateAtmosphereConfig` and the beige fallback.** There is no config validation. (REQ-15.9)
- **`returnToResponsiveMs`, `glitchDurationMs` and `audioCrossfadeMs` config fields.** The glitch duration is derived; the crossfade uses `audioConfig.crossfadeMs`; the return to responsive is immediate. (REQ-15.1)

**Real gaps in the shipped code (open tasks):**

- **Glitch lock-capture is not keyboard-reachable.** The same gap is tracked in `dashboard-layout/tasks.md` task 6; fixing it there fixes the locked-message behaviour for keys here.
- **Audio does not pause when the tab is hidden.** The timer pauses, but `warmHum` or `anomalyAudio` keeps playing unless the browser suspends the `AudioContext`. (REQ-22.3)
- **The 4 s CSS transition values are literals.** `--dt: 4s` in `app/dashboard.css` for `phase-dark` and `phase-recovery` is not read from `darkTransitionMs` and `recoveryRestoreMs`. Changing the config alone changes the elapsed-time boundaries but not the fade length. (REQ-15.2)
- **The 100 ms tick interval in `useAtmosphere` is a literal.** (REQ-15.2)
- **No dedicated tests.** No property-test file exists for `phaseForElapsed`, `visualPhase`, `scrambleText` or the `ScrambleText` component beyond the inline assertions in `lib/__tests__/dashboard.property.test.ts`.

**Behaviour that differs from the written requirement but is accepted:**

- Reduced motion and Calm mode skip the atmosphere phases entirely instead of keeping phase timing identical and swapping effects. See the implementation notes in `requirements.md` under Requirements 18, 21 and 35.

## Testing Strategy

**Today.** `lib/__tests__/dashboard.property.test.ts` holds the atmosphere assertions: monotonic phase ordering over 200 random runs, the five boundary values from `atmosphereConfig`, `visualPhase` as identity, and a `scrambleText` length-preservation check over arbitrary strings. `lib/__tests__/timerNotStarted.property.test.ts` covers the narrow `phaseReducer` (`ACTIVATE_CTA` starts the timer once and other events are no-ops).

**Planned (open tasks).** Dedicated property files for Properties 1 to 5 under `lib/__tests__/`, using `fast-check` with at least 100 runs and the tag `Feature: atmosphere-sequence, Property {n}: {title}`. Properties 6 to 10 involve React and timers; they need `@testing-library/react` and a jsdom environment, which the repo does not configure, so they are not tracked as tasks. Property 10 can be tested without React by extracting the hidden-time arithmetic into a pure helper; that extraction is a refactor and is not requested here.

## Dependencies

No new dependencies. The sequence uses React state and effects, the Web Audio API through `lib/audioEngine.ts`, and plain CSS in `app/dashboard.css`. `fast-check` and `vitest` are already present for tests.
