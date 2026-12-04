# Requirements Document

## Introduction

The Anomaly_Meter sits at the bottom right of the dashboard, under the instruction prompt. It tells the story of the opening: it detects anomalies, flushes them, loses control when the glitch hits, then recovers to 100%.

This spec covers REQ-23 to REQ-28 of `docs/dev-spec.md`. Requirement numbers match the dev spec. Acceptance criteria are numbered under their requirement (for example 24.1).

The state table below follows `docs/Ōma Gate Archive — Animation flow map.md`, the clean extraction of the source PDF. Earlier passes of this spec used a 120 s and then a 105 s opening taken from a garbled extraction; both were wrong, and the real opening is 30 s long. The first row of the source table ("Start", 0-10 s, "System warming up") is modelled here as the Detecting state, with no percentage shown:

| Meter_State | Time | Label | Percentage |
| --- | --- | --- | --- |
| Detecting | 0 to 10 s | "System warming up" | None; a scanning bar sweeps back and forth |
| Flushing | 10 to 15 s | "Anomalies detected..." | Climbs from 0% to 60% in small uneven steps |
| Losing_Control | 15 to 25 s | Label flickers between "Anomalies detected..." and "Text Scrambling" | Drops from 60% to 18% by 20 s in erratic jumps, then holds; digits scramble |
| Recovering | 25 to 30 s | "Restoring…" | Climbs smoothly from 18% to 100% |
| Stable | from 30 s | "Anomalies flushed" | Holds at 100% |

Decisions and assumptions for this spec:

- **Source of time.** The Anomaly_Meter reads the Phase and Elapsed_Time from the atmosphere-sequence state (`Phase_State_Hook`). It has no timer of its own.
- **Dial.** The Anomaly_Meter reuses the built dial: `components/landing/AnomalyMeter.tsx`, the artwork `public/images/anomaly-meter.svg`, and the helpers in `lib/anomalyMeter.ts`. The dial gains a way to be driven by a given percentage instead of the landing wander.
- **Assumption A (label timing).** REQ-26 says the label changes to "Anomalies flushed" when recovery begins (25 s), but the animation flow map shows "Restoring…" from 25 to 30 s and "Anomalies flushed" from 30 s. This spec follows the table: "Restoring…" from 25 s to 30 s, "Anomalies flushed" from 30 s. The label-timing question stays open for the spec owner. Changing it means editing one value in the Opening_Config.
- **Assumption B (recovery end).** The meter reaches Stable at 30 s, matching the atmosphere-sequence Recovery phase, which also ends at 30 s. The meter and the palette restore now finish at the same time.
- The Flushing and Losing_Control percentages use fixed random-looking step schedules defined in the Opening_Config, so the values at the glitch start (15 s) and the low point time (20 s) are exact and testable.
- All meter times, percentages, labels and step settings live in `config/opening.config.ts`.

Out of scope: the Atmosphere_System itself (REQ-15 to REQ-22), the Sound, Calm mode and Skip intro controls (REQ-36, REQ-40), and the instruction prompt above the meter.


Visual design (dial artwork, dashboard placement) follows the Figma dashboard frames (file ZrjI3rmt9icDvWkBMrl7qI); see .kiro/steering/figma.md.

## Glossary

