# Design Document

## Overview

Accessibility and comfort (REQ-34 to REQ-40) is not one subsystem in the shipped app. It is five small pieces that sit next to the features they protect:

- a flash-safety model for the preloader turn-on (`lib/flashSafety.ts`),
- a reduced-motion hook with its own Calm mode store (`lib/reducedMotion.ts`),
- a remembered Sound choice (`lib/comfort.ts`),
- audio safety in the audio engine: a one-shot gain clamp and a mute that suspends the `AudioContext` (`lib/audioEngine.ts`),
- a two-button `Controls` component on the dashboard (`components/dashboard/Hud.tsx`), locked out during the glitch phase by `DashboardShell`.

This document describes the code as it ships. The original design of this spec was written before the build and described a larger architecture that was never built. It is listed under Known gaps so a reader does not look for code that is not there. The visual source of truth is the Figma file `ZrjI3rmt9icDvWkBMrl7qI` (see `.kiro/steering/figma.md`). The dashboard Controls, the focus outlines and both palettes were built to match those frames. Where this document and Figma or the shipped code disagree, Figma and the code are correct.

Design goals, matching what the code does:

1. **Two storage modules, no shared owner.** Sound lives in `lib/comfort.ts`. Calm mode lives in `lib/reducedMotion.ts`. Each has one key, one default, an in-memory fallback and a `useSyncExternalStore` hook. There is no unified module.
2. **Reduced motion means a finished, beige dashboard.** Under Calm mode or the operating-system setting, `useAtmosphere` returns the end state, so the dark phase, the glitch and the scrambled text never appear. The motion is not replaced by a still frame. It is removed.
3. **Mute is a suspended `AudioContext`.** There is no master gain. `setMuted(true)` suspends the context, which silences every Web Audio layer at once, without touching any layer gain.
4. **Total lockout in the glitch.** Every control disables during the glitch phase. The only accessibility concession is a message ("You are no longer in control.") for captured pointer attempts.
5. **Fail toward silence and calm.** A throwing `localStorage` falls back to memory. A missing `matchMedia` counts as full motion. A blocked or missing `AudioContext` makes audio calls no-ops.

## Architecture

The real file layout for this spec. Nothing outside this list implements REQ-34 to REQ-40.

```
lib/flashSafety.ts          (turn-on flash timeline, WCAG 2.3.1 window check, saturated-red check; asserts at module load)
lib/reducedMotion.ts        (Calm mode store, matchMedia reading, useReducedMotionMode / useCalmMode / usePrefersReducedMotion,
                             MotionVariant, ANIMATED_PHASES, getMotionVariant for preloader phases only)
lib/comfort.ts              (Sound choice store, useSoundOn)
lib/audioEngine.ts          (clampOneShotGain, setMuted via AudioContext.suspend/resume)
components/dashboard/Hud.tsx            (Controls: Sound + Calm mode; ZoomControls)
components/dashboard/DashboardShell.tsx (locked flag, Lock_Capture, setMuted effect, data-calm attribute)
components/dashboard/hooks.ts           (useAtmosphere: the `off` argument returns the beige end state)
components/preloader/TurnOnSequence.tsx(reduced-motion fade, calls assertFlashSafety)
app/globals.css             (palette custom properties, :focus-visible, preloader and landing reduced-motion blocks)
app/dashboard.css           (--d-* palettes, .dash focus outline, .d-btn, .glitch-lock-capture, glitch reduced-motion block)
config/opening.config.ts    (preloaderConfig.maxFlashesPerSecond, reducedMotionFadeMs, calmModeStorageKey, oneShotMaxDbAboveAmbient;
                             comfortConfig.soundStorageKey)
content/settings.json       (dashboard.soundOn, soundOff, calmMode, instructions.locked)
```

```mermaid
flowchart TD
  Cfg[config/opening.config.ts] --> FS[lib/flashSafety.ts]
  Cfg --> RM[lib/reducedMotion.ts]
  Cfg --> CF[lib/comfort.ts]
  FS -->|assertFlashSafety| TOS[TurnOnSequence]
  RM -->|useReducedMotionMode| TOS
  RM -->|useReducedMotionMode| LD[Landing / Preloader / LoadingScreen / AnomalyMeter]
  RM -->|useCalmMode, useReducedMotionMode, usePrefersReducedMotion| DS[DashboardShell]
  CF -->|useSoundOn| DS
  DS -->|reduced| ATM[useAtmosphere off=reduced]
  DS -->|setMuted !soundOn| AE[AudioEngine]
  DS -->|soundOn, calm, locked| CTL[Controls in Hud.tsx]
  DS -->|glitch only| CAP[.glitch-lock-capture]
```

