# Requirements Document

## Introduction

The Preloader is a CRT television turn-on that preloads every opening asset, shows real progress, and ends with one click on a call-to-action (CTA). That click unlocks audio and starts the 120 s opening timer on the dashboard. This spec covers REQ-1 to REQ-7. REQ-34 (flash safety) and REQ-35 (reduced motion) apply across it. The Preloader is entered from the landing page (REQ-49 to REQ-55), which is specified separately. This spec defines only the hand-off from the landing page: the mount route, the shared Audio_Engine, the Jingle and the start of asset loading. All timings, thresholds, percentages and labels live in `config/opening.config.ts` or `content/settings.json`, never in components.

## Glossary

- **Preloader**: The component group in `components/preloader/` that runs from page load until the CTA is clicked.
- **Opening_Assets**: Fonts, screen-texture overlays, globe textures and geometry, the compiled `places.json`, and every audio file used in the opening sequence. Post-opening assets are excluded.
- **Asset_Loader**: The module in `lib/` that fetches Opening_Assets and reports how many have loaded.
- **Progress_Value**: Integer percentage computed as files loaded divided by total files, multiplied by 100.
- **Loading_Screen**: The steady red screen that shows the Progress_Value and the loading messages.
- **Turn_On_Sequence**: The CRT animation: black screen, thin bright horizontal line at centre, line expands vertically, static noise, stabilisation into the Loading_Screen.
- **Landing_Page**: The TV room page shown before the Preloader (REQ-49 to REQ-55), specified in a separate landing spec. Its prompt click is the Landing_Click.
- **Landing_Click**: The visitor's activation of the Landing_Page prompt (REQ-52). It creates and unlocks the Audio_Engine and cuts to the Preloader.
- **Mount_Route**: Which of three views the app mounts on page load: Landing_Page, Preloader or the restored beige dashboard.
- **Preloader_Appearance**: The moment the Preloader is first rendered after the Landing_Click.
- **Jingle**: The 5 to 10 s track that plays once from Preloader_Appearance (REQ-53).
- **Static_Hiss**: The looping white-noise audio that plays after the Jingle ends, until the CTA is activated.
- **CTA**: The button that starts the experience. Its label comes from `content/settings.json`.
- **Audio_Engine**: The Web Audio API module in `lib/` with one GainNode per layer. One instance is created and unlocked in the Landing_Click and shared with the Preloader and the dashboard.
- **State_Machine**: The reducer or XState machine in `lib/` that owns phase and timer state.
- **Opening_Timer**: The 120 s timer that runs on the dashboard.
- **Opening_Config**: `config/opening.config.ts`.
- **Settings_File**: `content/settings.json`.
- **Reduced_Motion_Mode**: Active when the browser reports `prefers-reduced-motion: reduce` or the visitor has enabled Calm mode.
- **Visit**: One browser session, tracked with `sessionStorage`.

## Requirements

### REQ-1 Preload assets

**User Story:** As a visitor, I want everything loaded before the experience starts, so that nothing pops in late.

#### Acceptance Criteria

1. WHEN the Landing_Page mounts, THE Asset_Loader SHALL begin fetching all Opening_Assets in the background (REQ-54).
2. THE Asset_Loader SHALL fetch fonts, screen-texture overlays, globe textures, globe geometry, `places.json` and every opening audio file.
3. WHILE Opening_Assets are still loading and the REQ-6 timeout has not elapsed, THE Preloader SHALL keep the CTA hidden.
4. THE Asset_Loader SHALL exclude post-opening assets from the preload set.
5. THE Opening_Assets SHALL total no more than 8 MB, with audio no more than 3 MB and the globe texture no more than 1 MB.
6. IF a single Opening_Asset fails to load, THEN THE Asset_Loader SHALL count that file as settled and continue loading the remaining files.

### REQ-2 Real progress

**User Story:** As a visitor, I want an honest progress readout, so that I know how long the wait will be.

#### Acceptance Criteria