- **Anomaly_Meter**: The dashboard component that shows the Meter_State, label and percentage, built on the existing dial.
- **Dial**: The half-circle analog dial in `components/landing/AnomalyMeter.tsx` with the artwork `public/images/anomaly-meter.svg`, a needle and a numeric reading.
- **Atmosphere_State**: The state exposed by the atmosphere-sequence spec through `Phase_State_Hook`: the Phase, Elapsed_Time and timer status.
- **Phase**: One of `preloader`, `warm`, `dark`, `glitch`, `recovery` or `beige`, as defined in the atmosphere-sequence spec.
- **Elapsed_Time**: Milliseconds of opening time, excluding time while the tab is hidden, as defined in the atmosphere-sequence spec.
- **Opening_Config**: The module `config/opening.config.ts`, the only place meter timings, percentages and labels are defined.
- **Meter_State**: One of Detecting, Flushing, Losing_Control, Recovering or Stable.
- **Detecting**: The Meter_State from Elapsed_Time 0 s up to 10 s.
- **Flushing**: The Meter_State from 10 s up to 15 s.
- **Losing_Control**: The Meter_State from 15 s up to 25 s.
- **Recovering**: The Meter_State from 25 s up to 30 s.
- **Stable**: The Meter_State from 30 s onward.
- **Meter_Percentage**: The number from 0 to 100 that the Dial needle and reading show.
- **Flush_Schedule**: The ordered list of time and percentage points in the Opening_Config that defines the uneven steps of Flushing.
- **Drop_Schedule**: The ordered list of time and percentage points in the Opening_Config that defines the erratic jumps of Losing_Control.
- **Scanning_Bar**: A bar that sweeps back and forth across the Dial area during Detecting.
- **Scramble_Text**: The text-scrambling component or hook from the atmosphere-sequence spec.
- **Live_Region**: An ARIA live region that announces the Meter_State to screen readers.
- **Reduced_Motion_Mode**: The state in which the visitor's system sets `prefers-reduced-motion: reduce` or Calm mode is on.
- **Skip_Intro**: The atmosphere-sequence event that sets the Phase to `beige` immediately.
- **Meter_Check_Hook**: The Kiro hook that runs on save of `config/opening.config.ts` and validates the meter schedule against the phase timings.

## Requirements

### Requirement 23: Detecting state

**User Story:** As a visitor, I want the meter to start by scanning for anomalies, so that the opening begins with a sense of something being looked for.

#### Acceptance Criteria

1. WHILE the Elapsed_Time is at least 0 s and below 10 s, THE Anomaly_Meter SHALL show the Detecting state with the label "System warming up".
2. WHILE the Anomaly_Meter is in Detecting, THE Anomaly_Meter SHALL show no percentage.
3. WHILE the Anomaly_Meter is in Detecting, THE Anomaly_Meter SHALL animate the Scanning_Bar back and forth.
4. WHERE Reduced_Motion_Mode is on, THE Anomaly_Meter SHALL show the Scanning_Bar as a static bar in place of the sweep.
5. THE Opening_Config SHALL define the Detecting end time as 10 s and the Detecting label.
6. WHILE the Phase is `preloader`, THE Anomaly_Meter SHALL show the Detecting state, because the Elapsed_Time has not started.

### Requirement 24: Flushing state

**User Story:** As a visitor, I want the percentage to climb in small uneven steps, so that the system seems to be doing real work.

#### Acceptance Criteria

1. WHILE the Elapsed_Time is at least 10 s and below 15 s, THE Anomaly_Meter SHALL show the Flushing state with the label "Anomalies detected...".
2. WHILE the Anomaly_Meter is in Flushing, THE Anomaly_Meter SHALL set the Meter_Percentage from the Flush_Schedule, rising from 0% at 10 s in irregular steps of unequal size and unequal duration.
3. WHILE the Anomaly_Meter is in Flushing, THE Anomaly_Meter SHALL keep the Meter_Percentage non-decreasing as the Elapsed_Time increases.
4. WHEN the Elapsed_Time reaches 15 s, THE Anomaly_Meter SHALL show a Meter_Percentage of exactly 60%.
5. THE Opening_Config SHALL define the Flush_Schedule so that its first point is 0% at 10 s and its last point is 60% at the glitch start time of the atmosphere-sequence timings.
6. IF the Flush_Schedule last point differs from 60% or its time differs from the glitch start time, THEN THE Anomaly_Meter SHALL log a configuration error and fall back to a straight line from 0% at 10 s to 60% at the glitch start time.

### Requirement 25: Losing control state

**User Story:** As a visitor, I want the meter to fail when the glitch hits, so that the failure feels tied to the screen breaking.

#### Acceptance Criteria