**Why there are two storage modules.** `lib/reducedMotion.ts` already owned Calm mode storage when Sound storage was added. It also needs the same `storage` event and `matchMedia` subscription as the Calm toggle, so Calm stayed there. The Sound choice has no such coupling and got a small module of its own. Merging them would be a refactor with no behaviour change, so it was not done.

**Why mute suspends the `AudioContext`.** `AudioEngine` creates one `GainNode` per layer and connects each straight to `ctx.destination`. Every layer is a Web Audio source, so suspending the context silences all of them, and resuming restores them without touching `crossfade`, `setAmbientGain` or `playOneShot` state. A master gain node would give a short ramp instead of an instant cut, but it was never needed to ship.

**Why the lockout reverses the original design.** The original design placed `Controls` outside an inert wrapper so they stayed operable in the glitch. The product owner reversed that: the glitch is meant to take control away from the visitor, and the only way out is the 15 second timer. The details are in `.kiro/specs/dashboard-layout/design.md` (Glitch-phase lockout) and the atmosphere-sequence spec.

### Flash safety (REQ-34)

`lib/flashSafety.ts` is a pure module. It reads the turn-on stage durations from `preloaderConfig.turnOnStagesMs` and produces one `FlashEvent` for each stage that causes a luminance change.

```typescript
export interface FlashEvent { atMs: number; stage: TurnOnStage; colour: FlashColour }

// Stage order: black, line, expand, static, stabilise.
// "black" is the starting state, so it adds no flash. line, expand, static and stabilise each add one,
// at the sum of the durations of the stages before it. Colour is always neutral phosphor white (235, 235, 235).
export function buildFlashTimeline(input = preloaderConfig): FlashEvent[];

// Largest count of events inside any half-open window [t, t + windowMs). Windows are anchored on each event.
export function maxFlashesInAnyWindow(timeline, windowMs): number;

// True when red is the maximum channel, exceeds both others, and saturation (max - min) / max is above 0.5.
export function isSaturatedRed(c: FlashColour): boolean;

// Throws if maxFlashesInAnyWindow(timeline, 1000) > preloaderConfig.maxFlashesPerSecond (3), or any event is saturated red.
export function assertFlashSafety(timeline = buildFlashTimeline(), maxPerSecond = preloaderConfig.maxFlashesPerSecond): void;

assertFlashSafety(); // runs at module load
```

`TurnOnSequence.tsx` also calls `assertFlashSafety()` in a mount effect, so a bad configuration throws in development. The thrown message names the flash count and the limit (flash count) or the onset time and stage (red). It does not name the start of the offending window.

**Scope.** The check covers only the preloader turn-on. The landing cut, the CTA cut and the glitch phase are not part of any checked timeline. The glitch phase has no brightness flashing by design: `.glitch-overlay` draws scanlines and three slowly displaced bars, and `.d-jit` moves text by 1 px (see the comment above the glitch rules in `app/dashboard.css`). The static red loading screen is a steady colour with no animation on it.

### Reduced motion and Calm mode (REQ-35)

`lib/reducedMotion.ts` holds the Calm store and the hooks.

```typescript
// Calm store: localStorage under preloaderConfig.calmModeStorageKey ("calmMode"), "1" = on, in-memory fallback.
export function getCalmMode(): boolean;           // false during SSR
export function setCalmMode(on: boolean): void;   // writes memory, then localStorage, then notifies listeners

export function isReducedMotion(prefersReduce: boolean, calm: boolean): boolean; // prefersReduce || calm (pure)

export function useReducedMotionMode(): boolean;   // matchMedia OR Calm; server snapshot false
export function useCalmMode(): boolean;            // Calm toggle only (the button state)
export function usePrefersReducedMotion(): boolean;// matchMedia only

export type MotionVariant = { kind: "full" } | { kind: "fade"; durationMs: number } | { kind: "none" };
export const ANIMATED_PHASES = ["turnOn", "loading", "ctaReady"] as const;
export function getMotionVariant(phase: PreloaderPhase, reduced: boolean): MotionVariant;
```

