# Requirements Document

## Introduction

This spec covers accessibility and comfort for the Erebos Archive opening experience (REQ-34 to REQ-40 in `docs/dev-spec.md`). The opening is meant to be unsettling, not harmful. Flashing stays within safe limits, motion and sound can be turned down at any time, and no visitor is trapped in the sequence.

Several parts already exist in the codebase: the preloader flash-safety model (`lib/flashSafety.ts`), the reduced-motion hook with a Calm mode store (`lib/reducedMotion.ts`), palette custom properties in `app/globals.css`, and the `AudioEngine` with one GainNode per layer. The Controls component, mute and Calm volume in the audio engine, the comfort storage module, the root `.calm` class, the cross-timeline flash check, the extended contrast test, the loudness check and the keyboard audit are new work.

### Status: built vs new work

| Area | REQ | Status | Evidence or gap |
| --- | --- | --- | --- |
| Preloader turn-on flash budget and no saturated red | REQ-34 | Built (preloader only) | `lib/flashSafety.ts` checks the turn-on timeline at module load. Landing and atmosphere timelines are not combined into one check. |
| Atmosphere glitch flash timeline | REQ-34 | Planned in atmosphere-sequence | Reuses `maxFlashesInAnyWindow` and `isSaturatedRed`. Not yet combined with other timelines. |
| Combined flash check across landing, preloader and atmosphere | REQ-34 | New | Single check over all timelines, including transitions between them. |
| Reduced-motion hook (`prefers-reduced-motion` OR Calm) | REQ-35 | Built | `useReducedMotionMode` in `lib/reducedMotion.ts`, used by preloader, landing and meter. |
| CRT animation becomes a fade | REQ-35 | Built | `TurnOnSequence.tsx`. |
| Glitch becomes "signal lost" frame, no shake or tears | REQ-35 | Planned in atmosphere-sequence | Signal_Lost_Frame defined in atmosphere-sequence REQ-18.7, 18.8. |
| CSS-only animations honour Calm mode | REQ-35 | New | `globals.css` uses only `@media (prefers-reduced-motion: reduce)`, so Calm mode does not affect pure CSS animations. A root `.calm` class is needed. |
| Calm mode quieter audio | REQ-35, REQ-36 | New | `AudioEngine` has no master gain and no Calm volume factor. |
| Controls component (Sound, Calm mode, Skip intro) | REQ-36 | New | No component exists. `setCalmMode` exists but has no UI. |
| Controls reachable in glitch and compact layout | REQ-36 | New | Depends on the glitch overlay and the dashboard compact layout. |
| Skip intro jumps to Stable state | REQ-36 | New | No skip action exists in the phase or meter logic. |
| Master gain and mute in AudioEngine | REQ-36, REQ-37 | New | Layers connect directly to `ctx.destination`. The pre-click hiss is an `HTMLAudioElement` at fixed volume. |
| Sudden sound peak limit (6 dB above ambient) | REQ-37 | Built | `clampOneShotGain` in `lib/audioEngine.ts` with a property test. |
| Loudness normalisation check for audio files | REQ-37 | New | No check on file loudness. |
| Keyboard operability, focus outline | REQ-38 | Partly built | Native `<button>` CTA with `:focus-visible` outline and `--focus-ring` per palette. Dashboard controls, glitch overlay and compact layout are not audited. |
| Contrast 4.5:1 | REQ-39 | Partly built | Preloader contrast test and warm/dark pair checks exist or are planned. Muted, accent and control states are not covered. |
| Comfort storage (Sound, Calm, Skip) | REQ-40 | Partly built | Calm is stored under `calmModeStorageKey` in `reducedMotion.ts`. Sound and Skip are not stored. No shared module. |

### Skip persistence: decision and open assumption

The dev spec text for REQ-40 says: "The site shall remember the visitor's Sound, Calm mode and Skip choices for their next visit." This text says Skip is remembered, so the default "per-visit only" does not apply. This spec therefore stores the Skip choice across visits: when the stored Skip choice is on, the next visit goes to the Stable beige dashboard without running the opening.

**[ASSUMPTION]** The dev spec does not say whether "Skip choice" means "the visitor pressed Skip intro once" or a persistent "always skip" setting. This spec treats it as the second: pressing Skip intro sets a stored flag, and the flag is cleared only by the visitor turning Skip off in the Controls. If the owner prefers Skip per visit only, change Requirement 7 acceptance criteria 3 and 4 and keep the rest unchanged.

## Glossary