1. WHEN the Phase changes to `glitch`, THE Anomaly_Meter SHALL enter the Losing_Control state at the same Elapsed_Time as the glitch start.
2. WHILE the Anomaly_Meter is in Losing_Control, THE Anomaly_Meter SHALL flicker the label between "Anomalies detected..." and "Text Scrambling".
3. WHILE the Anomaly_Meter is in Losing_Control and the Elapsed_Time is below 20 s, THE Anomaly_Meter SHALL set the Meter_Percentage from the Drop_Schedule, falling from 60% in erratic jumps that include at least one rise of the Meter_Percentage between two points.
4. WHEN the Elapsed_Time reaches 20 s, THE Anomaly_Meter SHALL show a Meter_Percentage of exactly 18%.
5. WHILE the Anomaly_Meter is in Losing_Control and the Elapsed_Time is at least 20 s, THE Anomaly_Meter SHALL hold the Meter_Percentage at 18%.
6. WHILE the Anomaly_Meter is in Losing_Control and Reduced_Motion_Mode is off, THE Anomaly_Meter SHALL render the reading digits and the label as Scramble_Text.
7. THE Opening_Config SHALL define the low point as 18%, the low point reach time as 20 s, the Drop_Schedule and the label flicker interval.
8. THE Anomaly_Meter label flicker SHALL change the label no more than 3 times in any 1 second (REQ-34).
9. WHERE Reduced_Motion_Mode is on, THE Anomaly_Meter SHALL show the label "Text Scrambling" for the whole Losing_Control state and SHALL show the Meter_Percentage without flicker, jumps or scrambling, moving directly to 18% at 20 s.

### Requirement 26: Recovering and Stable states

**User Story:** As a visitor, I want the meter to climb back smoothly and end at 100%, so that the system seems repaired.

#### Acceptance Criteria

1. WHILE the Elapsed_Time is at least 25 s and below 30 s, THE Anomaly_Meter SHALL show the Recovering state with the label "Restoring…".
2. WHILE the Anomaly_Meter is in Recovering, THE Anomaly_Meter SHALL raise the Meter_Percentage smoothly and continuously from 18% at 25 s to 100% at 30 s.
3. WHEN the Elapsed_Time reaches 30 s, THE Anomaly_Meter SHALL enter the Stable state, show the label "Anomalies flushed" and show a Meter_Percentage of exactly 100%.
4. WHILE the Anomaly_Meter is in Stable, THE Anomaly_Meter SHALL hold the Meter_Percentage at 100%.
5. WHEN the Phase is `beige`, THE Anomaly_Meter SHALL show the Stable state.
6. WHEN the atmosphere-sequence Skip_Intro event sets the Phase to `beige`, THE Anomaly_Meter SHALL show the Stable state within 1 second.
7. WHEN the dashboard loads in the `beige` Phase because the opening already completed in this Visit, THE Anomaly_Meter SHALL show the Stable state from the first frame, without replaying the story.
8. THE Opening_Config SHALL define the Recovering end time as 30 s and the labels "Restoring…" and "Anomalies flushed".
9. WHERE Reduced_Motion_Mode is on, THE Anomaly_Meter SHALL replace the smooth climb with a fade between 18% and 100% no longer than 400 ms.

### Requirement 27: Tabular figures

**User Story:** As a visitor, I want the meter digits to hold their position, so that the layout does not shift as numbers change.

#### Acceptance Criteria

1. THE Anomaly_Meter SHALL render the reading digits with tabular figures (`font-variant-numeric: tabular-nums`) in OSD monospace type.
2. THE Anomaly_Meter SHALL keep the reading element at a fixed width for the values 0% to 100%, so that its changing digits do not move any other element.
3. WHILE the Anomaly_Meter is in Detecting, THE Anomaly_Meter SHALL reserve the space of the reading so that the layout does not shift when the first percentage appears.
4. THE Anomaly_Meter SHALL keep text contrast at or above 4.5:1 against its background in the warm and dark palettes, except during the glitch phase.

### Requirement 28: Screen reader announcements

**User Story:** As a screen reader user, I want the meter state announced once per change, so that I can follow the story without a stream of numbers.

#### Acceptance Criteria

1. THE Anomaly_Meter SHALL expose the Meter_State label and the Meter_Percentage through a Live_Region with `aria-live="polite"`.
2. WHEN the Meter_State changes, THE Live_Region SHALL announce the new label and the Meter_Percentage once.
3. WHILE the Meter_State stays the same, THE Live_Region SHALL NOT announce changes of the Meter_Percentage.
4. WHILE the Anomaly_Meter is in Losing_Control, THE Live_Region SHALL NOT announce the label flicker and the digit scrambling.
5. WHILE the Anomaly_Meter is in Detecting, THE Live_Region SHALL announce the label without a percentage.
6. THE Anomaly_Meter SHALL hide the Dial artwork and the animated needle from assistive technology.
7. WHILE the Phase is `glitch`, THE Anomaly_Meter SHALL keep the true Meter_State label available to screen readers.

