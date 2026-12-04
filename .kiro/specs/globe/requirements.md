# Requirements Document

## Introduction

The Globe is the centre of the Erebos Archive dashboard and the visitor's first task: rotate it and see the haunted locations scattered across the world. It is a low-poly sphere rendered with react-three-fiber, textured with `globe.png`, with one glowing point per published place. It reads as a faded paper map in the warm phase, dims with brighter and redder points in the dark phase, and jitters during the glitch phase.

This document covers REQ-8 to REQ-14 from `docs/dev-spec.md`. Requirement numbers match the dev spec. Criteria that come from the clarify answers and are NOT in the dev spec are tagged **[ASSUMPTION]**. Requirements 101 to 109 (tagged ASM-1 to ASM-9) have no dev-spec number, are entirely assumptions, and use numbers above 100 so they cannot be confused with REQ-n. Requirement 109 (zoom) is a later addition, requested after the globe shipped, to make dense clusters of points easier to tell apart.

Out of scope: the place preview (specified separately), the glitch scramble of dashboard text (REQ-18), and the phase timer (REQ-15).

## Glossary

- **Globe**: The three-dimensional low-poly sphere component in the dashboard centre, including its points and input handling.
- **Place_Point**: A small glowing marker on the Globe, positioned by latitude and longitude of one published place.
- **Places_Data**: The static `places.json` compiled at build time from published places (REQ-45, REQ-47).
- **Visitor**: A person using the dashboard with a mouse, finger or keyboard.
- **Phase**: One of Warm, Dark, Glitch or Recovery, as reported by the phase state machine.
- **Instruction_Prompt**: The one-at-a-time text in the dashboard bottom right area that tells the Visitor what to do with the Globe.
- **Hover_Label**: A DOM on-screen-display (OSD) monospace overlay showing a place's name and country.
- **Idle_Spin**: Slow automatic rotation of the Globe when no input is active.
- **Inertia**: Continued rotation after the Visitor releases a drag, decaying to a stop.
- **Rotation_Total**: Cumulative angle in degrees by which the Visitor has rotated the Globe through input since the current Instruction_Prompt appeared. Idle_Spin does not count.
- **Globe_Config**: The globe section of `config/opening.config.ts` holding every timing, angle, speed, label, pixel-ratio cap and jitter value.
- **Select_Seam**: The `onSelectPlace(place)` callback prop on the Globe, reserved for the place preview spec.
- **Reduced_Motion**: The state in which `prefers-reduced-motion` is set or Calm mode is on.
- **Globe_Texture**: The `globe.png` file in `public/textures/`.
- **Zoom_In** / **Zoom_Out**: The two small on-screen buttons near the Globe that step the zoom level in or out, for visitors without a wheel or a touch gesture.
- **Min_Zoom** / **Max_Zoom**: The camera-distance limits of the zoom range in Globe_Config. Min_Zoom is the default, zoomed-out view; Max_Zoom is the closest the Visitor can zoom in.

## Requirements

### Requirement 8: Drag rotation with inertia (REQ-8)

**User Story:** As a visitor, I want to drag the globe with a mouse or finger, so that I can look at any part of the world.

#### Acceptance Criteria

1. WHEN the Visitor drags on the Globe with a mouse, THE Globe SHALL rotate in the drag direction in proportion to the pointer movement.
2. WHEN the Visitor drags on the Globe with one finger, THE Globe SHALL rotate in the drag direction in proportion to the finger movement.
3. WHEN the Visitor releases a drag, THE Globe SHALL continue rotating with Inertia and slow to a stop.
4. THE Globe SHALL read the Inertia decay rate from Globe_Config. **[ASSUMPTION]**
5. WHILE the Visitor drags the Globe, THE Globe SHALL limit vertical tilt to the range set in Globe_Config so the poles stay upright. **[ASSUMPTION]**
6. WHILE Reduced_Motion is active, WHEN the Visitor releases a drag, THE Globe SHALL apply one final position update reflecting the last movement delta and then stop at once without Inertia. **[ASSUMPTION]**
7. WHILE Reduced_Motion is active, THE Globe SHALL still rotate in response to manual dragging. **[ASSUMPTION]**

### Requirement 9: Idle spin (REQ-9)

**User Story:** As a visitor, I want the globe to turn slowly when I leave it alone, so that the dashboard feels alive.

#### Acceptance Criteria

1. WHEN 5 seconds have passed with no Visitor input on the Globe, THE Globe SHALL start Idle_Spin.
2. THE Globe SHALL read the 5-second idle delay and the Idle_Spin speed from Globe_Config. **[ASSUMPTION]**
3. WHEN the Visitor starts a drag, THE Globe SHALL stop Idle_Spin.
4. WHILE Reduced_Motion is active, THE Globe SHALL keep Idle_Spin stopped. **[ASSUMPTION]**

