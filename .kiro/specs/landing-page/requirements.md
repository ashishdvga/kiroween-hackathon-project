# Requirements Document

## Introduction

This spec covers the TV room landing page (REQ-49 to REQ-55 in `docs/dev-spec.md`). The landing page is the first screen a visitor sees. It shows a looping scene of a dark room lit by a CRT television, with one prompt on the TV's power button. Activating the prompt unlocks audio and cuts to the preloader.

The document describes the page as built (`components/landing/Landing.tsx`, `LandingGate.tsx`, `LandingRoot.tsx`, landing rules in `app/globals.css`, copy in `content/settings.json`). Where the build differs from the dev spec, the deviation is stated in its own requirement with a status of **accepted**, **open**, or **pending owner decision**.

### Deviation summary

| REQ | Deviation | Status |
| --- | --- | --- |
| REQ-50 | Pill icon is a pointer hand (per Figma), not a mouse-click icon. The pill is always visible on touch screens, with the beacon ring. No separate tap icon. | Accepted (Figma is the design source) |
| REQ-51 | Only the desktop cursor shift is built. Phone tilt and the iPhone auto-drift are not built. | Open: accepted descope or build later |
| REQ-52 | The cut within 100 ms is implemented by a synchronous swap but has not been measured. | Open: measurement outstanding |
| REQ-53 | The jingle plays from the preloader as a looping `preloader-music` layer, not a single 5 to 10 second play. The static-hiss continuation is superseded. | Accepted; see the preloader spec |
| REQ-54 | `landing.gif` is 731 KB (731,128 bytes), over the budget of about 500 KB. | Open |
| REQ-55 | The flashing-lights and sudden-sounds warning was removed from the landing page at the owner's request. | Pending owner decision: change or drop |


The Figma file key for the landing frames is ZrjI3rmt9icDvWkBMrl7qI; see .kiro/steering/figma.md for how frames map to this build.

## Glossary

- **Landing_Page**: The first screen of the site, rendered by `Landing.tsx`, showing the room scene and the Prompt.
- **Landing_Gate**: The client component `LandingGate.tsx` that chooses between the Landing_Page and the Preloader and handles activation.
- **Scene**: The container `.landing-scene` holding the Room_Image, the Still_Frame and the Prompt. It keeps the aspect ratio of the Room_Image and covers the viewport.
- **Room_Image**: The looping animated image `/images/landing.gif` (476 × 355 aspect ratio), configured as `landing.imageSrc` in `content/settings.json`.
- **Still_Frame**: A canvas copy of the Room_Image frame showing when reduced motion or Calm mode is active.
- **Prompt**: The single button on the TV's power button, composed of the Dot, the Ring and the Pill. Its accessible name is `landing.promptAriaLabel`.
- **Dot**: The 24 px circular marker at the TV power button position.
- **Ring**: The expanding outline animation (`landing-beacon`) drawn around the Dot.
- **Pill**: The label capsule to the left of the Dot containing the Prompt_Label and the Hand_Icon.
- **Prompt_Label**: The text "TURN SYSTEM ON", configured as `landing.promptLabel`.
- **Hand_Icon**: The pointer-hand SVG icon inside the Pill (Lucide "pointer", ISC licence).
- **Activation**: A click, a tap, or pressing Enter or Space while the Prompt has focus.
- **Audio_Engine**: The shared audio engine returned by `getSharedAudioEngine()` in `lib/audioEngine.ts`.
- **Preloader**: The loading screen specified in the preloader spec (REQ-1 to REQ-7), rendered by `PreloaderRoot`.
- **Opening_Assets**: The assets fetched by `startDashboardLoad()` in `lib/dashboardLoad.ts`.
- **Preloader_Assets**: The preloader background `/images/preloader-bg.jpg` and the font "VCR OSD Mono".
- **Reduced_Motion_Mode**: The state reported by `useReducedMotionMode()`, true when the system requests reduced motion or Calm mode is on.
- **Hover_Device**: A device matching the media query `(hover: hover)`.
- **Touch_Device**: A device matching the media query `(hover: none)`.
- **Visit**: One browser session, tracked through `sessionStorage` by `lib/visitStorage.ts`.
- **CTA_Activation**: The visitor's click on the "Open Monitor" CTA in the Preloader, recorded by `hasActivatedCta()`.

## Requirements

### Requirement 1: Landing is the first screen and silent (REQ-49)

**User Story:** As a visitor, I want the site to open on a quiet room scene, so that no sound surprises me before I choose to continue.

#### Acceptance Criteria