### Requirement 29: Atmosphere state as the only time source

**User Story:** As a developer, I want the meter to follow the atmosphere timer, so that the meter drop always starts exactly when the glitch does.

*This requirement is not numbered in the dev spec. It records the dev-spec rule "Its timings follow the phase timer" and the user's instruction that the meter never has its own timer. It uses the next free number and does not change REQ-23 to REQ-28.*

#### Acceptance Criteria

1. THE Anomaly_Meter SHALL read the Phase and the Elapsed_Time from the Atmosphere_State and SHALL derive the Meter_State, the label and the Meter_Percentage as a pure function of the Elapsed_Time and the Opening_Config.
2. THE Anomaly_Meter SHALL NOT create its own interval, timeout or clock to measure opening time.
3. WHILE the Atmosphere_State timer is paused because the browser tab is hidden, THE Anomaly_Meter SHALL keep its Meter_State and Meter_Percentage unchanged.
4. WHEN the Atmosphere_State timer resumes, THE Anomaly_Meter SHALL continue from the Elapsed_Time reported by the Atmosphere_State.
5. THE Anomaly_Meter SHALL read all times, percentages, labels and schedules from the Opening_Config, with no hardcoded value in components or in `lib/`.
6. IF the Opening_Config meter times are not strictly increasing, THEN THE Anomaly_Meter SHALL log a configuration error and show the Stable state.
7. WHEN the dashboard shows the Anomaly_Meter, THE Anomaly_Meter SHALL animate only the Dial needle, the reading and the Scanning_Bar, and SHALL leave the existing landing wander behaviour of `components/landing/AnomalyMeter.tsx` unchanged for the landing page.

### Requirement 30: Reuse of the built Dial

**User Story:** As a developer, I want the meter to reuse the existing dial, so that the dashboard matches the Figma design and no artwork is redrawn.

*Not numbered in the dev spec. Added from the clarify result.*

#### Acceptance Criteria

1. THE Anomaly_Meter SHALL render the Dial with the artwork `public/images/anomaly-meter.svg`, the needle, the pivot and the reading from the existing component.
2. THE Anomaly_Meter SHALL rotate the needle using `percentToNeedleDeg` and format the reading using `formatReading` from `lib/anomalyMeter.ts`.
3. THE Dial SHALL accept a Meter_Percentage value from its parent and SHALL NOT pick its own random target while a value is supplied.
4. THE Anomaly_Meter SHALL show the Meter_Percentage rounded to the same decimal places as the existing reading.
5. WHILE the Anomaly_Meter is in Detecting, THE Dial SHALL show the needle at its 0% position and a placeholder in place of the digits.

### Requirement 31: Meter schedule check (hook-worthy)

**User Story:** As a developer, I want an automatic check that the meter reaches 60% exactly when the glitch starts, so that a config edit cannot break the story.

*Not numbered in the dev spec. The dev spec's Kiro setup lists this as a hook on save of `opening.config.ts`.*

#### Acceptance Criteria

1. THE project SHALL provide a check function in `lib/` that evaluates the meter schedule against the phase timings in the Opening_Config.
2. WHEN the check runs, THE check function SHALL report a failure unless the Meter_Percentage at the glitch start time is exactly 60%.
3. WHEN the check runs, THE check function SHALL report a failure unless the glitch duration is 10 s.
4. WHEN the check runs, THE check function SHALL report a failure unless the Meter_Percentage is exactly 18% from 20 s until the end of Losing_Control.
5. WHEN the check runs, THE check function SHALL report a failure unless the Meter_Percentage is exactly 100% from 30 s.
6. WHEN the check runs, THE check function SHALL report a failure if the Flush_Schedule decreases at any point.
7. WHEN `config/opening.config.ts` is saved, THE Meter_Check_Hook SHALL run the check function and report each failure with the name of the failing rule.
8. THE project SHALL include property-based tests that, for any Elapsed_Time from 0 s to 30 s, check that the Meter_Percentage lies between 0 and 100, that Flushing is non-decreasing, and that the value at the glitch start is exactly 60%.