### Requirement 10: One point per place (REQ-10)

**User Story:** As a visitor, I want to see a point for every haunted place, so that I know where the legends are.

#### Acceptance Criteria

1. THE Globe SHALL render exactly one Place_Point for each place in Places_Data.
2. THE Globe SHALL position each Place_Point at the place's latitude and longitude on the sphere surface.
3. THE Globe SHALL render each Place_Point as a softly glowing point.
4. WHILE the Phase is Warm or Recovery, THE Globe SHALL show the Globe_Texture as a faded paper map in beige and ink with soft Place_Points. **[ASSUMPTION: Recovery follows the warm look because the dashboard returns to beige, REQ-21]**
5. WHILE the Phase is Dark, THE Globe SHALL dim the map and render Place_Points brighter and redder.
6. WHEN the Phase changes, THE Globe SHALL take its colours from the CSS custom properties of the new Phase through one class change. **[ASSUMPTION]**
7. IF Places_Data contains zero places, THEN THE Globe SHALL render the sphere without Place_Points and without error.

### Requirement 11: Hover label (REQ-11)

**User Story:** As a visitor, I want to see a place's name and country when I point at it, so that I can tell the points apart.

#### Acceptance Criteria

1. WHEN the Visitor hovers over a Place_Point, THE Globe SHALL show a Hover_Label with the place's name and country in OSD monospace text.
2. WHEN the Visitor moves the pointer off the Place_Point, THE Globe SHALL hide the Hover_Label.
3. THE Globe SHALL render the Hover_Label as a DOM overlay positioned near the Place_Point, not as text inside the WebGL canvas. **[ASSUMPTION]**
4. WHEN the Visitor taps a Place_Point on a touch screen, THE Globe SHALL show the Hover_Label for the duration set in Globe_Config and then hide the Hover_Label. **[ASSUMPTION]**
5. WHILE the Place_Point is on the far side of the sphere, THE Globe SHALL hide the Hover_Label for that Place_Point. **[ASSUMPTION]**
6. THE Hover_Label SHALL meet a 4.5:1 text contrast ratio against its background in both palettes (REQ-39).

### Requirement 12: Instruction prompt advance (REQ-12)

**User Story:** As a visitor, I want short instructions that follow what I do, so that I learn the globe without reading a manual.

#### Acceptance Criteria

1. WHEN the dashboard first appears, THE Instruction_Prompt SHALL show "Drag to rotate the globe."
2. WHEN Rotation_Total reaches at least 45 degrees, THE Instruction_Prompt SHALL advance to "Each light is a haunted place."
3. THE Globe SHALL read the 45-degree threshold and both prompt strings from Globe_Config or `content/settings.json`. **[ASSUMPTION: the dev spec lists prompts under settings; the 45 degrees value is placed in Globe_Config]**
4. WHILE the Phase is Glitch, THE Globe SHALL leave Rotation_Total unchanged. If the Instruction_Prompt had already advanced past "Drag to rotate the globe." before Glitch started, it SHALL keep showing its already-advanced text through the Glitch phase, independent of the frozen Rotation_Total. **[ASSUMPTION]**
5. WHEN a later prompt is added by the place preview spec, THE Instruction_Prompt SHALL accept it as a further entry in the prompt list. **[ASSUMPTION]**
6. WHEN the Instruction_Prompt advances, THE Instruction_Prompt SHALL change text without flashing and without animation that violates REQ-34.

### Requirement 13: Glitch behaviour (REQ-13)

**User Story:** As a visitor, I want the globe to break with the rest of the screen during the glitch, so that the sequence feels consistent.

#### Acceptance Criteria

1. WHILE the Phase is Glitch, THE Globe SHALL ignore drag, hover, tap and keyboard rotation input.
2. WHILE the Phase is Glitch, THE Globe SHALL apply positional jitter, using the amplitude and rate from Globe_Config. **[ASSUMPTION: values]**
3. WHILE the Phase is Glitch, THE Globe SHALL keep brightness and colour constant, with no brightness flicker. **[ASSUMPTION]**
4. WHEN the Phase changes from Glitch to Recovery, THE Globe SHALL respond to input again and stop jitter within 1 second (REQ-21).
5. WHEN the Phase becomes Glitch while a drag or Inertia is in progress, THE Globe SHALL end the drag and stop Inertia. **[ASSUMPTION]**
6. WHILE the Phase is Glitch and Reduced_Motion is active, THE Globe SHALL show a still frame with no jitter and ignore input. **[ASSUMPTION]**
7. WHILE the Phase is Glitch, THE Globe SHALL hide any visible Hover_Label. **[ASSUMPTION]**

### Requirement 14: Click seam (REQ-14)