1. THE Loading_Screen SHALL display the Progress_Value from 0% to 100%.
2. WHEN a file settles, THE Asset_Loader SHALL update the Progress_Value to files settled divided by total files.
3. THE Loading_Screen SHALL derive the Progress_Value only from Asset_Loader results and not from a timer.
4. THE Loading_Screen SHALL render the Progress_Value with tabular figures.
5. THE Loading_Screen SHALL keep a steady red background with no pulsing, per REQ-34.
6. THE Loading_Screen SHALL keep text contrast at or above 4.5:1 against the red background.

### REQ-3 CRT turn-on

**User Story:** As a visitor, I want the screen to switch on like an old CRT television, so that the haunted mood starts at the first frame.

#### Acceptance Criteria

1. WHEN the Preloader mounts on a first Visit, THE Turn_On_Sequence SHALL play in this order: black screen, thin bright horizontal line at centre, line expands vertically, static noise, stabilisation into the Loading_Screen.
2. THE Turn_On_Sequence SHALL last at least the minimum duration set in the Opening_Config, which is 2.5 s.
3. IF loading finishes before the minimum duration has elapsed, THEN THE Preloader SHALL hold the Turn_On_Sequence until the minimum duration has elapsed before it shows the CTA.
4. WHEN the Turn_On_Sequence has played once in a Visit, THE Preloader SHALL not replay it for the rest of that Visit.
5. WHILE Reduced_Motion_Mode is active, THE Preloader SHALL replace the Turn_On_Sequence with a fade from black to the Loading_Screen.
6. THE Turn_On_Sequence SHALL contain no more than 3 flashes in any 1 s period and no saturated red flashes, per REQ-34.
7. WHEN the page is reloaded in the same Visit after the CTA was activated, THE Preloader SHALL load the Opening_Assets in the background and go straight to the restored beige dashboard, without the Turn_On_Sequence, the Loading_Screen or the CTA.

### REQ-4 CTA

**User Story:** As a visitor, I want to start the experience with one deliberate click, so that sound and timing begin when I am ready.

#### Acceptance Criteria

1. WHEN the Progress_Value reaches 100% and the minimum turn-on duration has elapsed, THE Preloader SHALL show the CTA and wait for input.
2. THE Opening_Timer SHALL remain stopped until the visitor activates the CTA.
3. THE Preloader SHALL read the CTA label from the Settings_File.
4. THE CTA SHALL be operable by mouse, touch and keyboard.
5. THE CTA SHALL show a visible focus outline.
6. WHEN the visitor activates the CTA, THE State_Machine SHALL leave the Preloader phase, enter the warm phase and start the Opening_Timer.
7. WHEN the CTA is shown, THE Preloader SHALL move keyboard focus to the CTA.

### REQ-5 Audio

**User Story:** As a visitor, I want the static and the click to be heard when my browser allows it, so that the turn-on feels physical without causing errors.

#### Acceptance Criteria

1. WHEN the Preloader_Appearance occurs, THE Audio_Engine SHALL play the Jingle once (REQ-53), using the AudioContext already unlocked by the Landing_Click (REQ-52).
2. WHEN the Jingle ends, THE Audio_Engine SHALL start the Static_Hiss in a loop and continue it until the visitor activates the CTA, including when loading is still running (REQ-53).
3. WHEN the visitor activates the CTA, THE Audio_Engine SHALL start the audio engine layers for the dashboard.
4. WHEN the visitor activates the CTA, THE Audio_Engine SHALL stop the Jingle if still playing and stop the Static_Hiss.
5. WHEN the visitor activates the CTA, THE Audio_Engine SHALL play the CRT click sound.
6. WHEN the visitor activates the CTA, THE Preloader SHALL cut to the dashboard and THE Audio_Engine SHALL start the warm-phase layer.
7. THE Audio_Engine SHALL keep the CRT click sound at no more than 6 dB above the ambient layer.
8. THE Audio_Engine SHALL load each audio file, including the Jingle, in Opus/OGG with an AAC fallback for Safari.
9. IF the Jingle or the Static_Hiss file has failed to load, THEN THE Audio_Engine SHALL skip that sound, leave the visuals running and record no user-visible error.

### REQ-6 Timeout

**User Story:** As a visitor on a slow connection, I want to be let in eventually, so that I am never stuck on the loading screen.