- **Comfort_System**: The set of features in this spec: Controls, comfort storage, Calm mode, flash safety, contrast, loudness and keyboard support.
- **Controls**: The React component under the globe with three buttons: Sound, Calm mode and Skip intro.
- **Sound_Control**: The Controls button that turns all audio on or off.
- **Calm_Control**: The Controls button that turns Calm mode on or off.
- **Skip_Control**: The Controls button that jumps the opening to the Stable state.
- **Calm_Mode**: A visitor setting that applies Reduced_Motion_Mode and lowers audio volume by the Calm_Volume_Factor.
- **Reduced_Motion_Mode**: True when the system setting `prefers-reduced-motion: reduce` matches or Calm_Mode is on.
- **Calm_Volume_Factor**: The multiplier applied to the master gain while Calm_Mode is on. Its value lives in `config/opening.config.ts`.
- **Calm_Class**: The class `calm` on the root element, present while Reduced_Motion_Mode is true.
- **Audio_Engine**: The `AudioEngine` in `lib/audioEngine.ts`, which owns the AudioContext, one GainNode per layer, and the pre-click hiss element.
- **Master_Gain**: One GainNode between all layer GainNodes and the AudioContext destination.
- **Mute_State**: A boolean held by the Audio_Engine. While true, no audio is audible.
- **Comfort_Storage**: The module `lib/comfortStorage.ts` that reads and writes the Sound, Calm_Mode and Skip choices.
- **Opening_Timer**: The single timer that drives the phases (REQ-15).
- **Phase**: One of warm, dark, glitch, recovery, or the final Stable beige state.
- **Stable_State**: The end state where the dashboard is beige, the meter shows "Anomalies flushed" at 100%, and the Opening_Timer is finished.
- **Glitch_Overlay**: The full-screen layer that draws tears, colour split and jitter during the glitch Phase.
- **Flash_Timeline**: A list of `{ atMs, colour }` luminance flash events for one part of the experience.
- **Flash_Check**: The check in `lib/flashSafety.ts` that counts flashes in any 1 second window and rejects saturated red.
- **Palette**: The warm or dark set of CSS custom properties.
- **Compact_Layout**: The dashboard layout on screens narrower than 768 px (REQ-43).
- **Ambient_Layer**: The looping audio layer of the current Phase.
- **Reference_Loudness**: The integrated loudness target for all audio files, set in `config/opening.config.ts`.
- **Loudness_Check**: A script that measures each audio file in `public/audio/` against the Reference_Loudness.
- **Visitor**: A person using the site.

## Requirements

### Requirement 34: Flash safety

**User Story:** As a visitor sensitive to flashing, I want the opening to stay within safe flash limits, so that the experience is unsettling but not harmful.

#### Acceptance Criteria

1. THE Flash_Check SHALL build one combined Flash_Timeline from the landing cut, the preloader turn-on, the CTA cut and the atmosphere glitch Phase.
2. THE Flash_Check SHALL reject the combined Flash_Timeline when more than 3 flashes occur in any 1 second window.
3. THE Flash_Check SHALL reject the combined Flash_Timeline when any flash colour is a saturated red.
4. THE Flash_Check SHALL include flashes from the boundaries between timelines, including the landing-to-preloader cut and the CTA-to-dashboard cut.
5. THE Flash_Check SHALL read every flash timing from `config/opening.config.ts`.
6. IF a configuration change produces more than 3 flashes in any 1 second window, THEN THE Flash_Check SHALL fail the build with a message naming the window start time and the flash count.
7. THE Comfort_System SHALL keep the static red loading screen at a steady colour, with no animation on its background colour.
8. WHILE Reduced_Motion_Mode is true, THE Flash_Check SHALL treat the glitch Phase as a single still frame with zero flashes.

### Requirement 35: Reduced motion and Calm mode

**User Story:** As a visitor who is motion sensitive, I want every animation to have a calm alternative, so that I can use the site without discomfort.

#### Acceptance Criteria

