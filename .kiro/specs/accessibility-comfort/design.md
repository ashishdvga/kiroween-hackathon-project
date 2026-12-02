# Design Document

## Overview

Accessibility and comfort (REQ-34 to REQ-40) turns the opening from "built to look unsettling" into "built to look unsettling and still be safe, quiet-able, and operable." Three things are genuinely new: a `Controls` component with Sound, Calm mode and Skip intro buttons; a `Master_Gain` node and `Mute_State` in `AudioEngine`; and `lib/comfortStorage.ts`, one module that owns all three persisted choices and replaces the ad hoc Calm storage in `lib/reducedMotion.ts`. Everything else — the flash-safety model, the reduced-motion hook, the palette custom properties, the phase reducer, the glitch overlay — already exists from the preloader, atmosphere-sequence and anomaly-meter specs and is reused or lightly extended here, never reimplemented.

Design goals, in priority order:

1. **One flash model, every timeline.** `lib/flashSafety.ts`'s `maxFlashesInAnyWindow`/`isSaturatedRed` already work on an arbitrary `FlashEvent[]`. This spec adds a combiner that merges the landing cut, preloader turn-on, CTA cut and atmosphere glitch timelines into one, instead of writing a second flash checker.
2. **Comfort state is three booleans, one owner.** Sound, Calm mode and Skip each have exactly one storage key, one default, one in-memory fallback, and one place they are read and written: `lib/comfortStorage.ts`. `lib/reducedMotion.ts` stops owning Calm mode storage and reads it from `comfortStorage` instead.
3. **Mute is a hard floor, not a volume.** `Master_Gain` sits between every layer `GainNode`/one-shot and the destination. Muting sets it to 0; nothing upstream needs to know mute happened.
4. **Controls are exempt from everything that would hide or disable other things.** The glitch interactivity gate (`isInteractive`, atmosphere-sequence) and the glitch `ScrambleText` pass both explicitly skip the `Controls` subtree, rather than Controls having to defend against being caught by a general-purpose block.
5. **Fail toward the calmer state.** A corrupt stored value falls back to its documented default; a thrown `localStorage` call falls back to memory; an invalid contrast pair fails the check loudly at build/test time rather than shipping silently.

## Architecture

```
components/dashboard/Controls.tsx            (new: Sound, Calm, Skip buttons under the globe)
components/dashboard/DashboardShell.tsx       (extended: mounts Controls, applies Calm_Class, exempts Controls from the glitch inert wrapper)
components/preloader/Preloader.tsx            (extended: Sound control reachable during preloader, per REQ-36.13)

lib/comfortStorage.ts                         (new: Sound/Calm/Skip read+write, in-memory fallback, cross-tab sync, defaults)
lib/reducedMotion.ts                          (modified: delegates Calm storage to comfortStorage; unchanged hook shape)
lib/flashSafety.ts                            (extended: combineFlashTimelines, used by the new combined check)
lib/audioEngine.ts                            (extended: Master_Gain node, mute()/setCalmFactor(), every layer/one-shot routes through it)
lib/contrastCheck.ts                          (new: shared contrast-ratio function + the declared checked-pairs table, used by both palettes' tests)
lib/keyboardAudit.ts                          (new: pure helpers — tabbable element list, inert-state predicate — used by the automated audit)

app/globals.css                               (extended: root .calm class disables keyframe animation/transition globally; Controls + focus-ring contrast tokens)
config/opening.config.ts                      (extended: comfortStorageKeys, calmVolumeFactor, contrastCheckedPairs)
content/settings.json                         (extended: controls.sound/.calm/.skip labels)
```

