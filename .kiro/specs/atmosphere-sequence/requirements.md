# Requirements Document

## Introduction

The Atmosphere Sequence is the 30-second opening on the dashboard. One timer drives four phases (Warm 0-10 s, Dark 10-15 s, Glitch 15-25 s, Recovery 25-30 s). Each phase sets the palette, the audio layer, the screen texture and whether the interface responds. From 30 s onward the dashboard stays beige.

**Timing history:** this spec has carried three timings. An early reading of the source document gave a 120 s opening with a 30 s glitch. A second pass gave a 105 s opening with a 15 s glitch. Both came from a badly extracted copy of the PDF. The clean extraction, `docs/Ōma Gate Archive — Animation flow map.md`, gives the real table: Warm 0-10 s, Dark 10-15 s, Glitch 15-25 s, Recovery 25-30 s, Stable from 30 s. This spec and `config/opening.config.ts` use that table. The recovery restore duration is 4 s, as in the document.

This spec covers REQ-15 to REQ-22 of `docs/dev-spec.md`, plus the parts of REQ-34 and REQ-35 that apply to the atmosphere visuals. Requirement numbers match the dev spec. Acceptance criteria are numbered under their requirement (for example 15.1).

Decisions for this spec:

- The glitch and screen texture are drawn with a CSS and canvas 2D overlay. WebGL and post-processing are not used for them.
- Phase palettes are CSS custom properties. A phase change is one class change on the root element.
- All four audio layers (warm hum, dark drone, glitch bursts, recovery hum) are wired now. A missing audio file fails silently. Sourcing the files is a follow-up task.
- All phase timings live in `config/opening.config.ts`.

Out of scope, owned by other specs: the Anomaly_Meter (REQ-23 to REQ-28) and the Sound, Calm mode and Skip intro controls (REQ-36, REQ-40). This spec only exposes phase and timer state and the hooks those specs need. The preloader spec already hands off from `preloader` to `warm` in `lib/phaseMachine.ts`; this spec extends that machine.

## Glossary

- **Atmosphere_System**: The combined phase machine, timer, palette, overlay and audio wiring described in this document.
- **Phase_Machine**: The reducer in `lib/phaseMachine.ts` that owns the current Phase and the Opening_Timer.
- **Phase**: One of `preloader`, `warm`, `dark`, `glitch`, `recovery` or `beige`.
- **Opening_Timer**: The single timer that measures elapsed opening time in milliseconds and drives all Phase changes.
- **Elapsed_Time**: Milliseconds counted by the Opening_Timer, excluding time while the tab is hidden.
- **Opening_Config**: The module `config/opening.config.ts`, the only place phase timings are defined.
- **Dashboard_Shell**: The component `components/dashboard/DashboardShell.tsx` that hosts the dashboard.
- **Root_Element**: The element that carries the phase class, for example `phase-warm`.
- **Palette**: The set of CSS custom properties that define colours for one Phase.
- **Warm_Palette**: The beige, warm white and ink Palette.
- **Dark_Palette**: The near-black and dim red Palette.
- **Screen_Overlay**: The full-screen CSS and canvas 2D layer that draws grain, scanlines, vignette, tears, colour split and jitter.
- **Glitch_Effect**: The Screen_Overlay visuals active during the glitch Phase: horizontal tears, RGB split and jitter.
- **Signal_Lost_Frame**: A static frame reading "SIGNAL LOST" in OSD monospace text, used in place of the Glitch_Effect under Reduced_Motion_Mode.
- **Reduced_Motion_Mode**: The state in which the visitor's system sets `prefers-reduced-motion: reduce` or Calm mode is on.
- **Audio_Engine**: The module `lib/audioEngine.ts`, which holds one looping layer per Phase, each with its own GainNode.
- **Audio_Layer**: A looping sound with its own GainNode: warm hum, dark drone, glitch bursts or recovery hum.
- **Crossfade**: A gain ramp that fades one Audio_Layer out and another in over 2 to 4 seconds.
- **Scramble_Text**: Text whose characters are randomly replaced during the glitch Phase.
- **Interactive_Element**: Any dashboard element that responds to click, drag or hover. **Revised**: every Interactive_Element locks out during the glitch Phase; there is no longer an Exempt_Controls carve-out (see Requirement 19).
- **Exempt_Controls**: **Removed by the Requirement 19 revision below.** The dev spec (REQ-19) originally kept Sound, Calm mode and Skip intro clickable during the glitch Phase as an accessibility safeguard. The product owner explicitly chose to lock those out too, trading that safeguard for a stricter "nothing responds during the anomaly" feel. This term is kept in the glossary only so earlier revisions of this document remain readable; nothing in the current behaviour is exempt.
- **Locked_Attempt_Message**: The instruction-prompt text ("You are no longer in control.") shown in place of the normal glitch-phase text the moment the Visitor attempts any click, tap or keypress anywhere on the dashboard while locked. Resets to the normal text when the glitch Phase ends.
- **Visit**: One browser session, tracked with session storage.
- **Phase_State_Hook**: A React hook that returns the current Phase, Elapsed_Time and timer status for other specs.
- **Phase_Change_Event**: A subscribable event emitted when the Phase changes, carrying the previous and new Phase.