1. WHILE Reduced_Motion_Mode is true, THE Comfort_System SHALL replace the CRT turn-on animation with a fade.
2. WHILE Reduced_Motion_Mode is true, THE Comfort_System SHALL replace the glitch Phase visuals with a still "SIGNAL LOST" frame.
3. WHILE Reduced_Motion_Mode is true, THE Comfort_System SHALL draw no screen shake, no tears and no jitter.
4. WHILE Reduced_Motion_Mode is true, THE Comfort_System SHALL keep the Phase timings and the anomaly meter story unchanged.
5. WHILE Reduced_Motion_Mode is true, THE Comfort_System SHALL add the Calm_Class to the root element.
6. WHEN Reduced_Motion_Mode becomes false, THE Comfort_System SHALL remove the Calm_Class from the root element.
7. WHILE the Calm_Class is present, THE Comfort_System SHALL disable every CSS keyframe animation and set every CSS transition duration to at most the reduced-motion fade duration set in `config/opening.config.ts`.
8. WHEN the system setting `prefers-reduced-motion` changes while the page is open, THE Comfort_System SHALL update the Calm_Class within 1 second.
9. WHILE Calm_Mode is on, THE Audio_Engine SHALL multiply the Master_Gain by the Calm_Volume_Factor.
10. WHERE the system setting `prefers-reduced-motion: reduce` matches and Calm_Mode is off, THE Audio_Engine SHALL keep the Master_Gain unchanged.
11. THE Comfort_System SHALL provide a reduced-motion alternative for every animation in the landing page, preloader, dashboard and atmosphere sequence.

### Requirement 36: Always-available controls

**User Story:** As a visitor, I want Sound, Calm mode and Skip intro always within reach, so that I can reduce intensity at any moment, including during the glitch.

#### Acceptance Criteria

1. THE Controls SHALL render the Sound_Control, the Calm_Control and the Skip_Control under the globe on the dashboard.
2. THE Controls SHALL be visible in every Phase, including the glitch Phase and the Stable_State.
3. WHILE the Phase is glitch, THE Controls SHALL respond to clicks, taps and keyboard activation.
4. WHILE the Phase is glitch, THE Controls SHALL keep their labels unscrambled.
5. WHILE the layout is the Compact_Layout, THE Controls SHALL remain reachable without covering the globe.
6. WHEN the Visitor activates the Sound_Control, THE Audio_Engine SHALL toggle the Mute_State within 100 ms.
7. WHEN the Visitor activates the Calm_Control, THE Comfort_System SHALL toggle Calm_Mode within 100 ms.
8. WHEN the Visitor activates the Skip_Control, THE Comfort_System SHALL move the Opening_Timer and the meter to the Stable_State within 1 second.
9. WHEN the Visitor activates the Skip_Control, THE Comfort_System SHALL restore the beige Palette and remove the Glitch_Overlay.
10. WHEN the Visitor activates the Skip_Control, THE Audio_Engine SHALL cross-fade to the Stable_State Ambient_Layer with no click or gap.
11. THE Sound_Control and the Calm_Control SHALL expose their on or off state with `aria-pressed`.
12. THE Controls SHALL use native `button` elements with text labels from `content/settings.json`.
13. WHILE the Phase is the preloader, THE Sound_Control SHALL be reachable, and WHEN the Visitor activates the Sound_Control, THE Audio_Engine SHALL mute the preloader music and the static hiss.
14. IF the Skip_Control is activated when the Phase is the Stable_State, THEN THE Controls SHALL leave the Phase unchanged.

### Requirement 37: Audio loudness and mute

**User Story:** As a visitor, I want sudden sounds to stay close to the ambient level and the mute to silence everything, so that nothing startles me beyond the intended moments.

#### Acceptance Criteria

1. THE Audio_Engine SHALL connect every layer GainNode and every one-shot sound to the Master_Gain, and THE Master_Gain SHALL connect to the AudioContext destination.
2. WHILE the Mute_State is true, THE Audio_Engine SHALL set the Master_Gain to 0.
3. WHEN the Mute_State changes, THE Audio_Engine SHALL ramp the Master_Gain to its new value within 50 ms with no click.
4. WHILE the Mute_State is true, THE Audio_Engine SHALL keep the pre-click static hiss and the preloader music silent.
5. WHEN the Mute_State is true before the first Visitor click, THE Audio_Engine SHALL start no audio element.
6. IF the browser blocks audio playback, THEN THE Audio_Engine SHALL continue without audio and without raising an error.
7. THE Audio_Engine SHALL limit every sudden sound to a peak of at most 6 dB above the current Ambient_Layer.
8. THE Loudness_Check SHALL measure the integrated loudness of every file in `public/audio/`.
9. IF a file in `public/audio/` differs from the Reference_Loudness by more than 1 LU, THEN THE Loudness_Check SHALL fail and name the file and its measured loudness.
10. IF a file in `public/audio/` has a format other than Opus/OGG or AAC, THEN THE Loudness_Check SHALL fail and name the file.
11. WHEN a file is added to `public/audio/`, THE Loudness_Check SHALL run for that file.