**Why `combineFlashTimelines` lives in `flashSafety.ts` and not a new module.** The combination step (concatenate, offset by each source's start time, keep sorted) is a 10-line pure function operating on the same `FlashEvent[]` shape `flashSafety.ts` already defines. Splitting it into its own file would mean importing `isSaturatedRed`/`maxFlashesInAnyWindow` right back into that new file for the assert step; keeping it here means `assertCombinedFlashSafety` can reuse both without a new dependency edge.

**Why `comfortStorage.ts` is a new module rather than extending `visitStorage.ts`.** `visitStorage.ts` is `sessionStorage`-backed and deliberately per-visit (REQ-3). Comfort choices are `localStorage`-backed and persist across visits (REQ-40). The two modules share a pattern (try/catch, in-memory `Map` fallback) but must not share a backing store, so `comfortStorage.ts` repeats the pattern against `localStorage` rather than importing `visitStorage.ts`'s `sessionStorage` calls.

**Why Master_Gain is one node per `AudioEngine` instance, not per layer.** Every layer `GainNode` already carries its own ambient level (`setAmbientGain`). Mute and Calm mode are visitor-wide settings that must not disturb the per-layer levels a crossfade is mid-ramp on, so they are expressed as a second multiplicative stage: `destination ← masterGain ← layerGain ← source`. Muting or lowering `masterGain` never touches a `layerGain` value, so a crossfade that is running when mute is toggled resumes at the same relative balance when unmuted.

### Combined flash timeline (REQ-34.1, REQ-34.4, REQ-34.8)

```typescript
// lib/flashSafety.ts (extended)
export interface TimelineSegment {
  id: string;
  /** Offset in ms added to every event's atMs before merging. */
  startAtMs: number;
  events: readonly FlashEvent[];
}

/** REQ-34.1, REQ-34.4: concatenate segments, offsetting each by its startAtMs, then sort. */
export function combineFlashTimelines(segments: readonly TimelineSegment[]): FlashEvent[] {
  return segments
    .flatMap((seg) => seg.events.map((e) => ({ ...e, atMs: e.atMs + seg.startAtMs })))
    .sort((a, b) => a.atMs - b.atMs);
}

/**
 * REQ-34.1: the four segments, in the order they occur in a visit.
 * `landing` and `cta` are each a single flash event at their cut (hard cut to
 * black/beige counts as one luminance change). `preloader` reuses
 * buildFlashTimeline(); `glitch` is supplied by the atmosphere-sequence
 * overlay module. Start offsets come from config/opening.config.ts.
 */
export function buildCombinedTimeline(
  input: {
    landingCut: readonly FlashEvent[];
    preloaderTurnOn: readonly FlashEvent[];
    ctaCut: readonly FlashEvent[];
    glitch: readonly FlashEvent[];
    reducedMotion: boolean;
  },
  offsets: Readonly<Record<"landing" | "preloader" | "cta" | "glitch", number>>,
): FlashEvent[] {
  return combineFlashTimelines([
    { id: "landing", startAtMs: offsets.landing, events: input.landingCut },
    { id: "preloader", startAtMs: offsets.preloader, events: input.preloaderTurnOn },
    { id: "cta", startAtMs: offsets.cta, events: input.ctaCut },
    // REQ-34.8: under reduced motion the glitch segment contributes zero flashes.
    { id: "glitch", startAtMs: offsets.glitch, events: input.reducedMotion ? [] : input.glitch },
  ]);
}

/** REQ-34.2, REQ-34.3, REQ-34.6: same assert pattern as the preloader-only check, run on the combined timeline. */
export function assertCombinedFlashSafety(
  timeline: readonly FlashEvent[],
  maxPerSecond: number = preloaderConfig.maxFlashesPerSecond,
): void {
  const worst = maxFlashesInAnyWindow(timeline, 1000);
  if (worst > maxPerSecond) {
    const windowStart = worstWindowStart(timeline, 1000); // helper: first start index achieving `worst`
    throw new Error(
      `Flash safety: ${worst} flashes in the 1 s window starting at ${windowStart} ms exceeds the limit of ${maxPerSecond} (REQ-34.2, REQ-34.6).`,
    );
  }
  const red = timeline.find((e) => isSaturatedRed(e.colour));
  if (red) {
    throw new Error(`Flash safety: saturated red flash at ${red.atMs} ms (REQ-34.3).`);
  }
}
```

This module-load assertion runs once with the real combined timeline (landing cut + `buildFlashTimeline()` + CTA cut + the atmosphere-sequence glitch timeline), exactly like the existing preloader-only `assertFlashSafety()` call at the bottom of the file — a configuration mistake fails the dev server/build (REQ-34.6), not a visitor's browser. The static preloader red screen (REQ-34.7) is not part of any timeline: it contributes zero `FlashEvent`s because its background is a steady CSS colour with no `animation`/`transition` declared on `.preloader-screen`, which is asserted directly by a CSS unit test rather than modeled as a flash.

### Comfort storage (REQ-40)

```typescript
// lib/comfortStorage.ts
export type SoundChoice = "on" | "off";
export type CalmChoice = "on" | "off";
export type SkipChoice = "on" | "off";

export interface ComfortChoices {
  sound: SoundChoice;
  calm: CalmChoice;
  skip: SkipChoice;
}

/** REQ-40.9: documented defaults. */
export const COMFORT_DEFAULTS: ComfortChoices = { sound: "on", calm: "off", skip: "off" };

const memory = new Map<keyof ComfortChoices, string>();

function readChoice<K extends keyof ComfortChoices>(key: K, storageKey: string): ComfortChoices[K] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(storageKey);
  } catch {
    raw = memory.get(key) ?? null;
  }
  if (raw === null) raw = memory.get(key) ?? null;
  if (raw !== "on" && raw !== "off") return COMFORT_DEFAULTS[key]; // REQ-40.8
  return raw as ComfortChoices[K];
}

function writeChoice<K extends keyof ComfortChoices>(key: K, storageKey: string, value: ComfortChoices[K]): void {
  memory.set(key, value); // REQ-40.7: always kept in memory regardless of localStorage outcome.
  try {
    window.localStorage.setItem(storageKey, value); // REQ-40.2, REQ-40.8 (overwrite on next write)
  } catch {
    // Storage unavailable: memory above is the fallback for this page load.
  }
  listeners.forEach((l) => l());
}

export function getSound(): SoundChoice { return readChoice("sound", comfortStorageKeys.sound); }
export function getCalm(): CalmChoice { return readChoice("calm", comfortStorageKeys.calm); }
export function getSkip(): SkipChoice { return readChoice("skip", comfortStorageKeys.skip); }
export function setSound(v: SoundChoice): void { writeChoice("sound", comfortStorageKeys.sound, v); }
export function setCalm(v: CalmChoice): void { writeChoice("calm", comfortStorageKeys.calm, v); }
export function setSkip(v: SkipChoice): void { writeChoice("skip", comfortStorageKeys.skip, v); } // REQ-40.4 when v === "off"

const listeners = new Set<() => void>();
export function subscribeComfortChoices(onChange: () => void): () => void {
  listeners.add(onChange);
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || Object.values(comfortStorageKeys).includes(e.key as never)) onChange(); // REQ-40.10
  };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(onChange); window.removeEventListener("storage", onStorage); };
}
```

`readChoice`/`writeChoice` are the one place all three choices pass through, which is what makes REQ-40.1-40.9 a single, uniformly-tested code path instead of three near-duplicate ones. `lib/reducedMotion.ts`'s `getCalmMode`/`setCalmMode` become thin wrappers: `getCalmMode = () => getCalm() === "on"`, `setCalmMode = (on) => setCalm(on ? "on" : "off")` (REQ-40.12); its `subscribe` adds `subscribeComfortChoices` alongside the existing `matchMedia` listener so `useReducedMotionMode()`'s public shape is unchanged.

`resolveMountRoute` (atmosphere-sequence's extended `lib/visitStorage.ts`) gains one more input: `getSkip() === "on"` forces `MountRoute` to `"dashboard"` with `phaseMountState("dashboard")` (`beigeEndState`) regardless of the session-scoped `turnOnPlayed`/`ctaActivated` flags (REQ-40.3) — this is a cross-visit override layered on top of the existing per-visit routing, read once at the same call site. `getCalm() === "on"` is read synchronously during the root layout's first render (before the dashboard mounts) so the `.calm` class is present on the very first paint, not applied in a `useEffect` after hydration (REQ-40.6).

### Calm class and global motion reset (REQ-35.5-35.8)

```typescript
// components/dashboard/DashboardShell.tsx (extended) — also applied at the root layout
const reduced = useReducedMotionMode(); // existing hook; now reduced = prefersReduce || getCalm() === "on"
// <div className={reduced ? "calm" : undefined} ...>
```

`useReducedMotionMode`'s `useSyncExternalStore` already recomputes its snapshot on every `matchMedia` change and every `comfortStorage` write, and React applies the resulting class synchronously on the next render — well under the 1 s budget in REQ-35.8, which is tested as "the class reflects the new snapshot on the next render after the event," not as a wall-clock race.

```css
/* app/globals.css (added) */
.calm, .calm * , .calm *::before, .calm *::after {
  animation-duration: 0.01ms !important;
  animation-iteration-count: 1 !important;
  transition-duration: calc(var(--reduced-motion-fade-ms, 400ms)) !important;
}
```

This is the one new global rule REQ-35.7 requires: today `globals.css` only disables motion under `@media (prefers-reduced-motion: reduce)`, which Calm mode (an explicit in-app toggle, independent of the OS setting) cannot trigger. The `.calm` class rule covers every element, including ones added by future specs, without each component needing its own Calm-aware CSS. `--reduced-motion-fade-ms` is set from `preloaderConfig.reducedMotionFadeMs` via an inline style on `:root` so the value still lives only in `config/opening.config.ts`.

**Animation registry (REQ-35.11).** Every animation introduced by this or prior specs is declared once so "every animation has a reduced variant" is a checkable property over an enumerable list, not a prose promise:

```typescript
// lib/reducedMotion.ts (extended)
export const ANIMATION_REGISTRY = [
  "preloader.turnOn", "preloader.messageRotation", "preloader.ctaEntrance",
  "landing.sceneParallax", "landing.promptBeacon", "landing.promptBlink",
  "dashboard.darkTransition", "dashboard.glitchOverlay", "dashboard.recoveryRestore",
  "meter.scanningBar", "meter.labelFlicker", "meter.scrambleText",
] as const;
export type AnimationId = (typeof ANIMATION_REGISTRY)[number];

/** Every id maps to a defined, motion-free variant when reduced is true. */
export function reducedVariantFor(id: AnimationId): MotionVariant {
  // table lookup; each entry is "fade" | "none" | a named static-frame id,
  // sourced from the existing getMotionVariant/overlayForPhase for ids that
  // already have one, and newly defined here for the landing/meter ids that
  // don't yet (landing.sceneParallax -> none, meter.scanningBar -> none, etc).
}
```

### Audio_Engine: Master_Gain, mute, Calm volume (REQ-35.9, REQ-35.10, REQ-36.6, REQ-37.1-37.3)

```typescript
// lib/audioEngine.ts (extended)
export class AudioEngine {
  private masterGain: GainNode | null = null;
  private muted = false;
  private calmFactor = 1; // 1 when Calm_Mode is off

  private ensureMasterGain(): GainNode | null {
    if (!this.ctx) return null;
    if (!this.masterGain) {
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.currentTargetGain();
      this.masterGain.connect(this.ctx.destination);
    }
    return this.masterGain;
  }

  /** Every layer gainNode and one-shot connects here instead of ctx.destination (REQ-37.1). */
  private ensureLayer(id: string): Promise<void> {
    // ...unchanged except: gainNode.connect(this.ensureMasterGain() ?? this.ctx.destination)
  }

  private currentTargetGain(): number {
    return this.muted ? 0 : this.calmFactor; // REQ-35.9, REQ-35.10, REQ-37.2
  }

  private rampMasterGain(): void {
    const ctx = this.ctx;
    const g = this.masterGain;
    if (!ctx || !g) return;
    const now = ctx.currentTime;
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(g.gain.value, now);
    g.gain.linearRampToValueAtTime(this.currentTargetGain(), now + 0.05); // REQ-37.3: <= 50ms, no click
  }

  /** REQ-36.6: toggles synchronously; the gain ramp itself is <= 50ms. */
  setMuted(muted: boolean): void {
    this.muted = muted;
    this.rampMasterGain();
    if (muted) { this.stopStaticHiss(); /* REQ-37.4 */ }
  }
  isMuted(): boolean { return this.muted; }

  /** REQ-35.9, REQ-35.10: calmFactor is 1 unless Calm_Mode is explicitly on. */
  setCalmFactor(factor: number): void {
    this.calmFactor = Number.isFinite(factor) && factor >= 0 ? factor : 1;
    this.rampMasterGain();
  }
}
```

`setMuted`/`setCalmFactor` are independent multiplicative inputs into one `currentTargetGain()`, so muting while Calm mode is on, or toggling Calm mode while muted, always recomputes correctly without a combinatorial branch per state pair. REQ-37.5 ("Mute_State true before first click ⇒ start no audio element") already falls out of the existing lazy-start design: `startStaticHiss`/`playLayer` are only ever called from `activateFromCta`/phase-change handlers, which the `Controls` wiring guards with `if (!engine.isMuted()) ...` before the very first `unlock()`.

### Controls component (REQ-36, REQ-38.6, REQ-38.9)

```typescript
// components/dashboard/Controls.tsx
export function Controls({ engine }: { engine: AudioEngine }) {
  const sound = useComfortChoice("sound");   // small hooks over comfortStorage + useSyncExternalStore
  const calm = useComfortChoice("calm");
  const dispatchSkip = useSkipIntro();        // dispatches PhaseEvent SKIP_INTRO + setSkip("on")

  return (
    <div className="controls" data-testid="controls">
      <button type="button" aria-pressed={sound === "on"} onClick={() => {
        const next = sound === "on" ? "off" : "on";
        setSound(next);
        engine.setMuted(next === "off");
      }}>{settings.controls.sound[sound]}</button>

      <button type="button" aria-pressed={calm === "on"} onClick={() => {
        const next = calm === "on" ? "off" : "on";
        setCalm(next);
      }}>{settings.controls.calm[calm]}</button>

      <button type="button" onClick={() => dispatchSkip()}>{settings.controls.skip.label}</button>
    </div>
  );
}
```

Labels come from `content/settings.json.controls` (REQ-36.12) and are rendered as-is, never through `scrambleText` — `ScrambleText` is applied only to meter/phase text by the callers that choose to use it, and `Controls.tsx` never imports it, so REQ-36.4 is true by construction rather than by an exclusion check at render time. `Controls` is a native-`<button>` tree, so Enter/Space activation (REQ-38.9) and the always-present `:focus-visible` outline (REQ-38.2/38.3, already global in `globals.css`) need no extra code.

**Placement outside the glitch gate.** `DashboardShell` wraps everything except `Controls` in the `isInteractive`-gated wrapper from atmosphere-sequence:

```tsx
<div className={phaseClassName(phase) + (reduced ? " calm" : "")} data-phase={phase}>
  <div aria-disabled={!isInteractive(phase)} inert={!isInteractive(phase) ? true : undefined}>
    {globe}{meter}{glitchOverlay}
  </div>
  <Controls engine={engine} /> {/* REQ-36.2, REQ-36.3, REQ-38.6: never inert, never aria-disabled */}
</div>
```

Because `Controls` sits outside the `inert` wrapper, it is simultaneously true in every phase that (a) it is visible (REQ-36.2), (b) it responds to pointer/keyboard input (REQ-36.3), and (c) it stays in the Tab order (REQ-38.6) — one placement decision satisfies all three, rather than three separate per-phase checks. `Preloader.tsx` renders a reduced `Controls` (Sound only, per REQ-36.13) using the same `engine.setMuted` call so the preloader music and static hiss (which both route through the one shared `AudioEngine`/`Master_Gain`) go silent through the identical code path as the dashboard's Sound control.

Skip (`dispatchSkip`) calls `setSkip("on")` then dispatches `{ type: "SKIP_INTRO", at: Date.now() }` to the atmosphere-sequence phase reducer, which — per that spec's Property 8 — always resolves to `phase: "beige"`, `timer: "stopped"`, and triggers the existing `onPhaseChange` crossfade to `warmHum` (REQ-36.8, 36.9, 36.10). No new phase logic is written here; REQ-40.3 ("stored Skip ⇒ skip next load") is the only new control-flow, added once in `resolveMountRoute` as shown above.

### Contrast checked-pairs table (REQ-39)

```typescript
// config/opening.config.ts (extended)
export const contrastCheckedPairs = [
  { palette: "warm", fg: "--warm-fg", bg: "--warm-bg" },
  { palette: "warm", fg: "--warm-muted", bg: "--warm-bg" },
  { palette: "warm", fg: "--warm-fg", bg: "--warm-surface" }, // accent reuses --warm-fg today
  { palette: "dark", fg: "--dark-fg", bg: "--dark-bg" },
  { palette: "dark", fg: "--dark-muted", bg: "--dark-bg" },
  { palette: "dark", fg: "--dark-accent", bg: "--dark-bg" },
  { palette: "warm", fg: "--controls-fg", bg: "--controls-bg", state: "default" },
  { palette: "warm", fg: "--controls-fg", bg: "--controls-bg", state: "hover" },
  { palette: "warm", fg: "--controls-fg", bg: "--controls-bg", state: "focus" },
  { palette: "warm", fg: "--controls-fg", bg: "--controls-bg", state: "active" },
  { palette: "warm", fg: "--controls-fg", bg: "--controls-bg", state: "pressed" },
  { palette: "warm", fg: "--controls-fg-disabled", bg: "--controls-bg", state: "disabled" },
  { palette: "dark", fg: "--controls-fg", bg: "--controls-bg", state: "default" /* ...same 6 dark states */ },
  { palette: "dark", fg: "--signal-lost-fg", bg: "--signal-lost-bg" },
] as const; // REQ-39.6: the glitch-only palette tokens are intentionally absent from this table under full motion
```

```typescript
// lib/contrastCheck.ts
export function contrastRatio(fg: RGB, bg: RGB): number { /* WCAG relative-luminance formula, existing math reused from the preloader contrast test */ }

export interface ContrastFailure { palette: string; fg: string; bg: string; state?: string; ratio: number }

/** REQ-39.1-39.5, REQ-39.7: checks every declared pair, resolving each custom property from the live/parsed CSS. */
export function checkContrastPairs(
  pairs: readonly ContrastPair[],
  resolve: (token: string, palette: string) => RGB,
  minRatio = 4.5,
): ContrastFailure[] {
  return pairs
    .map((p) => ({ ...p, ratio: contrastRatio(resolve(p.fg, p.palette), resolve(p.bg, p.palette)) }))
    .filter((p) => p.ratio < minRatio);
}
```

Extending `contrastCheckedPairs` (adding a Controls state, a new token) is the only step needed to cover a new pair; `checkContrastPairs` and `contrastRatio` never change. REQ-39.6's exemption is structural: glitch-phase-only tokens are simply never added to this table while full motion is active, so there is nothing to special-case at check time.

### Keyboard/focus audit (REQ-38.1, REQ-38.7, REQ-38.8, REQ-38.11, REQ-38.12)

```typescript
// lib/keyboardAudit.ts
export interface FocusableSnapshot { tag: string; tabIndex: number; inert: boolean; ariaHidden: boolean }

/** Pure predicate: REQ-19/isInteractive already defines this; restated here for the audit's own naming. */
export function expectedInert(phase: Phase, isExempt: boolean): boolean {
  return phase === "glitch" && !isExempt;
}

/** Given a snapshot taken before entering glitch and one taken after leaving it, are they equal? (REQ-38.8) */
export function tabOrderRestored(before: FocusableSnapshot[], after: FocusableSnapshot[]): boolean {
  return before.length === after.length && before.every((b, i) => b.tabIndex === after[i].tabIndex);
}
```

`scripts/keyboard-audit.ts` (Node + `@axe-core/playwright` or an equivalent DOM-walking script, run against the dashboard mounted in each of `warm`/`dark`/`glitch`/`recovery`/`beige`) is the "automated audit" REQ-38.12 asks for; it imports `expectedInert`/`tabOrderRestored` so the audit script and the unit/property tests share one definition of "correct," rather than the script re-deriving the rule.

## Components and Interfaces

| Component / Module | Responsibility | Key exports |
|---|---|---|
| `lib/flashSafety.ts` (extended) | Combines the four flash timelines and asserts the budget against the combined result. | `combineFlashTimelines`, `buildCombinedTimeline`, `assertCombinedFlashSafety` |
| `lib/comfortStorage.ts` (new) | Sole owner of the Sound/Calm/Skip choices: read, write, defaults, in-memory fallback, cross-tab sync. | `getSound/getCalm/getSkip`, `setSound/setCalm/setSkip`, `subscribeComfortChoices`, `COMFORT_DEFAULTS` |
| `lib/reducedMotion.ts` (modified) | Unchanged hook API; Calm storage delegated to `comfortStorage`. Adds the animation registry. | `useReducedMotionMode`, `getMotionVariant`, `ANIMATION_REGISTRY`, `reducedVariantFor` |
| `lib/audioEngine.ts` (extended) | Adds `Master_Gain`, `Mute_State`, Calm volume factor; every layer/one-shot routes through `Master_Gain`. | `AudioEngine.setMuted/isMuted/setCalmFactor` |
| `lib/contrastCheck.ts` (new) | Shared contrast-ratio math and the checked-pairs runner. | `contrastRatio`, `checkContrastPairs` |
| `lib/keyboardAudit.ts` (new) | Pure predicates the automated keyboard/focus audit script shares with tests. | `expectedInert`, `tabOrderRestored` |
| `components/dashboard/Controls.tsx` (new) | Sound/Calm/Skip buttons, outside the glitch inert wrapper, labels from `content/settings.json`. | `<Controls engine />` |
| `components/dashboard/DashboardShell.tsx` (extended) | Mounts `Controls` outside the inert wrapper, applies the `.calm` class. | `DashboardShell` |
| `config/opening.config.ts` (extended) | `comfortStorageKeys`, `calmVolumeFactor`, `contrastCheckedPairs`. | *(as named)* |
| `content/settings.json` (extended) | `controls.sound.on/off`, `controls.calm.on/off`, `controls.skip.label` text. | *(data)* |

## Data Models

```typescript
interface ComfortChoices { sound: "on" | "off"; calm: "on" | "off"; skip: "on" | "off" }

interface TimelineSegment { id: string; startAtMs: number; events: readonly FlashEvent[] }

interface ContrastPair { palette: "warm" | "dark"; fg: string; bg: string; state?: string }
interface ContrastFailure extends ContrastPair { ratio: number }

interface FocusableSnapshot { tag: string; tabIndex: number; inert: boolean; ariaHidden: boolean }
```

## Error Handling

- **`localStorage` throws or is unavailable:** every `comfortStorage` read/write is wrapped in try/catch with an in-memory `Map` fallback; no error reaches the caller (REQ-40.7).
- **Corrupt/unrecognized stored value:** `readChoice` falls back to `COMFORT_DEFAULTS[key]` and the next `writeChoice` overwrites the bad value (REQ-40.8).
- **Combined flash timeline exceeds the budget or contains saturated red:** `assertCombinedFlashSafety` throws at module load with the window start time and flash count, failing the dev server/build (REQ-34.6), exactly like the existing preloader-only check.
- **Blocked/absent `AudioContext`:** unchanged from the existing engine; `Master_Gain`/mute calls on a disabled engine are no-ops guarded by `this.enabled`.
- **Invalid `calmVolumeFactor` (negative, non-finite):** `setCalmFactor` clamps to `1` (full volume) rather than silencing or amplifying unexpectedly.
- **A contrast pair fails:** `checkContrastPairs` returns the failure (palette, tokens, measured ratio) instead of throwing, so a test can assert on the full list of failures at once (REQ-39.7).
- **`document.activeElement` is removed from the DOM (e.g. a non-exempt element inertted mid-focus):** the glitch-entry transition explicitly checks `document.activeElement` against the about-to-be-inerted subtree and calls `.focus()` on the first `Controls` button if it matches (REQ-38.11).

## Testing Strategy

**Unit tests** cover the fixed, finite facts: `.preloader-screen` has no `animation`/`transition` on its background (REQ-34.7); `.calm` disables animation/transition globally (REQ-35.7); the `prefers-reduced-motion` change → class update happens on the next render (REQ-35.8); `Controls` renders three native buttons with the configured labels and `aria-pressed` wiring (REQ-36.1, 36.11, 36.12); the Compact_Layout keeps Controls clear of the globe at the 768 px breakpoint (REQ-36.5); the preloader's Sound control mutes the hiss and preloader music (REQ-36.13); the `Master_Gain`→destination wiring exists (REQ-37.1); mute silences the hiss/preloader music specifically (REQ-37.4); no audio element starts when Sound is off before the first click (REQ-37.5); a blocked `play()` throws no error (REQ-37.6); focus outline width/contrast in both palettes (REQ-38.2, 38.3); the glitch overlay is `pointer-events: none` and `aria-hidden` (REQ-38.4, 38.5); Enter/Space activate a native button and keep focus (REQ-38.9, 38.10); a cross-tab storage event notifies subscribers (REQ-40.10); `COMFORT_DEFAULTS` match sound=on/calm=off/skip=off (REQ-40.9).

**Property tests** (minimum 100 iterations each, tagged `Feature: accessibility-comfort, Property {n}: {title}`) cover the properties below, generating random flash timelines, random RGB colours, random boolean/elapsed-time/phase combinations, random gain values, random stored-value strings, and random checked-pair tables.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: The combined timeline never exceeds 3 flashes in any 1-second window and never contains saturated red

For any set of four flash-event lists (landing cut, preloader turn-on, CTA cut, glitch) and any valid, strictly-increasing segment start offsets, if `maxFlashesInAnyWindow` on the result of `combineFlashTimelines` is at most 3 and no event's colour is a saturated red, `assertCombinedFlashSafety` does not throw; for any combination where either condition is violated, it throws, and when the flash-count condition is violated, the thrown message's window start time corresponds to a window that actually contains more than 3 events.

**Validates: Requirements 34.1, 34.2, 34.3, 34.4, 34.6**

### Property 2: Reduced motion reduces the glitch segment to zero flashes without changing the other segments

For any four flash-event lists and any offsets, `buildCombinedTimeline(..., reducedMotion: true)` produces a combined timeline equal to the `reducedMotion: false` timeline with every event whose source segment is `glitch` removed, and all non-glitch events at their original, unshifted-relative-to-each-other positions.

**Validates: Requirements 34.8**

### Property 3: Every animation in the registry has a defined, motion-free reduced variant

For any `AnimationId` in `ANIMATION_REGISTRY`, `reducedVariantFor(id)` returns a defined value whose kind is `"fade"` or `"none"` (never `"full"`), and when its kind is `"fade"`, its duration is less than or equal to `preloaderConfig.reducedMotionFadeMs`.

**Validates: Requirements 35.1, 35.2, 35.3, 35.11**

### Property 4: The Calm class is present if and only if Reduced_Motion_Mode is true

For any combination of the `prefers-reduced-motion` match state and the stored Calm choice, the root element's class list contains `"calm"` exactly when `isReducedMotion(prefersReduce, calm === "on")` is true, and does not contain it otherwise.

**Validates: Requirements 35.5, 35.6**

### Property 5: Master gain depends only on Mute_State and the Calm factor, never on the OS motion preference alone

For any base gain, any boolean `muted`, any `calmFactor >= 0`, and any value of the OS `prefers-reduced-motion` match (with the explicit Calm choice held at `"off"`), the gain applied to `Master_Gain` is `0` when `muted` is true, otherwise `calmFactor` when Calm_Mode is explicitly on, otherwise `1` — and is unaffected by the OS preference when Calm_Mode is off.

**Validates: Requirements 35.9, 35.10, 37.2**

### Property 6: Mute yields zero output and unmute restores the prior level via a short ramp

For any sequence of `setMuted(true)`/`setMuted(false)`/`setCalmFactor(f)` calls in any order, after the most recent `setMuted(true)` and before any subsequent `setMuted(false)`, the `Master_Gain` ramp target is exactly `0`; after any `setMuted(false)`, the ramp target equals the `calmFactor` in effect at that time, and every ramp scheduled by `setMuted` completes within 50 ms of being scheduled.

**Validates: Requirements 36.6, 37.2, 37.3**

### Property 7: Controls are reachable and operable in every phase, including glitch

For any `Phase` value, the `Controls` subtree's computed `aria-disabled` is always `false`, its `inert` attribute is always absent, and every button inside it has a non-negative `tabIndex`, regardless of whether `isInteractive(phase)` is `true` or `false` for the rest of the dashboard.

**Validates: Requirements 36.2, 36.3, 38.6**

### Property 8: Controls labels are never scrambled, in any phase

For any `Phase` value including `glitch`, the text content of the Sound, Calm and Skip buttons equals the corresponding label from `content/settings.json` exactly, with no character substitution.

**Validates: Requirements 36.4**

### Property 9: Activating a toggle control flips exactly that boolean and nothing else

For any starting `ComfortChoices` and any single activation of the Sound control or the Calm control, the resulting `ComfortChoices` differs from the starting value in exactly the one field corresponding to the activated control, and a second activation of the same control restores the original value for that field.

**Validates: Requirements 36.6, 36.7**

### Property 10: Skip always resolves to the Stable state and is idempotent there

For any starting `PhaseState` (any phase, any timer status, any elapsed time, including `beige` itself), activating the Skip control results in `phase: "beige"`, `timer.status: "stopped"`, the root element's phase class equal to `"phase-beige"`, and the glitch overlay's `glitch` field `null`; activating Skip again from that resulting state leaves it unchanged.

**Validates: Requirements 36.8, 36.9, 36.14**

### Property 11: aria-pressed always mirrors the underlying boolean state

For any value of the Sound choice or the Calm choice, the rendered `aria-pressed` attribute on the corresponding button is the string `"true"` when the choice is `"on"` and `"false"` when it is `"off"`, for both controls independently.

**Validates: Requirements 36.11**

### Property 12: Tab order and inert state during glitch are driven by one rule and are fully restored afterward

For any phase sequence that enters `glitch` and later leaves it, every non-exempt interactive element's inert/tab-order state while in `glitch` equals `expectedInert("glitch", isExempt)` for its own exempt flag, and the snapshot of tab indices taken after leaving `glitch` is equal to the snapshot taken immediately before entering it (`tabOrderRestored` holds).

**Validates: Requirements 38.7, 38.8**

### Property 13: Every declared contrast pair meets the 4.5:1 minimum, and a deliberately bad pair is always caught

For any subset of `contrastCheckedPairs` where every pair's resolved colours yield a ratio of at least 4.5:1, `checkContrastPairs` returns an empty failure list; for any pair list containing at least one pair whose resolved colours yield a ratio below 4.5:1, the returned failure list contains an entry for that pair naming its palette, its tokens, and its measured ratio.

**Validates: Requirements 39.1, 39.2, 39.3, 39.4, 39.5, 39.7**

### Property 14: Comfort choices round-trip through storage, with a correct in-memory fallback when storage always throws

For any sequence of `setSound`/`setCalm`/`setSkip` calls with arbitrary valid values, reading each choice back (via `getSound`/`getCalm`/`getSkip`) immediately after its most recent write returns exactly the value last written — this holds identically whether the underlying `localStorage.getItem`/`setItem` succeed normally or throw on every call.

**Validates: Requirements 40.1, 40.2, 40.4, 40.5, 40.6, 40.7**

### Property 15: An invalid stored value always falls back to the documented default and is self-correcting

For any raw string read from storage that is not exactly `"on"` or `"off"` (including empty string, arbitrary text, or a value from a future/foreign version of the app), `readChoice` returns `COMFORT_DEFAULTS` for that key, and performing any subsequent write for that key causes the next read to return the newly written valid value rather than the stale invalid one.

**Validates: Requirements 40.8, 40.9**

### Property 16: A stored Skip choice of "on" always routes to the Stable state without starting the timer

For any combination of the per-visit `turnOnPlayed`/`ctaActivated` flags and a stored Skip choice of `"on"`, `resolveMountRoute` returns `"dashboard"` with `phaseMountState("dashboard")` equal to `beigeEndState` (`phase: "beige"`, `timer.status: "stopped"`); for a stored Skip choice of `"off"`, the result is unaffected by the Skip choice and follows the existing per-visit routing exactly as before this spec.

**Validates: Requirements 40.3**