1. WHEN a visitor opens the site and CTA_Activation has not occurred in the current Visit, THE Landing_Gate SHALL render the Landing_Page.
2. WHILE the Landing_Page is shown, THE Landing_Page SHALL produce no audio output.
3. THE Landing_Page SHALL load only on the client, so that the Landing_Gate can read `sessionStorage` before it chooses a screen.
4. WHEN the Landing_Page is shown, THE Landing_Gate SHALL apply the `phase-landing` class to the document root and remove any other `phase-*` class.
5. WHILE the `phase-landing` class is applied, THE Landing_Page SHALL use a near-black background so that no white or red flash appears before the Room_Image.

### Requirement 2: Single prompt labelled "TURN SYSTEM ON" (REQ-50)

**User Story:** As a visitor, I want one clear prompt near the TV, so that I know what to do to start.

#### Acceptance Criteria

1. THE Landing_Page SHALL show exactly one Prompt.
2. THE Prompt SHALL display the Prompt_Label "TURN SYSTEM ON" read from `landing.promptLabel`.
3. THE Prompt SHALL be positioned at 61.3% of the Scene width and at 50.85% of the Scene height, which is the TV power button location in the Room_Image.
4. THE Pill SHALL be placed to the left of the Dot.
5. THE Pill SHALL show the Hand_Icon next to the Prompt_Label.
6. THE Prompt SHALL be a `button` element with the accessible name from `landing.promptAriaLabel` ("Turn system on. Starts sound.").
7. THE Prompt SHALL provide a 44 × 44 px hit target around the 24 px Dot.
8. THE Landing_Page SHALL render the Prompt_Label in the DM Sans typeface.
9. WHEN the Prompt has keyboard focus through keyboard navigation, THE Prompt SHALL show a 2 px white outline offset by 6 px.

### Requirement 3: Deviation, pointer-hand icon and touch pill (REQ-50)

**User Story:** As the owner, I want the deviation from the dev spec recorded, so that reviewers know the icon follows Figma.

#### Acceptance Criteria

1. THE Pill SHALL use the Hand_Icon on all devices, following the Figma design, instead of the mouse-click icon and the tap icon named in the dev spec. Status: accepted.
2. WHILE the device is a Touch_Device, THE Pill SHALL be visible at all times together with the Ring.
3. THE Landing_Page SHALL provide no separate tap icon for Touch_Device visitors.

### Requirement 4: Beacon ring while idle

**User Story:** As a visitor, I want a subtle cue on the power button, so that I can find the prompt without a visible button.

#### Acceptance Criteria

1. WHILE the Prompt is not hovered and not focused, THE Landing_Page SHALL animate the Ring around the Dot in a 2 second loop, scaling from 1 to 2.2 times and fading from an opacity of 0.8 to 0.
2. WHILE the Prompt is hovered or focused on a Hover_Device, THE Landing_Page SHALL hide the Ring and stop its animation.
3. WHILE the device is a Touch_Device, THE Landing_Page SHALL keep the Ring animating.

### Requirement 5: Hover and focus pill behaviour on Hover_Devices

**User Story:** As a mouse or keyboard visitor, I want the label to appear when I approach the button, so that the scene stays clean until I need the hint.

#### Acceptance Criteria

1. WHILE the device is a Hover_Device and the Prompt is neither hovered nor focused, THE Pill SHALL have an opacity of 0.
2. WHEN the Prompt is hovered or receives keyboard focus on a Hover_Device, THE Pill SHALL fade to an opacity of 1 over 150 ms.
3. WHILE the Prompt is hovered or focused on a Hover_Device, THE Dot SHALL blink between background colours `rgb(0 0 0 / 0.2)` and `rgb(0 0 0 / 0.6)` on a 1.6 second alternating loop.
4. WHILE the Prompt is hovered or focused on a Hover_Device, THE Pill SHALL blink between background colours `rgb(0 0 0 / 0.6)` and `rgb(0 0 0 / 0.8)` on a 1.6 second alternating loop.
5. WHILE the device is a Touch_Device, THE Dot and THE Pill SHALL blink with the same colours and the same 1.6 second alternating loop.
6. THE Landing_Page SHALL keep every blink and pulse at no more than 1 cycle per second of full-screen luminance change, so that the flash limit of REQ-34 holds.

### Requirement 6: Scene covers the viewport

**User Story:** As a visitor on any device, I want the room to fill my screen, so that there are no empty bars around it.

#### Acceptance Criteria

1. THE Landing_Page SHALL fix the root element to the viewport with no scrolling.
2. THE Scene SHALL keep the aspect ratio of the Room_Image (476 × 355) and cover the full viewport, centred, with cropping rather than letterboxing.
3. THE Scene SHALL follow the geometry of the Figma desktop (1200 × 600), tablet (641 × 800) and mobile (360 × 800) frames.
4. WHEN the viewport is resized, THE Prompt SHALL stay on the TV power button because its position is a percentage of the Scene.