All three hooks use one `subscribe` function. It registers the Calm listener set, the `matchMedia` `change` listener (with the legacy `addListener` fallback) and a `window` `storage` listener filtered to the Calm key. `getMediaQueryList` returns `null` when `matchMedia` is missing or throws, which counts as full motion.

`getMotionVariant` covers preloader phases only. Under reduced motion `turnOn` and `ctaReady` return a fade of `preloaderConfig.reducedMotionFadeMs` (400 ms), `loading` returns no motion (the rotating message swaps text with no transition) and `activating` and `done` always return no motion. It is not a cross-app registry. The landing page, the meter and the dashboard each read `useReducedMotionMode` directly and decide for themselves.

**Dashboard behaviour.** `DashboardShell` reads three values: `calm` (`useCalmMode`), `reduced` (`useReducedMotionMode`) and `osReduced` (`usePrefersReducedMotion`). It passes `reduced` to `useAtmosphere(state, reduced)`. When `off` is true, `useAtmosphere` returns `{ phase: "beige", visual: "beige", elapsedMs: atmosphereConfig.totalMs }`, which is the finished dashboard: beige palette, meter at its stable reading, no flicker and no glitch. Because the glitch never starts, the lockout in the next section never applies. `osReduced` (not `calm`) goes to the globe, which stops auto-rotation, inertia and jitter. Calm mode alone does not stop the globe spinning.

**Reduced-motion CSS.** The stylesheets switch off animation with media queries only: the preloader and `.turnon-noise` and `[class*="preloader-"]` blocks and the landing and CRT blocks in `app/globals.css`, and `.glitch-overlay i`, `.dash.is-glitch .d-jit` and `.d-meter-fill` in `app/dashboard.css`. `DashboardShell` sets `data-calm="true|false"` on `.dash`, but no stylesheet selects it. There is no `.calm` class.

### Controls and the glitch lockout (REQ-36, REQ-38)

`Controls` is a presentational component. The state, the storage calls and the lock all live in `DashboardShell`.

```typescript
export function Controls(props: {
  soundOn: boolean; calm: boolean;
  locked: boolean;            // true during the glitch phase
  onSound: () => void; onCalm: () => void;
}): JSX.Element;
// <div className="d-controls">
//   <button type="button" className="d-btn" aria-pressed={soundOn} data-on={soundOn} disabled={locked} onClick={onSound}>
//     {soundOn && <span className="d-btn-dot" aria-hidden="true" />}{soundOn ? d.soundOn : d.soundOff}</button>
//   <button type="button" className="d-btn" aria-pressed={calm} data-on={calm} disabled={locked} onClick={onCalm}>{d.calmMode}</button>
// </div>
```

`DashboardShell` wires it as follows:

```typescript
const soundOn = useSoundOn();
const calm = useCalmMode();
useEffect(() => { getSharedAudioEngine().setMuted(!soundOn); }, [soundOn]);   // REQ-36
// ...
<Controls soundOn={soundOn} calm={calm} locked={glitch}
          onSound={() => setSoundOn(!soundOn)} onCalm={() => setCalmMode(!calm)} />
{glitch && <div className="glitch-lock-capture" aria-hidden="true" onPointerDown={onLockedAttempt} onKeyDown={onLockedAttempt} />}
{glitch && <div className="glitch-overlay" aria-hidden="true"><i /><i /><i /></div>}
```

`glitch` is `atm.phase === "glitch"`. The `lockedAttempt` state turns true on a captured event, selects `settings.dashboard.instructions.locked` ("You are no longer in control.") as the instruction while `glitch` holds, and resets in an effect when `glitch` turns false. A disabled `<button>` fires no click, so the capture div is the only way to notice an attempt. It is `position: absolute; inset: 0; z-index: 50`, above the controls (`.d-area-*` use z-index 2) and the overlay (z-index 40). The overlay has `pointer-events: none` and `aria-hidden="true"`.