#### Acceptance Criteria

1. IF loading has not finished when the timeout set in the Opening_Config elapses, which is 15 s counted from the Preloader_Appearance and not from the Landing_Page mount, THEN THE Preloader SHALL show the CTA and continue with the assets that loaded.
2. WHEN the timeout elapses, THE Loading_Screen SHALL show the Progress_Value reached at that moment.
3. IF any audio file failed to load, THEN THE Audio_Engine SHALL skip the missing layer and continue the experience without that sound.
4. IF the Audio_Engine could not create or unlock an AudioContext in the Landing_Click, THEN THE Preloader SHALL continue the experience with no sound and no visible error.
5. IF an asset arrives after the timeout, THEN THE Asset_Loader SHALL make it available to the dashboard without restarting the Preloader.

### REQ-7 Mobile

**User Story:** As a visitor on a phone, I want the full opening experience to work on my device, so that I do not get a reduced version.

#### Acceptance Criteria

1. THE Preloader SHALL render the Turn_On_Sequence, Loading_Screen and CTA on viewports of 320 px width and above.
2. THE CTA SHALL have a touch target of at least 44 by 44 CSS px.
3. THE Preloader SHALL sustain at least 30 fps on a mid-range phone and 60 fps on a recent laptop.
4. THE Preloader SHALL respond to orientation changes without restarting the Turn_On_Sequence or resetting the Progress_Value.
5. WHEN the visitor taps the Landing_Page prompt on a touch device, THE Audio_Engine SHALL create and unlock the AudioContext within that tap (REQ-52).

### Mount routes

**User Story:** As a visitor, I want the site to open on the right screen for my situation, so that sound works and I never replay the opening.

#### Acceptance Criteria

1. WHEN the page loads on a first Visit, THE State_Machine SHALL mount the Landing_Page (REQ-49).
2. WHEN the Landing_Click occurs, THE State_Machine SHALL create the Audio_Engine, unlock its AudioContext and mount the Preloader within the cut time set in REQ-52, passing the same Audio_Engine instance to the Preloader.
3. WHEN the page is reloaded in the same Visit after the CTA was activated, THE State_Machine SHALL mount the restored beige dashboard directly, as set out in REQ-3 criterion 7.
4. WHEN the page is reloaded in the same Visit before the CTA was activated, THE State_Machine SHALL mount the Landing_Page, because the browser requires a fresh click to unlock audio.
5. WHEN the State_Machine mounts the restored beige dashboard, THE Asset_Loader SHALL load the Opening_Assets in the background.
6. THE Opening_Timer SHALL remain stopped on every Mount_Route until the CTA is activated.

### Loading messages

**User Story:** As a visitor, I want short advice and a content warning while I wait, so that I can prepare for the experience.

#### Acceptance Criteria

1. WHILE the Loading_Screen is visible, THE Preloader SHALL show one rotating message at a time, cycling through "Wear earphones for the best experience." and "Turn your volume up."
2. WHILE the Loading_Screen is visible, THE Preloader SHALL show the fixed message "Contains flickering lights, flashing images and sudden sounds." without rotating it.
3. THE Preloader SHALL read the message texts and the rotation interval from the Opening_Config.
4. WHILE Reduced_Motion_Mode is active, THE Preloader SHALL swap rotating messages without animated transitions.

### Cross-cutting: REQ-34 and REQ-35

**User Story:** As a visitor with photosensitivity or motion sensitivity, I want the preloader to be safe and calm on request, so that I can use the site without harm.

#### Acceptance Criteria

1. THE Preloader SHALL flash no more than 3 times in any 1 s period (REQ-34).
2. THE Preloader SHALL show no saturated red flashes (REQ-34).
3. WHILE Reduced_Motion_Mode is active, THE Preloader SHALL replace each animation with a non-animated or fade alternative (REQ-35).
4. THE Preloader SHALL define colours as CSS custom properties so that a phase change is one class change.
5. THE Preloader SHALL read all timings, thresholds and labels from the Opening_Config or the Settings_File.

## Open Items

- Resolved: the CTA label is "Open Monitor", stored in `content/settings.json`.