**User Story:** As a developer, I want a defined hook for place selection, so that the place preview spec can attach without reworking the globe.

#### Acceptance Criteria

1. THE Globe SHALL expose the Select_Seam as an optional `onSelectPlace(place)` prop. **[ASSUMPTION: prop shape]**
2. WHEN the Visitor clicks a Place_Point, THE Globe SHALL perform no visible action while no handler is passed to the Select_Seam.
3. THE Globe SHALL leave the Select_Seam unconnected to any component in this feature. **[ASSUMPTION]**

### Requirement 101: Lazy loading and asset budget (ASM-1, assumption)

**User Story:** As a visitor, I want the globe to load without delaying the page, so that the preloader and dashboard stay fast.

#### Acceptance Criteria

1. THE Globe SHALL be loaded as a client-only dynamic import with server-side rendering disabled. **[ASSUMPTION]**
2. THE Globe_Texture SHALL be 1 MB or smaller.
3. THE Globe SHALL use a low-poly sphere with the segment count set in Globe_Config. **[ASSUMPTION]**
4. THE Globe SHALL load the Globe_Texture and Places_Data through the preloader asset list (REQ-1).
5. IF the Globe_Texture fails to load, THEN THE Globe SHALL render the sphere in a flat palette colour, and SHALL keep the Place_Points working independently: a failure of the flat-colour fallback and a failure of the Place_Points are tracked and reported as separate failures, not a single combined one. **[ASSUMPTION]**
6. IF WebGL is unavailable, THEN THE Globe SHALL show a plain text list of places in place of the sphere. **[ASSUMPTION]**

### Requirement 102: Frame rate and pixel ratio (ASM-2, assumption)

**User Story:** As a visitor on any device, I want smooth motion, so that the globe is usable on a laptop or a phone.

#### Acceptance Criteria

1. THE Globe SHALL render at 60 frames per second on a recent laptop.
2. THE Globe SHALL render at 30 frames per second or better on a mid-range phone.
3. THE Globe SHALL cap the renderer pixel ratio at the desktop value in Globe_Config on screens 768 px wide or wider. **[ASSUMPTION]**
4. THE Globe SHALL cap the renderer pixel ratio at the mobile value in Globe_Config on screens narrower than 768 px. **[ASSUMPTION]**
5. WHILE the browser tab is hidden, THE Globe SHALL pause rendering. **[ASSUMPTION]**

### Requirement 103: Configuration (ASM-3, assumption)

**User Story:** As a developer, I want every globe number in one place, so that I can tune the globe without editing components.

#### Acceptance Criteria

1. THE Globe SHALL read the idle delay, Idle_Spin speed, Inertia decay, tilt limit, 45-degree advance threshold, tap-label duration, jitter amplitude, jitter rate, segment count and pixel-ratio caps from Globe_Config.
2. THE Globe SHALL contain none of those values as literals in component code.

### Requirement 104: Accessible place list and keyboard rotation (ASM-4, assumption)

**User Story:** As a keyboard or screen reader user, I want to reach the places and turn the globe without a pointer, so that the globe is not a barrier.

#### Acceptance Criteria

1. THE Globe SHALL provide a visually hidden list of every place in Places_Data, with name and country for each entry, available to screen readers. **[ASSUMPTION]**
2. WHEN the Globe has keyboard focus and the Visitor presses an arrow key, THE Globe SHALL rotate by the step angle in Globe_Config in the arrow direction. **[ASSUMPTION]**
3. WHEN arrow-key rotation adds to Rotation_Total, THE Globe SHALL count it toward the 45-degree prompt advance. **[ASSUMPTION]**
4. THE Globe SHALL be reachable by keyboard tab order and show a visible focus outline in both palettes (REQ-38).
5. THE Globe SHALL expose an accessible name that describes it as an interactive globe of haunted places. **[ASSUMPTION]**

### Requirement 105: Reduced motion alternatives (ASM-5, assumption)

**User Story:** As a visitor sensitive to motion, I want the globe to stop animating on its own, so that I stay comfortable.

#### Acceptance Criteria

1. WHILE Reduced_Motion is active, THE Globe SHALL show no Idle_Spin, no Inertia and no jitter. **[ASSUMPTION]**
2. WHILE Reduced_Motion is active, THE Globe SHALL change colours between Phases by direct switch or fade without movement. **[ASSUMPTION]**
3. WHILE Reduced_Motion is active, THE Globe SHALL keep manual drag and arrow-key rotation working. **[ASSUMPTION]**

### Requirement 106: Flash safety (ASM-6, assumption)

**User Story:** As a visitor, I want the globe to stay within safe flash limits, so that it cannot trigger a seizure.

#### Acceptance Criteria

1. THE Globe SHALL change brightness or colour at most 3 times in any 1 second (REQ-34).
2. THE Globe SHALL use no saturated red flashes.