`ZoomControls` follows the same rule (`disabled={atMin || locked}` and `disabled={atMax || locked}`).

Because the buttons are native, Enter and Space activate them. The Tab order is the DOM order. During the glitch the disabled buttons leave the Tab order.

### Focus and contrast (REQ-38, REQ-39)

Focus outlines come from four rules:

| Where | Rule |
| --- | --- |
| `app/globals.css` | `:focus-visible { outline: 3px solid var(--focus-ring); outline-offset: 3px; }`. `--focus-ring` is set per palette (`--warm-focus`, `--dark-focus`, `--preloader-focus`, `#ffffff` for the landing). |
| `app/dashboard.css` | `.dash *:focus-visible { outline: 2px solid var(--d-accent); outline-offset: 2px; }`. `--d-accent` is `#b02921` in the warm palette and `#ff9b5e` in the dark palette. |
| `app/globals.css` | `.landing-prompt:focus-visible { outline: 2px solid #fff; outline-offset: 6px; }` |
| `app/dashboard.css` | `.ov-thumb:focus-visible` and `.ov-panel *:focus-visible`: 2 px `#2a251e` on the place overlay |

Palettes are CSS custom properties switched by one class on the root: `phase-warm`, `phase-dark`, `phase-glitch`, `phase-recovery`, `phase-beige` on `.dash` (`--d-*` in `app/dashboard.css`) and `phase-landing` and the preloader palettes in `app/globals.css`. Nothing measures contrast. See Known gaps.

### Remembered choices (REQ-40)

```typescript
// lib/comfort.ts: Sound
let soundMemory = true;
function readSound(): boolean {
  try {
    const stored = window.localStorage.getItem(comfortConfig.soundStorageKey);   // "soundOn"
    if (stored !== null) return stored !== "0";
  } catch { /* use memory */ }
  return soundMemory;
}
export function setSoundOn(on: boolean): void;      // memory, then localStorage ("1" / "0"), then notify listeners
export function useSoundOn(): boolean;              // useSyncExternalStore(subscribe, readSound, () => true)
```

Calm mode uses the same pattern in `lib/reducedMotion.ts` with the key `preloaderConfig.calmModeStorageKey` and the opposite parsing (`stored === "1"`), so an unrecognised value means Sound on and Calm off. Defaults are Sound on and Calm off. `lib/comfort.ts` notifies only same-tab listeners (a module-level `Set`). `lib/reducedMotion.ts` also listens for the `storage` event on its key.

`resolveMountRoute(flags)` in `lib/visitStorage.ts` takes `{ turnOnPlayed, ctaActivated }` and returns `"dashboard"`, `"loading"` or `"turnOn"`. It has no Skip input and no `localStorage` input. `visitStorage.ts` is `sessionStorage` and per visit, while the two comfort stores are `localStorage` and per browser.

### Audio safety (REQ-37)

```typescript
export function clampOneShotGain(ambientGain: number, requestedGain: number, maxDb: number): number {
  return Math.min(requestedGain, ambientGain * Math.pow(10, maxDb / 20));
}
```

`playOneShot(id, maxDbAboveAmbient = preloaderConfig.oneShotMaxDbAboveAmbient)` applies it. The ambient level is the loudest currently playing looping layer, or `audioConfig.defaultAmbientGain` when none plays. `setMuted(muted)` calls `ctx.suspend()` or `ctx.resume()` inside a try/catch and returns early when there is no context.

`unlock()` (called from the CTA handler) resumes a suspended context. The dashboard's `setMuted` effect runs after that, when the dashboard mounts, so the stored Sound choice is applied from then on. The pre-click hiss is an `HTMLAudioElement` and is outside the Web Audio graph. Audio file sizes are checked by `scripts/check-asset-budget.ts` (`npm run check:assets`). Loudness is not checked.

## Components and Interfaces