## Requirements

### Requirement 15: Single timer and configurable phases

**User Story:** As a visitor, I want the opening to run on one timer with phase start times that can be tuned, so that the sequence is predictable and the team can adjust it without touching components.

#### Acceptance Criteria

1. THE Opening_Config SHALL define the phase start times as warm 0 s, dark 10 s, glitch 15 s and recovery 25 s, the total opening duration as 30 s, the dark transition as 4 s, the recovery restore as 4 s, the return to responsive as 1 s and the glitch duration as 10 s.
2. THE Atmosphere_System SHALL read every phase timing from the Opening_Config and contain no hardcoded phase timing in components or in `lib/`.
3. WHEN the Dashboard_Shell enters the warm Phase, THE Phase_Machine SHALL start the Opening_Timer at Elapsed_Time 0.
4. WHILE the Opening_Timer is running, THE Phase_Machine SHALL set the Phase to the one whose start time is the latest start time not greater than Elapsed_Time.
5. WHEN Elapsed_Time reaches the total opening duration, THE Phase_Machine SHALL set the Phase to `beige` and stop the Opening_Timer.
6. WHILE the Phase is `preloader`, THE Phase_Machine SHALL keep the Opening_Timer stopped.
7. THE Phase_State_Hook SHALL return the current Phase, the Elapsed_Time and the Opening_Timer status.
8. WHEN the Phase changes, THE Phase_Machine SHALL emit one Phase_Change_Event.
9. IF the Opening_Config defines phase start times that are not strictly increasing, or a glitch start plus glitch duration that differs from the recovery start, THEN THE Atmosphere_System SHALL log a configuration error and fall back to the beige end state.
10. THE Atmosphere_System SHALL expose the Phase_Change_Event subscription, the Skip intro event, the Phase_State_Hook and the Audio_Engine hooks as the only integration points for the Anomaly_Meter and the Exempt_Controls, and SHALL NOT render those features.

### Requirement 16: Warm to dark palette transition

**User Story:** As a visitor, I want the colours to shift gradually from warm to dark, so that the room seems to dim rather than switch off.

#### Acceptance Criteria

1. THE Atmosphere_System SHALL define the Warm_Palette and the Dark_Palette as CSS custom properties, one set per Phase class.
2. WHEN the Phase changes, THE Atmosphere_System SHALL change the Phase class on the Root_Element as the only DOM change needed to switch Palette.
3. WHEN the Phase changes from warm to dark, THE Atmosphere_System SHALL transition the colour custom properties from the Warm_Palette to the Dark_Palette over the dark transition duration in the Opening_Config.
4. WHILE the Phase is dark, THE Screen_Overlay SHALL draw heavier grain and a stronger vignette than in the warm Phase.
5. WHILE the Phase is warm, THE Screen_Overlay SHALL draw light grain and scanlines.
6. WHILE the Phase is warm or dark, THE Atmosphere_System SHALL keep text contrast at or above 4.5:1 against its background.
7. WHERE Reduced_Motion_Mode is on, THE Atmosphere_System SHALL replace the animated Palette transition with a fade of the same duration or shorter, and SHALL keep the Screen_Overlay grain static.

### Requirement 17: Per-phase audio layers

**User Story:** As a visitor, I want each phase to have its own sound that blends smoothly into the next, so that the mood changes without clicks or silence.

#### Acceptance Criteria

