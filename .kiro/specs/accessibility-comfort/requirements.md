# Requirements Document

## Introduction

This spec covers accessibility and comfort for the Oma Gate Archive (formerly Erebos Archive) opening experience: REQ-34 to REQ-40 in `docs/dev-spec.md`. The opening is meant to be unsettling, not harmful. Flashing stays within safe limits, motion can be turned down, sound can be turned off, and choices are remembered.

**Reconciliation note.** This spec was first written as pre-build scaffolding, before the app existed and before any Figma frame was designed. It described a larger system than the one that shipped: a three-button Controls row with Skip intro, a `Master_Gain` node and Calm volume factor in the audio engine, a unified `lib/comfortStorage.ts`, a combined cross-timeline flash check, a root `.calm` class, an animation registry, contrast and keyboard-audit scripts, a loudness check and two hooks. Most of that was never built. The real UI was built to match the Figma frames in file `ZrjI3rmt9icDvWkBMrl7qI` (see `.kiro/steering/figma.md`), and this document has been rewritten against the shipped code. Where this document, `docs/dev-spec.md` and Figma disagree, Figma and the shipped code are correct.

Every statement below was checked against these files: `lib/comfort.ts`, `lib/reducedMotion.ts`, `lib/flashSafety.ts`, `lib/audioEngine.ts`, `lib/visitStorage.ts`, `components/dashboard/Hud.tsx`, `components/dashboard/DashboardShell.tsx`, `components/dashboard/hooks.ts`, `app/globals.css`, `app/dashboard.css`, `config/opening.config.ts`, `content/settings.json`, `package.json` and `.kiro/hooks/`.

### Status: built vs not built

| Area | REQ | Status | Evidence or gap |
| --- | --- | --- | --- |
| Preloader turn-on flash budget (at most 3 per second) and no saturated red | REQ-34 | Built (preloader only) | `lib/flashSafety.ts` builds the turn-on timeline from `preloaderConfig.turnOnStagesMs` and calls `assertFlashSafety()` at module load. `TurnOnSequence.tsx` also calls it in an effect. No automated test file covers it. |
| Combined flash check across landing, preloader, CTA cut and glitch | REQ-34 | Not built, removed from scope | `lib/flashSafety.ts` has no `combineFlashTimelines`, `buildCombinedTimeline` or `assertCombinedFlashSafety`. The glitch phase is protected by its CSS design (displacement only, no brightness flashing, see the comment above `.glitch-overlay` in `app/dashboard.css`), not by a checked timeline. |
| Steady red loading screen | REQ-34 | Built by construction | No test asserts it. |
| Reduced-motion hook: `prefers-reduced-motion` OR Calm mode | REQ-35 | Built | `useReducedMotionMode` in `lib/reducedMotion.ts`, used by Landing, AnomalyMeter, LandingGate, Preloader, LoadingScreen, TurnOnSequence and DashboardShell. |
| CRT turn-on becomes a fade | REQ-35 | Built | `TurnOnSequence.tsx` fades over `preloaderConfig.reducedMotionFadeMs` (400 ms). `getMotionVariant` in `lib/reducedMotion.ts` maps preloader phases to full, fade or none. |
| Dashboard under reduced motion or Calm mode | REQ-35 | Built, different from the dev spec | `useAtmosphere(state, reduced)` returns the finished beige state (`phase: "beige"`, `elapsedMs: totalMs`). The dark and glitch phases never run, so there is no shake, tear or jitter. There is no "signal lost" still frame. |
| "Signal lost" still frame | REQ-35 | Not built, removed from scope | A repo-wide search finds no "signal lost" string in `app/`, `components/`, `lib/`, `config/` or `content/`. |
| Root `.calm` class that disables CSS animation globally | REQ-35 | Not built | `app/globals.css` and `app/dashboard.css` contain no `.calm` rule. `DashboardShell` sets `data-calm` on `.dash`, but no stylesheet selects it. CSS animations are switched off only by `@media (prefers-reduced-motion: reduce)` blocks. |
| Calm mode lowers audio volume | REQ-35 | Not built | `AudioEngine` has no master gain and no calm factor. Calm mode changes motion only. |
| Calm mode toggle and storage | REQ-35, REQ-40 | Built | `getCalmMode`, `setCalmMode`, `useCalmMode` in `lib/reducedMotion.ts`, key `preloaderConfig.calmModeStorageKey` (`"calmMode"`). |
| Controls on the dashboard | REQ-36 | Built, two buttons | `Controls` in `components/dashboard/Hud.tsx` renders Sound and Calm mode. There is no Skip intro control. |
| Skip intro control, `SKIP_INTRO` phase event, stored Skip choice | REQ-36, REQ-40 | Planned, never built, removed from scope | A repo-wide search of `app/`, `components/`, `lib/`, `config/`, `content/` and `scripts/` for `SKIP_INTRO`, `Skip intro` and `skipIntro` finds nothing. `resolveMountRoute` in `lib/visitStorage.ts` takes only `turnOnPlayed` and `ctaActivated`. |
| Controls usable during the glitch phase | REQ-36, REQ-38 | Reversed by product owner | Every control, including Sound and Calm mode, is locked out during the glitch. See Requirement 36. |
| Sound control and mute | REQ-36, REQ-37 | Built, simple mechanism | `setMuted` in `lib/audioEngine.ts` suspends or resumes the `AudioContext`. There is no master gain node. |
| Sudden sound peak limit (6 dB above ambient) | REQ-37 | Built | `clampOneShotGain` in `lib/audioEngine.ts`, `preloaderConfig.oneShotMaxDbAboveAmbient` = 6, test in `lib/__tests__/clampOneShotGain.property.test.ts`. |
| Loudness normalisation check | REQ-37 | Not built | No `referenceLoudnessLufs` in config, no `check:audio` script. `package.json` has `check:assets` (size budget only). |
| Keyboard operability and visible focus | REQ-38 | Partly built | Native `<button>` controls, global `:focus-visible` outline in `app/globals.css`, `.dash *:focus-visible` in `app/dashboard.css`. No automated keyboard audit. The lock-capture div has a keyboard gap (Requirement 38). |
| Contrast 4.5:1 | REQ-39 | Partly built, unverified | Palettes are CSS custom properties. The comment at the top of `app/globals.css` cites `components/preloader/__tests__/contrast.test.ts`, which does not exist. No contrast test exists anywhere in the repo. |
| Remembered Sound choice | REQ-40 | Built | `lib/comfort.ts`, key `comfortConfig.soundStorageKey` (`"soundOn"`), `useSoundOn`. |
| Remembered Calm choice | REQ-40 | Built | `lib/reducedMotion.ts`. |
| Unified `lib/comfortStorage.ts` with a `ComfortChoices` type | REQ-40 | Not built | Two separate modules own the two choices. |
| `.kiro/hooks/audio-file-check.json`, `component-a11y-check.json` | REQ-37, REQ-38 | Not built | `.kiro/hooks/` contains only `protect-guardrails.json` and `validate-place.json`, both for content guardrails. |