| Component / module | Responsibility | Key exports |
| --- | --- | --- |
| `lib/flashSafety.ts` | Turn-on flash timeline and the 3-per-second and no-red assertion | `buildFlashTimeline`, `maxFlashesInAnyWindow`, `isSaturatedRed`, `assertFlashSafety`, types `FlashEvent`, `FlashColour`, `TurnOnStage` |
| `lib/reducedMotion.ts` | Calm mode store, reduced-motion hooks, preloader motion variants | `getCalmMode`, `setCalmMode`, `isReducedMotion`, `useReducedMotionMode`, `useCalmMode`, `usePrefersReducedMotion`, `getMotionVariant`, `ANIMATED_PHASES`, `MotionVariant` |
| `lib/comfort.ts` | Sound choice store | `setSoundOn`, `useSoundOn` |
| `lib/audioEngine.ts` | Layer gains, one-shot clamp, mute | `AudioEngine.setMuted`, `clampOneShotGain`, `getSharedAudioEngine` |
| `components/dashboard/Hud.tsx` | The Sound and Calm mode buttons, and the zoom buttons | `Controls`, `ZoomControls` |
| `components/dashboard/DashboardShell.tsx` | Reads the three hooks, applies mute, owns the lock and the Lock_Capture | `DashboardShell` |
| `components/dashboard/hooks.ts` | Returns the beige end state when `off` is true | `useAtmosphere` |
| `components/preloader/TurnOnSequence.tsx` | Turn-on with a fade under reduced motion, runs the flash check | default export |

## Data Models

```typescript
// Stored values (localStorage)
//   "soundOn"   : "1" | "0"     (missing => on)
//   "calmMode"  : "1" | "0"     (missing => off)

type FlashColour = { r: number; g: number; b: number };
type FlashEvent = { atMs: number; stage: "black" | "line" | "expand" | "static" | "stabilise"; colour: FlashColour };

type MotionVariant =
  | { kind: "full" }
  | { kind: "fade"; durationMs: number }
  | { kind: "none" };

// Config (config/opening.config.ts)
//   preloaderConfig.maxFlashesPerSecond       = 3
//   preloaderConfig.reducedMotionFadeMs       = 400
//   preloaderConfig.calmModeStorageKey        = "calmMode"
//   preloaderConfig.oneShotMaxDbAboveAmbient  = 6
//   comfortConfig.soundStorageKey             = "soundOn"
```

`content/settings.json` `dashboard` block holds the labels as flat strings: `soundOn`, `soundOff`, `calmMode`, and `instructions.locked`. There is no `controls.sound`, `controls.calm` or `controls.skip` object.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system, essentially a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

These properties apply only to the pure parts of the module set: the flash model, the motion mapping, the gain clamp and the storage round trip. The Controls and the Lock_Capture are UI and are covered by a manual pass instead. Only Property 4 has a test today.

### Property 1: Flash window count never exceeds the limit for the configured timeline

For any turn-on stage duration table where `maxFlashesInAnyWindow(buildFlashTimeline(input), 1000)` is at most `maxFlashesPerSecond`, `assertFlashSafety(buildFlashTimeline(input))` does not throw. For any table where it is greater, `assertFlashSafety` throws.

**Validates: Requirements 34.1, 34.2, 34.4**

### Property 2: Saturated red is always rejected, neutral white never is

For any `FlashColour`, `assertFlashSafety` on a timeline that contains it throws if and only if `isSaturatedRed(colour)` is true (given the flash count is within the limit). `buildFlashTimeline` produces only colours for which `isSaturatedRed` is false.

**Validates: Requirements 34.3**

### Property 3: Motion variant is defined for every phase and motion-free when reduced

For any `PreloaderPhase` and any boolean `reduced`, `getMotionVariant(phase, reduced)` returns a defined `MotionVariant`. When `reduced` is true the result is never `{ kind: "full" }`. When `reduced` is false it is `{ kind: "full" }` for `turnOn`, `loading` and `ctaReady`, and `{ kind: "none" }` for the others.

**Validates: Requirements 35.1, 35.2**

### Property 4: One-shot gain never exceeds the clamp

For any non-negative `ambientGain`, `requestedGain` and any `maxDb`, `clampOneShotGain(ambientGain, requestedGain, maxDb)` is at most `requestedGain` and at most `ambientGain * 10^(maxDb / 20)`, and equals the smaller of the two.

**Validates: Requirements 37.1, 37.2**

### Property 5: Reduced-motion combination is a logical OR

For any booleans `prefersReduce` and `calm`, `isReducedMotion(prefersReduce, calm)` equals `prefersReduce || calm`.

**Validates: Requirements 35.3, 35.4**