### Requirement 7: Activation unlocks audio and cuts to the Preloader (REQ-52)

**User Story:** As a visitor, I want one click to start the experience, so that sound and the preloader begin together.

#### Acceptance Criteria

1. WHEN the visitor performs an Activation, THE Landing_Gate SHALL call `getSharedAudioEngine().unlock()` synchronously within the same event handler, so that the unlock happens inside the user gesture.
2. WHEN the visitor performs an Activation, THE Landing_Gate SHALL render the Preloader in the same state update, with no fade and no white flash.
3. THE Landing_Gate SHALL create and unlock the Audio_Engine that the Preloader and the dashboard later reuse.
4. WHEN the visitor presses Enter or Space while the Prompt has focus, THE Prompt SHALL perform the same Activation as a click.
5. IF the Audio_Engine fails to unlock, THEN THE Landing_Gate SHALL continue to the Preloader without showing an error.
6. WHEN the visitor performs an Activation, THE Landing_Gate SHALL complete the cut to the Preloader within 100 ms.

### Requirement 8: Deviation, 100 ms cut not measured (REQ-52)

**User Story:** As the owner, I want the unmeasured claim recorded, so that nobody treats the 100 ms target as verified.

#### Acceptance Criteria

1. THE Landing_Page SHALL record that the 100 ms cut time of Requirement 7, criterion 6 has not been measured. Status: open.
2. WHEN the measurement is made, THE team SHALL record the measured time from Activation to the first Preloader frame in this document.

### Requirement 9: Preloader music from the preloader (REQ-53)

**User Story:** As a visitor, I want the jingle to play once I click, so that the preloader has its sound.

#### Acceptance Criteria

1. THE Landing_Page SHALL NOT start any audio itself; the preloader music layer SHALL be started by the Preloader after Activation, as defined in the preloader spec.
2. THE preloader music layer (`preloader-music`) SHALL loop until the Preloader ends, replacing the single 5 to 10 second play stated in REQ-53. Status: accepted.
3. THE static-hiss continuation after the jingle stated in REQ-53 SHALL be superseded by the preloader spec. Status: accepted.

### Requirement 10: Fast landing and background preload (REQ-54)

**User Story:** As a visitor, I want the room to appear quickly and the next screens to be ready when I click, so that the cut feels instant.

#### Acceptance Criteria

1. THE Room_Image SHALL load eagerly with high fetch priority and synchronous decoding.
2. WHEN the Landing_Page is shown, THE Landing_Gate SHALL start `startDashboardLoad()` to fetch the Opening_Assets silently in the background.
3. WHEN the Landing_Page is shown, THE Landing_Gate SHALL fetch the Preloader_Assets, that is `/images/preloader-bg.jpg` and the font "VCR OSD Mono" at 150 px.
4. IF a Preloader_Assets fetch fails, THEN THE Landing_Gate SHALL ignore the failure and keep the Landing_Page usable.
5. THE Landing_Page SHALL show no loading indicator while it prefetches.

### Requirement 11: Deviation, Room_Image over budget (REQ-54)

**User Story:** As the owner, I want the size overrun visible, so that I can decide whether to compress it.

#### Acceptance Criteria

1. THE Room_Image `/images/landing.gif` SHALL be recorded as 731,128 bytes (about 731 KB), against the budget of about 500 KB for the landing images and the prompt together. Status: open.
2. WHEN the Room_Image is replaced or recompressed, THE team SHALL update the size recorded in this document.

### Requirement 12: Reduced motion and Calm mode still frame

**User Story:** As a visitor sensitive to motion, I want the room to hold still, so that nothing moves on the first screen.

#### Acceptance Criteria

1. WHILE Reduced_Motion_Mode is active, THE Landing_Page SHALL replace the Room_Image with the Still_Frame, drawn from the frame showing when the preference is read, because an animated GIF cannot be paused.
2. WHILE the Still_Frame is ready, THE Landing_Page SHALL hide the Room_Image with `visibility: hidden` and show the Still_Frame at the same size and position.
3. IF the Still_Frame cannot be drawn, THEN THE Landing_Page SHALL keep showing the Room_Image.
4. WHEN Reduced_Motion_Mode becomes inactive, THE Landing_Page SHALL hide the Still_Frame and show the Room_Image.
5. WHILE Reduced_Motion_Mode is active, THE Landing_Page SHALL stop the Dot blink, the Ring animation and the Pill blink and SHALL remove the Pill fade transition and the Scene transition.
6. WHILE Reduced_Motion_Mode is active, THE Landing_Page SHALL keep the Prompt operable and keep the Pill visible on Touch_Devices and on hover or focus on Hover_Devices.