### Glitch lockout: current behaviour

The dev spec text for REQ-36 says the controls "work in every phase, including the glitch". The product owner reversed this (see `.kiro/steering/product.md` and the revised Requirement 19 of the atmosphere-sequence spec). In the shipped app every dashboard control is disabled during the 15 second glitch phase, with no exemption. `DashboardShell` passes `locked={glitch}` to `Controls` and `ZoomControls`, which set `disabled={locked}`. A `.glitch-lock-capture` div covers the dashboard and swaps the instruction text to "You are no longer in control." on a pointer or key attempt. This matches `.kiro/specs/dashboard-layout/requirements.md` Requirement 1, criterion 10. The earlier design of this spec (Controls placed outside an inert wrapper and reachable in the glitch) is not how the app works.

Under Calm mode or an operating-system reduced-motion setting the glitch phase never runs, so the lockout never applies.

## Glossary

- **Comfort_System**: The set of features in this spec as shipped: the Controls component, `lib/comfort.ts`, `lib/reducedMotion.ts`, `lib/flashSafety.ts`, the `setMuted` and `clampOneShotGain` parts of `lib/audioEngine.ts`, and the focus and reduced-motion CSS.
- **Controls**: The `Controls` component in `components/dashboard/Hud.tsx`, rendered in `.d-area-controls` of `DashboardShell`. It has exactly two buttons: Sound and Calm mode.
- **Sound_Control**: The Controls button labelled `settings.dashboard.soundOn` ("SOUND ON") or `settings.dashboard.soundOff` ("SOUND OFF").
- **Calm_Control**: The Controls button labelled `settings.dashboard.calmMode` ("CALM MODE").
- **Calm_Mode**: A visitor setting stored by `setCalmMode` in `lib/reducedMotion.ts`. It makes Reduced_Motion_Mode true. It does not change audio volume.
- **Reduced_Motion_Mode**: True when the media query `prefers-reduced-motion: reduce` matches or Calm_Mode is on. Read through `useReducedMotionMode`.
- **Sound_Choice**: The remembered Sound on or off value stored by `lib/comfort.ts`. Default on.
- **Audio_Engine**: The `AudioEngine` class in `lib/audioEngine.ts`, with one `GainNode` per layer, connected straight to the `AudioContext` destination.
- **Mute_Mechanism**: `AudioEngine.setMuted(muted)`, which calls `AudioContext.suspend()` when muted and `AudioContext.resume()` when not. The engine has no `isMuted`, no master gain and no calm factor.
- **Glitch_Phase**: The 15 second phase (60 to 75 s) of the Opening_Timer in which the dashboard glitches.
- **Locked_Controls**: The Controls and ZoomControls buttons while `locked` is true, which is the same as the Glitch_Phase.
- **Lock_Capture**: The `.glitch-lock-capture` div that `DashboardShell` renders only during the Glitch_Phase.
- **Locked_Attempt_Message**: The text "You are no longer in control." (`settings.dashboard.instructions.locked`) shown in the instruction prompt after a captured attempt.
- **Flash_Timeline**: The list of `FlashEvent` objects that `buildFlashTimeline` creates from `preloaderConfig.turnOnStagesMs`.
- **Flash_Check**: `assertFlashSafety` in `lib/flashSafety.ts`, which uses `maxFlashesInAnyWindow` and `isSaturatedRed`.
- **Palette**: The warm or dark set of CSS custom properties. The dashboard palette is `--d-*` in `app/dashboard.css`, switched by the `phase-*` class on `.dash`. The preloader and landing palette is in `app/globals.css`.
- **Focus_Outline**: The `:focus-visible` outline rules in `app/globals.css` and `app/dashboard.css`.
- **Visitor**: A person using the site.