### Property 6: Sound and Calm choices round-trip, including when storage throws

For any boolean `on`, after `setSoundOn(on)` the value read by `useSoundOn` equals `on`, and after `setCalmMode(on)` `getCalmMode()` equals `on`. This holds whether `localStorage` works or every call throws (the in-memory value is then returned).

**Validates: Requirements 40.1, 40.2, 40.5**

### Property 7: Unrecognised stored values fall back to the default

For any stored string `s`, the Sound store returns off if and only if `s === "0"`, and the Calm store returns on if and only if `s === "1"`. A missing value gives Sound on and Calm off.

**Validates: Requirements 40.3, 40.4**

## Error Handling

| Failure | Handling |
| --- | --- |
| Turn-on timings exceed 3 flashes per second, or a flash is saturated red | `assertFlashSafety` throws at module load and again in `TurnOnSequence`'s mount effect. The message names the count and limit or the onset time and stage. |
| `localStorage` throws or is unavailable | Reads return the in-memory value. Writes update memory first, so the current page load stays consistent. No error reaches the caller. |
| Stored value unrecognised | Sound: anything but `"0"` is on. Calm: anything but `"1"` is off. The next write overwrites it. |
| `window.matchMedia` missing or throws | `getMediaQueryList` returns `null`, so the operating-system preference counts as false. |
| Server render and hydration | `getServerSnapshot` returns full motion (`false`) and Sound on (`true`). The client value replaces it after hydration. |
| No `AudioContext`, or the browser blocks audio | `setMuted` returns early. Layer playback is a silent no-op. |
| `suspend()` or `resume()` throws | Caught and ignored in `setMuted`. |
| Glitch phase attempt on a disabled control | The `disabled` button fires nothing. The Lock_Capture receives `pointerdown` and the instruction text becomes "You are no longer in control." until the glitch ends. |
| Glitch phase key press | Not caught (see Known gaps). |

## Testing Strategy

**Existing coverage.** One test file touches this spec: `lib/__tests__/clampOneShotGain.property.test.ts` (Property 4). `lib/__tests__/turnOnOncePerVisit.property.test.ts` and `timerNotStarted.property.test.ts` cover neighbouring per-visit logic in `lib/visitStorage.ts` and the phase and preloader machines, not the comfort modules. There are no tests for `flashSafety`, `reducedMotion`, `comfort`, `setMuted`, `Controls` or the Lock_Capture.

**Library.** Property tests use `fast-check` with `vitest` (both are already dependencies), at least 100 runs each, tagged `Feature: accessibility-comfort, Property N: {title}`.

**Why property testing fits some of this and not the rest.** Properties 1 to 7 are pure functions or small stores with wide input spaces. Controls, focus outlines, the lock-capture div and reduced-motion CSS are UI and stylesheet facts. They need a browser, and the repo has no browser or component-test setup beyond `@testing-library/react` being installed.

**Recommended tests, none yet written (except Property 4):**

- Properties 1, 2, 3, 5, 6, 7 as property tests under `lib/__tests__/`. Properties 6 and 7 need `vi.resetModules()` and a stubbed `window.localStorage`, as `turnOnOncePerVisit.property.test.ts` does for `sessionStorage`.
- A contrast test that reads colours from `app/globals.css` and `app/dashboard.css` and checks the declared foreground and background pairs in both palettes. This would also make the comment at the top of `app/globals.css` true.
- A render test of `Controls` and `ZoomControls` asserting `disabled` equals `locked`.

**Manual pass.**

1. Turn on Calm mode on the dashboard and reload. Confirm the dashboard is beige, with no flicker, dark phase or glitch.
2. Toggle Sound off and reload. Confirm it stays off, and note that the landing and preloader audio ignore it.
3. During the glitch phase click Sound, Calm mode, Zoom in, Zoom out and the globe. Confirm every button is disabled and the instruction becomes "You are no longer in control." Repeat with the keyboard and confirm the known gap.
4. Tab through the dashboard in the warm and dark palettes and confirm a visible outline on every control.
5. Set the operating system to reduced motion and confirm the CRT turn-on becomes a fade and the globe stops spinning.

## Known gaps / what the earlier design got wrong