### Requirement 38: Keyboard access and focus

**User Story:** As a keyboard user, I want every control reachable with a visible focus outline, so that I can use the site without a mouse.

#### Acceptance Criteria

1. THE Comfort_System SHALL make every interactive element reachable with the Tab key in a logical order.
2. THE Comfort_System SHALL show a focus outline of at least 2 px on every focused interactive element in both Palettes.
3. THE Comfort_System SHALL keep the focus outline colour at a contrast of at least 3:1 against the adjacent background in both Palettes.
4. THE Glitch_Overlay SHALL set `pointer-events: none`.
5. THE Glitch_Overlay SHALL be non-focusable and hidden from assistive technology with `aria-hidden="true"`.
6. WHILE the Phase is glitch, THE Controls SHALL remain in the Tab order.
7. WHILE the Phase is glitch, THE Globe and other non-Controls interactive elements SHALL be removed from the Tab order or marked inert.
8. WHEN the Phase leaves glitch, THE Comfort_System SHALL restore the Tab order of the elements removed during glitch.
9. THE Comfort_System SHALL activate each button with both the Enter key and the Space key.
10. WHEN the Visitor activates a control with the keyboard, THE Comfort_System SHALL keep focus on that control.
11. IF the focused element is removed from the page, THEN THE Comfort_System SHALL move focus to the Controls.
12. THE Comfort_System SHALL provide an automated keyboard and focus audit that runs against the dashboard in every Phase.

### Requirement 39: Contrast

**User Story:** As a visitor with low vision, I want text to be readable in both palettes, so that I can read the interface at any point in the sequence.

#### Acceptance Criteria

1. THE Comfort_System SHALL keep the contrast of foreground text against its background at or above 4.5:1 in the warm Palette and the dark Palette.
2. THE Comfort_System SHALL keep the contrast of muted text at or above 4.5:1 in both Palettes.
3. THE Comfort_System SHALL keep the contrast of accent-coloured text at or above 4.5:1 in both Palettes.
4. THE Comfort_System SHALL keep the contrast of Controls text at or above 4.5:1 in the default, hover, focus, active, pressed and disabled states in both Palettes.
5. THE Comfort_System SHALL keep the contrast of the Signal_Lost_Frame text at or above 4.5:1.
6. WHILE the Phase is glitch and Reduced_Motion_Mode is false, THE contrast test SHALL exempt the Palette values used for the glitch Phase.
7. IF any checked pair falls below 4.5:1, THEN THE contrast test SHALL fail and name the Palette, the custom properties and the measured ratio.
8. THE contrast test SHALL read colours from the CSS custom properties in `app/globals.css`.

### Requirement 40: Remembered choices

**User Story:** As a returning visitor, I want my Sound, Calm mode and Skip choices remembered, so that I do not have to set them each visit.

#### Acceptance Criteria

1. THE Comfort_Storage SHALL store the Sound choice, the Calm_Mode choice and the Skip choice in `localStorage`.
2. WHEN the Visitor changes the Sound choice, the Calm_Mode choice or the Skip choice, THE Comfort_Storage SHALL write the new value within 100 ms.
3. WHEN the stored Skip choice is on and the site loads, THE Comfort_System SHALL go straight to the Stable_State without running the Opening_Timer.
4. WHEN the Visitor turns the Skip choice off in the Controls, THE Comfort_Storage SHALL clear the stored Skip choice.
5. WHEN the site loads with a stored Sound choice of off, THE Audio_Engine SHALL start with the Mute_State true.
6. WHEN the site loads with a stored Calm_Mode choice of on, THE Comfort_System SHALL apply Calm_Mode before the first paint of the landing page.
7. IF `localStorage` is unavailable or throws, THEN THE Comfort_Storage SHALL keep the choices in memory for the current page load and raise no error.
8. IF a stored value is not a valid value, THEN THE Comfort_Storage SHALL use the default and overwrite the stored value on the next write.
9. THE Comfort_Storage SHALL define the default for the Sound choice as on, for the Calm_Mode choice as off, and for the Skip choice as off.
10. WHEN a stored choice changes in another tab, THE Comfort_Storage SHALL notify subscribers within 1 second.
11. THE Comfort_Storage SHALL read its storage keys from `config/opening.config.ts`.
12. THE Comfort_Storage SHALL replace the Calm_Mode storage in `lib/reducedMotion.ts` so that one module owns all three choices.