## Requirements

### Requirement 34: Flash safety

**User Story:** As a visitor sensitive to flashing, I want the preloader turn-on to stay within safe flash limits, so that the opening is unsettling but not harmful.

#### Acceptance Criteria

1. THE Flash_Check SHALL build the Flash_Timeline from `preloaderConfig.turnOnStagesMs` and read no timing from any other source.
2. IF the Flash_Timeline contains more than `preloaderConfig.maxFlashesPerSecond` (3) flashes in any 1 second window, THEN THE Flash_Check SHALL throw an error that names the flash count and the limit.
3. IF any flash in the Flash_Timeline has a saturated red colour, THEN THE Flash_Check SHALL throw an error that names the onset time and the stage.
4. THE Flash_Check SHALL run when `lib/flashSafety.ts` is loaded and again when `TurnOnSequence` mounts, so that a configuration mistake fails in development.
5. THE Comfort_System SHALL render the red loading screen as a steady colour.
6. **Removed from scope (never built):** a single Flash_Check over the landing cut, the preloader turn-on, the CTA cut and the glitch phase, with the failure message naming the window start time. The error message does not name the window start time. The glitch phase is kept safe by its design (displacement and scanline bars only, no brightness flashing).

### Requirement 35: Reduced motion and Calm mode

**User Story:** As a visitor who is motion sensitive, I want a calm alternative to the opening, so that I can use the site without discomfort.

#### Acceptance Criteria

1. WHILE Reduced_Motion_Mode is true, THE `TurnOnSequence` SHALL replace the CRT turn-on animation with an opacity fade of `preloaderConfig.reducedMotionFadeMs` (400 ms).
2. WHILE Reduced_Motion_Mode is true, THE `getMotionVariant` function SHALL return a fade for `turnOn` and `ctaReady`, and no motion for `loading`, `activating` and `done`.
3. WHILE Reduced_Motion_Mode is true, THE `useAtmosphere` hook SHALL return the beige end state, so the dashboard shows no dark phase, no flicker, no Glitch_Phase, no scrambled text and no jitter.
4. WHEN the Visitor activates the Calm_Control, THE Comfort_System SHALL toggle Calm_Mode, write the new value to `localStorage` under `preloaderConfig.calmModeStorageKey` and notify every `useReducedMotionMode` and `useCalmMode` subscriber.
5. WHEN the operating-system `prefers-reduced-motion` setting changes while the page is open, THE `useReducedMotionMode` hook SHALL update its value through the `matchMedia` change listener.
6. THE `@media (prefers-reduced-motion: reduce)` blocks in `app/globals.css` and `app/dashboard.css` SHALL switch off the keyframe animations and transitions of the preloader, the landing page, the glitch overlay, the glitch jitter and the meter fill.
7. WHILE the operating-system `prefers-reduced-motion` setting is on, THE Globe SHALL stop auto-rotation and inertia. The Globe reads only the operating-system setting (`osReduced`), not Calm_Mode.
8. **Removed from scope (never built):** the "signal lost" still frame, a root `.calm` class, CSS that selects `data-calm`, an `ANIMATION_REGISTRY`, and quieter audio under Calm_Mode. The dev spec describes Calm mode as "reduced motion plus quieter audio"; only the first half exists.