These are listed so a reader of the old design, the old tasks or the dev spec does not look for code that is not there.

- **No Skip intro control.** `Controls` has two buttons. No `SKIP_INTRO` event, no stored Skip choice, no Skip routing in `resolveMountRoute`. Removed from scope.
- **No `Master_Gain`, `isMuted`, `setCalmFactor` or Calm volume factor.** Calm mode does not lower audio. Mute suspends the `AudioContext`.
- **The pre-click hiss and `setMuted`.** The static hiss is an `HTMLAudioElement` and `setMuted` cannot silence it. It stops at the CTA click anyway.
- **No `lib/comfortStorage.ts`, `ComfortChoices` or `COMFORT_DEFAULTS`.** Two modules, `lib/comfort.ts` and `lib/reducedMotion.ts`, own the two choices. `comfortStorageKeys`, `calmVolumeFactor`, `contrastCheckedPairs` and `referenceLoudnessLufs` do not exist in `config/opening.config.ts`. It has `comfortConfig.soundStorageKey` and `preloaderConfig.calmModeStorageKey`.
- **No combined flash check.** `lib/flashSafety.ts` has no `combineFlashTimelines`, `buildCombinedTimeline` or `assertCombinedFlashSafety`. Only the preloader turn-on is checked.
- **No `ANIMATION_REGISTRY` or `reducedVariantFor`.** `getMotionVariant` and `ANIMATED_PHASES` cover preloader phases only.
- **No `.calm` class and no use of `data-calm`.** `DashboardShell` sets the attribute and nothing reads it. Calm mode removes motion through `useAtmosphere`, not CSS. Dashboard CSS motion (hover label opacity transition, the 4 s recovery colour transition, `.d-meter-fill`) is not switched off by Calm mode, only by the operating-system media query where a rule exists. In practice the recovery transition does not run because Calm returns the beige end state.
- **No "signal lost" frame.** Under reduced motion the glitch is skipped, not replaced by a still frame. The meter and the timer do not tell the same story: the dashboard shows the finished state.
- **Globe ignores Calm mode.** The globe takes `osReduced`, so Calm mode alone does not stop auto-rotation.
- **No `lib/contrastCheck.ts`, no contrast test, no `--controls-fg` or `--signal-lost-fg` tokens.** The comment at the top of `app/globals.css` cites `components/preloader/__tests__/contrast.test.ts`, which does not exist. No ratio, including for the disabled-button state (`opacity: 0.4`), has been measured.
- **No `lib/keyboardAudit.ts`, `scripts/keyboard-audit.ts`, `scripts/check-a11y.ts` or `scripts/check-audio-file.ts`.** The npm scripts are `dev`, `build`, `lint`, `test`, `typecheck`, `validate:places`, `build:places` and `check:assets`. There is no `check:audio`, `check:a11y` or `audit:keyboard`.
- **No `.kiro/hooks/audio-file-check.json` or `component-a11y-check.json`.** `.kiro/hooks/` holds only `protect-guardrails.json` and `validate-place.json`, both for content guardrails.
- **No loudness check.** Audio files are only size-checked against the 3 MB audio budget by `check:assets`.
- **The lock-capture div is not keyboard-focusable.** The JSX has no `tabIndex`, and the div is not an ancestor of the focused element, so its `onKeyDown` can never fire from a keyboard. The comment above `.glitch-lock-capture` in `app/dashboard.css` says it is focusable, which is wrong. A key press during the glitch shows no Locked_Attempt_Message. Pointer and touch attempts do. Recorded in `.kiro/specs/dashboard-layout/design.md`, Known gaps.
- **Stored Sound is applied late.** `lib/comfort.ts` is read only by `DashboardShell`. A visitor whose stored Sound is off hears the landing, preloader music and warm hum until the dashboard mounts and `setMuted(true)` runs. `setMuted` is also a no-op when no `AudioContext` exists yet and is not re-applied later except when `soundOn` changes.
- **No cross-tab sync for Sound.** `lib/comfort.ts` has no `storage` listener. Calm mode does.
- **Stored Calm is applied after hydration.** The server snapshot is full motion, so the first server-rendered paint is not calm.
- **Sound and Calm mode are only on the dashboard.** There is no Sound control on the landing page or in the preloader.