1. THE Audio_Engine SHALL provide four looping Audio_Layers, each with its own GainNode: warm hum for the warm Phase, dark drone for the dark Phase, glitch bursts for the glitch Phase and recovery hum for the recovery Phase.
2. THE Opening_Config SHALL define the file paths and gain of each Audio_Layer, with an Opus/OGG file and an AAC fallback for each.
3. WHEN the Phase changes, THE Audio_Engine SHALL fade the outgoing Audio_Layer out and the incoming Audio_Layer in with a Crossfade of 2 to 4 seconds, using gain ramps with no gap and no click.
4. WHEN the Phase changes to `beige`, THE Audio_Engine SHALL fade the recovery hum out and continue the warm hum as the steady ambient layer.
5. IF an Audio_Layer file is missing or fails to load, THEN THE Audio_Engine SHALL skip that layer without an error shown to the visitor and SHALL continue the sequence.
6. IF the AudioContext is blocked or not unlocked, THEN THE Audio_Engine SHALL fail silently and SHALL NOT delay any Phase change.
7. THE Audio_Engine SHALL cap the peak gain of the glitch bursts layer at 6 dB above the ambient layer.
8. WHEN the Phase changes to `beige` through Skip intro, THE Audio_Engine SHALL accept a Crossfade request from the Skip hook and apply it with the same 2 to 4 second limits.
9. THE Atmosphere_System SHALL expose Audio_Layer mute and volume hooks that the Sound and Calm mode controls can call, without implementing those controls.
10. THE Opening_Config SHALL list the four Audio_Layer file paths even when the files do not yet exist.
11. THE spec task list SHALL include a follow-up task to source the four Audio_Layer files as original, CC0 or licensed audio within the 3 MB audio budget and the shared loudness level.
12. WHEN an Audio_Layer file is added, THE project SHALL record its source and licence in `public/CREDITS.md`.

### Requirement 18: Glitch visuals and text scramble

**User Story:** As a visitor, I want the text and numbers to break apart during the glitch, so that the system feels like it is failing.

#### Acceptance Criteria

1. WHILE the Phase is glitch and Reduced_Motion_Mode is off, THE Atmosphere_System SHALL render every number and label on the dashboard as Scramble_Text, with characters randomly replaced.
2. WHILE the Phase is glitch and Reduced_Motion_Mode is off, THE Glitch_Effect SHALL draw horizontal tears, an RGB split and jitter on the Screen_Overlay.
3. WHEN the Phase changes to recovery, THE Atmosphere_System SHALL stop the scrambling and show the true text and numbers.
4. THE Atmosphere_System SHALL provide a Scramble_Text component or hook that other components wrap their text in, so the scrambling is applied from one place.
5. THE Scramble_Text SHALL keep the original text available to screen readers during the glitch Phase.
6. THE Glitch_Effect SHALL flash no more than 3 times in any 1 second and SHALL use no saturated red flashes (REQ-34).
7. WHILE the Phase is glitch and Reduced_Motion_Mode is on, THE Atmosphere_System SHALL show the Signal_Lost_Frame for the whole glitch window, with no flashing, no shake and no tears, and SHALL leave dashboard text unscrambled.
8. THE Signal_Lost_Frame SHALL display the text "SIGNAL LOST" in OSD monospace type at a contrast of at least 4.5:1 against its background.
9. WHEN the Phase changes to recovery, THE Atmosphere_System SHALL remove the Signal_Lost_Frame.

### Requirement 19: Interface unresponsive during glitch (REVISED: no exemptions)

**User Story:** As a visitor, I want the interface to stop responding completely during the glitch, so that the breakdown feels total, with nothing left clickable.

**Revision history:** the dev spec (REQ-19) originally exempted Sound, Calm mode and Skip intro so a visitor could always mute, reduce motion or skip the sequence. The product owner explicitly asked to remove that exemption: every control, including Sound and Calm mode, now locks out during the glitch Phase with no exceptions. This spec records the change rather than silently dropping the original safeguard from history.

#### Acceptance Criteria

1. WHILE the Phase is glitch, THE Atmosphere_System SHALL cause every Interactive_Element to ignore clicks, drags, hovers and key presses, with no exemption for any control, including Sound and Calm mode.
2. WHEN the Visitor attempts to click, tap or press a key anywhere on the dashboard while the Phase is glitch, THE Atmosphere_System SHALL show the Locked_Attempt_Message in place of the current instruction-prompt text until the Phase changes away from glitch.
3. THE Atmosphere_System SHALL expose an `isInteractive` value through the Phase_State_Hook that is false only while the Phase is glitch.
4. WHILE the Phase is glitch, THE Atmosphere_System SHALL disable every dashboard button (so a disabled control is skipped in keyboard tab order per standard `disabled` semantics) rather than keeping any of them focusable or operable.
5. WHILE the Phase is glitch, THE Atmosphere_System SHALL expose the disabled state of Interactive_Elements to assistive technology.