### Requirement 107: Touch behaviour (ASM-7, assumption)

**User Story:** As a phone visitor, I want the globe to respond to touch without blocking page behaviour, so that the compact layout works (REQ-43).

#### Acceptance Criteria

1. WHEN the Visitor drags with one finger on the Globe, THE Globe SHALL rotate and not scroll or zoom the page. A two-finger pinch zooms the Globe itself (Requirement 109) rather than the page. **[ASSUMPTION]**
2. WHERE the screen is narrower than 768 px, THE Globe SHALL fill the centre area without covering the controls row (REQ-43).
3. WHEN the Visitor taps a Place_Point with a finger, THE Globe SHALL treat the touch as a tap and not as a drag. **[ASSUMPTION]**

### Requirement 108: Phase input source (ASM-8, assumption)

**User Story:** As a developer, I want the globe to follow the phase state machine, so that the globe has no timer of its own.

#### Acceptance Criteria

1. THE Globe SHALL receive the current Phase from the phase state machine in `lib/`. **[ASSUMPTION]**
2. THE Globe SHALL run no phase timer of its own.
3. IF the Skip intro control is used, THEN THE Globe SHALL show the restored beige look and accept input at once. **[ASSUMPTION]**

### Requirement 109: Zoom (ASM-9, assumption)

**User Story:** As a visitor, I want to zoom into the globe, so that I can tell apart points that sit close together in a cluster.

*Not in `docs/dev-spec.md`. Added at the product owner's request after the shipped globe made it hard to pick out an individual point in a dense cluster.*

#### Acceptance Criteria

1. WHEN the Visitor scrolls the mouse wheel or trackpad over the Globe, THE Globe SHALL zoom in on scroll toward the Globe and zoom out on scroll away from the Globe, centred on the current view. **[ASSUMPTION]**
2. WHEN the Visitor pinches with two fingers on the Globe, THE Globe SHALL zoom in on a spreading pinch and zoom out on a pinching-closed gesture, and SHALL NOT zoom or scroll the surrounding page. **[ASSUMPTION]**
3. THE Globe SHALL show a Zoom_In control and a Zoom_Out control near the Globe, each operable by click, tap, Enter and Space, for visitors without a wheel or a touch gesture. **[ASSUMPTION]**
4. THE Globe SHALL clamp the zoom between Min_Zoom and Max_Zoom from Globe_Config. **[ASSUMPTION]**
5. THE Globe SHALL set Min_Zoom to the camera distance already used before this requirement (REQ-101 to REQ-14's `cameraZ`), so the Globe never zooms out past the current default view. **[ASSUMPTION]**
6. THE Globe SHALL set Max_Zoom to a camera distance close enough that two Place_Points 1 degree of arc apart on the sphere surface render far enough apart on screen to click independently. **[ASSUMPTION]**
7. WHEN the Visitor stops scrolling, pinching or pressing a Zoom control, THE Globe SHALL hold the current zoom level and SHALL NOT zoom back out on its own. **[ASSUMPTION]**
8. Idle_Spin, Inertia and drag rotation SHALL continue to work at any zoom level between Min_Zoom and Max_Zoom. **[ASSUMPTION]**
9. WHILE the Phase is Glitch, THE Globe SHALL ignore scroll, pinch and the Zoom controls, consistent with Requirement 13. **[ASSUMPTION]**
10. THE Globe SHALL read Min_Zoom, Max_Zoom and the zoom step per scroll notch, pinch unit and Zoom control press from Globe_Config, with no literal zoom value in component code. **[ASSUMPTION]**
11. THE Zoom_In and Zoom_Out controls SHALL be reachable by keyboard tab order and SHALL show a visible focus outline in both palettes (REQ-38, REQ-39).
12. WHEN the Globe is at Min_Zoom, THE Zoom_Out control SHALL be disabled; WHEN the Globe is at Max_Zoom, THE Zoom_In control SHALL be disabled. **[ASSUMPTION]**
13. WHILE Reduced_Motion is active, THE Globe SHALL change zoom level by direct jump rather than an eased or inertial animation. **[ASSUMPTION]**
14. THE Globe SHALL change zoom level at most 3 times in any 1 second when the change would alter overall brightness or colour (REQ-34); this does not limit the rate of smooth, continuous zoom brightness-neutral motion itself. WHEN a 4th brightness-altering zoom change is requested within the same 1-second window, THE Globe SHALL drop that request and hold the current zoom level until the window resets, rather than queue it. **[ASSUMPTION]**
15. THE Globe SHALL keep the whole sphere silhouette inside the camera frustum at every zoom level between Min_Zoom and Max_Zoom, widening the vertical field of view as the camera approaches Max_Zoom rather than clipping the sphere's edges against `.globe-box`. **[FIXED]**