### Requirement 36: Controls

**User Story:** As a visitor, I want Sound and Calm mode controls on the dashboard, so that I can reduce the intensity of the experience.

#### Acceptance Criteria

1. THE Controls SHALL render exactly two native `<button type="button">` elements in `.d-area-controls`: the Sound_Control and the Calm_Control.
2. THE Controls SHALL take their labels from `content/settings.json` (`dashboard.soundOn`, `dashboard.soundOff`, `dashboard.calmMode`).
3. THE Sound_Control and the Calm_Control SHALL expose their state with `aria-pressed` and `data-on`.
4. WHEN the Visitor activates the Sound_Control, THE Comfort_System SHALL call `setSoundOn` with the opposite value.
5. WHEN the Sound_Choice changes, THE `DashboardShell` SHALL call `getSharedAudioEngine().setMuted(!soundOn)`.
6. WHEN `setMuted(true)` is called and an `AudioContext` exists, THE Audio_Engine SHALL suspend the `AudioContext`. WHEN `setMuted(false)` is called, THE Audio_Engine SHALL resume it.
7. IF no `AudioContext` exists when `setMuted` is called, THEN THE Audio_Engine SHALL do nothing and raise no error.
8. WHILE the Glitch_Phase is active, THE `DashboardShell` SHALL pass `locked={true}` to the Controls and the ZoomControls, and every button SHALL be `disabled`. No control is exempt, including the Sound_Control and the Calm_Control.
9. WHILE the Glitch_Phase is active and a `pointerdown` event reaches the Lock_Capture, THE `DashboardShell` SHALL show the Locked_Attempt_Message in the instruction prompt until the Glitch_Phase ends.
10. WHEN the Glitch_Phase ends, THE `DashboardShell` SHALL remove the Lock_Capture and reset the instruction prompt.
11. **Removed from scope (never built):** the Skip intro control and everything that depended on it (a `SKIP_INTRO` phase event, a stored Skip choice, Skip-related routing, REQ-36 criteria 8 to 10 and 14 of the original spec). The Sound_Control is also not shown in the preloader or on the landing page; the Controls exist only on the dashboard.
12. **Removed from scope (reversed by the product owner):** "Controls reachable in the glitch phase" and "labels remain unscrambled in the glitch phase". The Controls labels are not wrapped in `ScrambleText`, but the buttons are disabled.

### Requirement 37: Audio loudness and mute

**User Story:** As a visitor, I want sudden sounds to stay close to the ambient level, and Sound off to silence the site, so that nothing startles me beyond the intended moments.

#### Acceptance Criteria

1. THE `clampOneShotGain` function SHALL return `min(requestedGain, ambientGain * 10^(maxDb / 20))`.
2. WHEN `playOneShot` plays a layer, THE Audio_Engine SHALL clamp the gain with `clampOneShotGain` and `preloaderConfig.oneShotMaxDbAboveAmbient` (6 dB).
3. IF the browser blocks audio playback or has no `AudioContext`, THEN THE Audio_Engine SHALL continue without audio and raise no error.
4. WHILE the Sound_Choice is off, THE Audio_Engine SHALL keep the `AudioContext` suspended after the dashboard has mounted. This silences every `AudioBufferSourceNode` layer.
5. **Known gap:** the pre-click static hiss is an `HTMLAudioElement`, which is not routed through the `AudioContext`. `setMuted` therefore does not silence it. The hiss stops at the CTA click through `stopStaticHiss`, before the dashboard (and the Sound_Control) exist.
6. **Removed from scope (never built):** a `Master_Gain` node, `isMuted`, `setCalmFactor`, a 50 ms mute ramp, a Calm volume factor and a loudness check (`referenceLoudnessLufs`, `check:audio`, `scripts/check-audio-file.ts`, `.kiro/hooks/audio-file-check.json`). Files in `public/audio/` are checked only for total size by `check:assets`.

### Requirement 38: Keyboard access and focus

**User Story:** As a keyboard user, I want controls reachable by keyboard with a visible focus outline, so that I can use the dashboard without a mouse.

#### Acceptance Criteria