### Requirement 20: Glitch duration

**User Story:** As a visitor, I want the glitch to last a fixed, limited time, so that the disruption has a clear end.

#### Acceptance Criteria

1. THE Opening_Config SHALL define the glitch duration as 10 s.
2. WHEN Elapsed_Time reaches the glitch start time, THE Phase_Machine SHALL set the Phase to glitch.
3. WHEN Elapsed_Time reaches the glitch start time plus the glitch duration, THE Phase_Machine SHALL set the Phase to recovery.
4. WHILE the Phase is glitch, THE Phase_Machine SHALL ignore events that would change the Phase, other than the Skip intro event, the tab visibility events and the timer tick.

### Requirement 21: Recovery and beige end state

**User Story:** As a visitor, I want the interface to come back quickly and the colours to return to beige smoothly, so that the system feels repaired.

#### Acceptance Criteria

1. WHEN the Phase changes to recovery, THE Atmosphere_System SHALL make Interactive_Elements respond again within the return-to-responsive duration in the Opening_Config, which is 1 s.
2. WHEN the Phase changes to recovery, THE Atmosphere_System SHALL transition the colours, lighting and Screen_Overlay texture back to the Warm_Palette and light grain over the recovery restore duration in the Opening_Config, which is 4 s.
3. WHEN the Phase changes to `beige`, THE Atmosphere_System SHALL hold the Warm_Palette and keep the Opening_Timer stopped.
4. WHILE the Phase is `beige`, THE Atmosphere_System SHALL NOT start the dark, glitch or recovery Phases again.
5. WHERE Reduced_Motion_Mode is on, THE Atmosphere_System SHALL replace the animated restore with a fade no longer than the recovery restore duration.

### Requirement 22: Tab pause and once per visit

**User Story:** As a visitor, I want the timer to wait while I am away and the opening to play only once, so that I do not miss it or see it repeat.

#### Acceptance Criteria

1. WHEN the browser tab becomes hidden, THE Phase_Machine SHALL pause the Opening_Timer and keep Elapsed_Time unchanged.
2. WHEN the browser tab becomes visible, THE Phase_Machine SHALL resume the Opening_Timer from the paused Elapsed_Time.
3. WHILE the Opening_Timer is paused, THE Audio_Engine SHALL pause or silence the active Audio_Layer and resume it when the Opening_Timer resumes.
4. WHEN the Phase changes to `beige` after the opening ends, THE Atmosphere_System SHALL record in session storage that the opening has completed for this Visit.
5. WHEN the Dashboard_Shell loads and session storage records that the opening has completed for this Visit, THE Phase_Machine SHALL start in the `beige` Phase with the Opening_Timer stopped.
6. IF the visitor reloads the page during the opening, THEN THE Phase_Machine SHALL start in the `beige` Phase with the Opening_Timer stopped.
7. IF session storage is unavailable, THEN THE Atmosphere_System SHALL run the opening once per page load and keep the `beige` Phase after the opening ends.
8. WHEN the Skip intro event is received, THE Phase_Machine SHALL set the Phase to `beige`, stop the Opening_Timer and record completion in session storage.
9. THE Phase_Machine SHALL accept the Skip intro event from a hook without defining the Skip intro control.

### Requirement 35: Reduced motion for atmosphere

**User Story:** As a visitor sensitive to motion, I want the atmosphere to respect reduced motion, so that the opening is safe for me.

#### Acceptance Criteria

1. WHERE Reduced_Motion_Mode is on, THE Screen_Overlay SHALL show no shake, no tears, no RGB split and no flashing.
2. WHERE Reduced_Motion_Mode is on, THE Atmosphere_System SHALL keep the phase timing and the Phase_Change_Events identical to full motion.
3. WHEN the visitor's `prefers-reduced-motion` setting or the Calm mode state changes during the opening, THE Atmosphere_System SHALL apply the new mode within 1 second.
4. THE Atmosphere_System SHALL provide a reduced-motion alternative for every animation it defines.