### Requirement 13: Cursor shift on desktop (REQ-51, built part)

**User Story:** As a desktop visitor, I want the room to shift slightly with my cursor, so that it feels three-dimensional.

#### Acceptance Criteria

1. WHILE the device matches `(hover: hover) and (pointer: fine)` and Reduced_Motion_Mode is inactive, THE Landing_Page SHALL shift the Scene opposite to the cursor, by up to 10 px horizontally and 6 px vertically, through the CSS variables `--shift-x` and `--shift-y`.
2. WHEN the pointer moves, THE Landing_Page SHALL update the shift at most once per animation frame.
3. WHILE Reduced_Motion_Mode is active, THE Landing_Page SHALL apply no shift.
4. WHEN the Landing_Page is removed, THE Landing_Page SHALL remove the pointer listener and cancel any pending frame.

### Requirement 14: Deviation, phone tilt and auto-drift not built (REQ-51)

**User Story:** As the owner, I want the missing mobile motion recorded, so that the descope is a visible decision.

#### Acceptance Criteria

1. THE Landing_Page SHALL record that shifting with phone tilt (Android) and slow self-drift (iPhone) from REQ-51 are not built. Status: open, to be resolved as accepted descope or as future work.
2. THE Landing_Page SHALL record that the shift is a single-layer movement of the whole Scene, not separate depth layers of room, TV and armchair.
3. WHILE the device is a Touch_Device, THE Landing_Page SHALL show a static Scene with no shift.

### Requirement 15: Flashing-lights warning removed (REQ-55)

**User Story:** As the owner, I want the removed warning documented, so that the open safety question is not forgotten.

#### Acceptance Criteria

1. THE Landing_Page SHALL show no flashing-lights and sudden-sounds warning, because it was removed at the owner's request. Status: pending owner decision: change or drop.
2. THE Preloader SHALL continue to show the always-visible warning "Contains flickering lights, flashing images and sudden sounds." as required by the preloader spec, so that a warning appears before the opening sequence.
3. WHEN the owner decides to change REQ-55, THE team SHALL update this document and `content/settings.json` to match the decision.
4. WHEN the owner decides to drop REQ-55, THE team SHALL mark REQ-55 as dropped in `docs/dev-spec.md` and in this document.

### Requirement 16: Visit and reload rules

**User Story:** As a returning visitor in the same session, I want to skip steps I have already passed, so that I do not repeat the intro.

#### Acceptance Criteria

1. WHEN the page is reloaded in the same Visit after CTA_Activation, THE Landing_Gate SHALL skip the Landing_Page and render the Preloader path directly, which leads to the restored dashboard (REQ-22, REQ-3.7 of the preloader spec).
2. WHEN the page is reloaded in the same Visit before CTA_Activation, THE Landing_Gate SHALL show the Landing_Page again, because audio requires a fresh click.
3. WHEN the Landing_Gate skips the Landing_Page, THE Landing_Gate SHALL NOT start the Opening_Assets prefetch from the landing step.

### Requirement 17: Preloader background and VCR font ready on cut

**User Story:** As a visitor, I want the preloader to appear fully styled, so that I do not see a plain or mis-fonted frame.

#### Acceptance Criteria

1. WHEN Activation occurs after the Preloader_Assets prefetch has completed, THE Preloader SHALL display the background image and the "VCR OSD Mono" font on its first frame.
2. THE Landing_Page SHALL issue the Preloader_Assets requests as soon as the Landing_Page is shown, not on Activation.

### Requirement 18: Content from settings

**User Story:** As an editor, I want landing copy in the settings file, so that I can change it without touching components.

#### Acceptance Criteria

1. THE Landing_Page SHALL read the Prompt_Label, the Prompt accessible name and the Room_Image path from the `landing` object in `content/settings.json`.
2. THE Landing_Page SHALL hold no hardcoded timings for the opening sequence, which stay in `config/opening.config.ts`.
3. THE Landing_Page SHALL mark the Room_Image, the Still_Frame, the Pill and the Dot as `aria-hidden` and give the Room_Image an empty `alt`, so that screen readers announce only the Prompt.

### Requirement 19: Credits and licensing

**User Story:** As the owner, I want asset licences recorded, so that the submission is clean.

#### Acceptance Criteria

1. THE team SHALL record the licence of the Room_Image and of the Hand_Icon (Lucide, ISC) in `public/CREDITS.md`.
2. THE Landing_Page SHALL use only original, CC0, or licensed artwork and sounds.