1. THE Comfort_System SHALL render every dashboard control as a native `<button>`, so that Enter and Space activate it.
2. THE Focus_Outline in `app/globals.css` SHALL draw a 3 px outline with `var(--focus-ring)` and a 3 px offset on every `:focus-visible` element.
3. THE Focus_Outline in `app/dashboard.css` SHALL draw a 2 px outline with `var(--d-accent)` and a 2 px offset on every `:focus-visible` element inside `.dash`, in both the warm and dark palettes.
4. THE `.glitch-overlay` SHALL set `pointer-events: none` and `aria-hidden="true"`.
5. THE Lock_Capture SHALL set `aria-hidden="true"`.
6. WHILE the Glitch_Phase is active, THE Controls and ZoomControls buttons SHALL be `disabled`, which removes them from the Tab order.
7. **Known gap:** the Lock_Capture has no `tabIndex` and is a sibling of the controls, not an ancestor, so its `onKeyDown` handler never fires. A key press during the Glitch_Phase does not show the Locked_Attempt_Message. Pointer and touch attempts do. The comment above `.glitch-lock-capture` in `app/dashboard.css` says the div is focusable, which is wrong. This is the same gap recorded in `.kiro/specs/dashboard-layout/design.md`, Known gaps.
8. **Removed from scope (never built):** the `lib/keyboardAudit.ts` helpers, `scripts/keyboard-audit.ts`, the `audit:keyboard` and `check:a11y` npm scripts, and a rule that moves focus to the Controls when the focused element is removed.

### Requirement 39: Contrast

**User Story:** As a visitor with low vision, I want readable text in both palettes, so that I can read the interface at any point in the sequence.

#### Acceptance Criteria

1. THE Comfort_System SHALL define each Palette as CSS custom properties that change with one class on the root element: `phase-*` on `.dash` and the root `phase-*` classes in `app/globals.css`.
2. THE Comfort_System SHALL target a contrast ratio of at least 4.5:1 for foreground text on its background in the warm and dark Palettes, except during the Glitch_Phase (`docs/dev-spec.md` REQ-39).
3. **Known gap:** nothing verifies criterion 2. There is no contrast test file, no `lib/contrastCheck.ts`, no `contrastCheckedPairs` in `config/opening.config.ts` and no `--controls-fg` or `--signal-lost-fg` tokens. The comment at the top of `app/globals.css` points to `components/preloader/__tests__/contrast.test.ts`, which does not exist. Disabled controls use `opacity: 0.4` (`.d-btn:disabled`), and their ratio has not been measured.

### Requirement 40: Remembered choices

**User Story:** As a returning visitor, I want my Sound and Calm mode choices remembered, so that I do not have to set them on each visit.

#### Acceptance Criteria

1. WHEN the Visitor changes the Sound_Choice, THE `setSoundOn` function SHALL write `"1"` or `"0"` to `localStorage` under `comfortConfig.soundStorageKey` (`"soundOn"`) and notify every `useSoundOn` subscriber.
2. WHEN the Visitor changes Calm_Mode, THE `setCalmMode` function SHALL write `"1"` or `"0"` to `localStorage` under `preloaderConfig.calmModeStorageKey` (`"calmMode"`).
3. WHEN no value is stored, THE Comfort_System SHALL use Sound on and Calm_Mode off.
4. IF a stored Sound value is anything other than `"0"`, THEN THE `useSoundOn` hook SHALL treat Sound as on. IF a stored Calm value is anything other than `"1"`, THEN THE Calm store SHALL treat Calm_Mode as off.
5. IF `localStorage` is unavailable or throws, THEN THE Comfort_System SHALL keep each choice in a module-level variable for the current page load and raise no error.
6. WHEN the `storage` event fires for the Calm key from another tab, THE `useReducedMotionMode`, `useCalmMode` and `usePrefersReducedMotion` hooks SHALL re-read their values.
7. **Known gaps:** `lib/comfort.ts` has no `storage` event listener, so a Sound change in another tab is not picked up. The server render and hydration use full motion and Sound on (`getServerSnapshot`), so a stored Calm choice takes effect after hydration, not before the first paint. The stored Sound choice is applied to the audio engine only when `DashboardShell` mounts, so the landing and preloader audio ignore it.
8. **Removed from scope (never built):** the stored Skip choice, a unified `lib/comfortStorage.ts`, `ComfortChoices`, `COMFORT_DEFAULTS` and `comfortStorageKeys`. Calm mode storage lives in `lib/reducedMotion.ts` and Sound storage lives in `lib/comfort.ts`.
