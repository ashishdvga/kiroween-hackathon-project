# Requirements Document

## Introduction

The Preloader is a red CRT-textured loading screen that preloads every opening asset and shows a paced percentage counter with rotating subtitles. When the counter reaches 100%, the Preloader cuts to the dashboard automatically. This spec covers REQ-1 to REQ-7. REQ-34 (flash safety) and REQ-35 (reduced motion) apply across it. The Preloader is entered from the landing page (REQ-49 to REQ-55), which is specified separately. This spec defines only the hand-off from the landing page: the mount route, the shared Audio_Engine, the Preloader_Music and the start of asset loading. All timings, thresholds, percentages and labels live in `config/opening.config.ts` or `content/settings.json`, never in components. The visual design follows the Figma preloader frames.

### Deviations from the dev spec (owner-requested)

- REQ-2: the dev spec says progress is real and never a fake timer. The owner requested a paced counter instead. The counter is time-driven and gated on dashboard readiness, so it is not file-count progress.
- REQ-3 (CRT turn-on) and REQ-4 ("Open Monitor" CTA) are removed. The Preloader has no turn-on animation and no CTA, and it cuts to the dashboard automatically.
- REQ-5: the Jingle-then-Static_Hiss design is replaced by one looping Preloader_Music layer.
- REQ-6: the 15 s timeout is replaced by a 45 s safety cap.


Visual design (loading screen, counter and subtitle layout) follows the Figma preloader frames (file ZrjI3rmt9icDvWkBMrl7qI); see .kiro/steering/figma.md.

## Glossary

- **Preloader**: The component group in `components/preloader/` that runs from the Landing_Click until the dashboard is entered.
- **Opening_Assets**: Fonts, screen-texture overlays, globe textures and geometry, the compiled `places.json`, and every audio file used in the opening sequence. Post-opening assets are excluded.
- **Asset_Loader**: The module in `lib/` that fetches Opening_Assets and reports whether they have settled.
- **Dashboard_Ready**: The state in which all Opening_Assets have settled and the dashboard code has loaded, as reported by `lib/dashboardLoad.ts`. When the `/dashboard` route exists, Dashboard_Ready also includes that route being prefetched.
- **Loading_Screen**: The steady red screen that shows the Counter and the Subtitle.
- **Loading_Background**: The red CRT-texture image at `public/images/preloader-bg.jpg`.
- **Counter**: The integer percentage shown on the Loading_Screen, from 0% to 100%, driven by the Pacing_Plan and Dashboard_Ready.
- **Pacing_Plan**: The randomly generated schedule that takes the Counter from 0% to 95% over `loadingMinDurationMs` (9 s) in a random number of uneven segments. The segment count range (7 to 11) is set in `loadPacing` in the Opening_Config.
- **Hold_Value**: The Counter value of 95% at which the Counter waits until Dashboard_Ready.
- **Finish_Ramp**: The roughly 0.5 s climb of the Counter from the Hold_Value to 100%.
- **Subtitle**: The line of text under the Counter. Three Subtitles rotate every 3 s and loop.
- **Landing_Page**: The TV room page shown before the Preloader (REQ-49 to REQ-55), specified in the landing-page spec.
- **Landing_Click**: The visitor's activation of the Landing_Page prompt (REQ-52). It creates and unlocks the Audio_Engine and cuts to the Preloader.
- **Mount_Route**: Which of three views the app mounts on page load: Landing_Page, Preloader or the restored beige dashboard.
- **Preloader_Appearance**: The moment the Preloader is first rendered after the Landing_Click.
- **Preloader_Music**: The looping audio layer `preloaderMusic` (`public/audio/preloader-music.mp3`, about 20 s, 128 kbps) that plays while the Preloader is visible.
- **Audio_Engine**: The Web Audio API module in `lib/` with one GainNode per layer. One instance is created and unlocked in the Landing_Click and shared with the Preloader and the dashboard.
- **Safety_Cap**: The `timeoutMs` value in the Opening_Config, 45 s, counted from the Preloader_Appearance.
- **State_Machine**: The reducer or XState machine in `lib/` that owns phase and timer state.
- **Opening_Timer**: The 120 s timer that runs on the dashboard.
- **Opening_Config**: `config/opening.config.ts`.
- **Settings_File**: `content/settings.json`.
- **Reduced_Motion_Mode**: Active when the browser reports `prefers-reduced-motion: reduce` or the visitor has enabled Calm mode.
- **Visit**: One browser session, tracked with `sessionStorage`.
- **Dashboard_Entry**: The cut from the Preloader to the dashboard, which later navigates to the `/dashboard` route when that route exists.

## Requirements

### REQ-1 Preload assets

**User Story:** As a visitor, I want everything loaded before the experience starts, so that nothing pops in late.

#### Acceptance Criteria

1. WHEN the Landing_Page mounts, THE Asset_Loader SHALL begin fetching all Opening_Assets in the background (REQ-54).
2. THE Asset_Loader SHALL fetch fonts, screen-texture overlays, the Loading_Background, globe textures, globe geometry, `places.json` and every opening audio file.
3. THE Asset_Loader SHALL exclude post-opening assets from the preload set.
4. THE Opening_Assets SHALL total no more than 8 MB, with audio no more than 3 MB and the globe texture no more than 1 MB.
5. IF a single Opening_Asset fails to load, THEN THE Asset_Loader SHALL count that file as settled and continue loading the remaining files.
6. WHEN all Opening_Assets have settled and the dashboard code has loaded, THE Asset_Loader SHALL report Dashboard_Ready.

### REQ-2 Paced progress counter

**User Story:** As a visitor, I want a progress counter that moves steadily and finishes cleanly, so that the wait feels short and deliberate.

#### Acceptance Criteria

1. THE Loading_Screen SHALL display the Counter from 0% to 100%.
2. WHEN the Preloader_Appearance occurs, THE Preloader SHALL generate a Pacing_Plan with a random number of segments in the range set by `loadPacing` in the Opening_Config, which is 7 to 11.
3. WHEN the Preloader_Appearance occurs, THE Counter SHALL climb from 0% to the Hold_Value over `loadingMinDurationMs`, which is 9 s, following the Pacing_Plan with uneven pace between segments.
4. IF Dashboard_Ready has not been reported when the Counter reaches the Hold_Value, THEN THE Counter SHALL wait at the Hold_Value until Dashboard_Ready is reported.
5. WHEN the Counter has reached the Hold_Value and Dashboard_Ready is reported, THE Counter SHALL climb from the Hold_Value to 100% in the Finish_Ramp of about 0.5 s.
6. THE Counter SHALL never decrease.
7. THE Counter SHALL render with tabular figures.
8. THE Loading_Screen SHALL keep a steady red background with no pulsing, per REQ-34.
9. THE Loading_Screen SHALL keep text contrast at or above 4.5:1 against the red background, except where the Figma frame design sets a lower value for the glow effect.
10. WHILE Reduced_Motion_Mode is active, THE Counter SHALL swap to each new value without a transition.

### REQ-3 Removed: CRT turn-on

**User Story:** As the product owner, I want the CRT turn-on animation removed, so that the Preloader starts directly on the Loading_Screen.

#### Acceptance Criteria

1. THE Preloader SHALL show the Loading_Screen at the Preloader_Appearance without a turn-on animation, black screen, horizontal line or static noise stage.
2. WHEN the Landing_Click occurs, THE Preloader SHALL appear instantly with no transition, because the Preloader code is statically imported and its assets are preloaded on the Landing_Page (REQ-52, REQ-54).

### REQ-4 Removed: CTA, replaced by automatic dashboard entry

**User Story:** As a visitor, I want to be taken to the dashboard when loading ends, so that I need no extra click after the landing click.

#### Acceptance Criteria

1. WHEN the Counter reaches 100%, THE Preloader SHALL perform the Dashboard_Entry automatically.
2. THE Preloader SHALL show no CTA and no "Open Monitor" button.
3. WHEN the Dashboard_Entry occurs, THE State_Machine SHALL leave the Preloader phase, enter the warm phase and start the Opening_Timer.
4. THE Opening_Timer SHALL remain stopped until the Dashboard_Entry.
5. WHEN the `/dashboard` route exists, THE Preloader SHALL navigate to it at the Dashboard_Entry.

### REQ-5 Audio

**User Story:** As a visitor, I want music while loading and a clean hand-off to the dashboard sound, so that the wait feels intentional and no errors appear when audio is blocked.

#### Acceptance Criteria

1. THE Audio_Engine SHALL create and unlock its AudioContext in the Landing_Click (REQ-52).
2. WHEN the Preloader_Appearance occurs, THE Audio_Engine SHALL start the Preloader_Music as a looping layer with its own GainNode.
3. WHILE the Preloader is visible, THE Audio_Engine SHALL keep the Preloader_Music looping.
4. WHEN the Dashboard_Entry occurs, THE Audio_Engine SHALL stop the Preloader_Music.
5. WHEN the Dashboard_Entry occurs, THE Audio_Engine SHALL play the CRT click sound and start the warm-phase hum layer.
6. THE Audio_Engine SHALL keep the CRT click sound at no more than 6 dB above the ambient layer.
7. THE Audio_Engine SHALL load each audio file in Opus/OGG with an AAC fallback for Safari, except the Preloader_Music, which ships as MP3 until the owner supplies other formats.
8. IF the Preloader_Music file has failed to load, THEN THE Audio_Engine SHALL skip it, leave the visuals running and record no user-visible error.
9. IF the Audio_Engine could not create or unlock an AudioContext in the Landing_Click, THEN THE Preloader SHALL continue the experience with no sound and no visible error.

### REQ-6 Safety cap

**User Story:** As a visitor on a slow connection, I want to be let in eventually, so that I am never stuck on the loading screen.

#### Acceptance Criteria

1. IF Dashboard_Ready has not been reported when the Safety_Cap elapses, THEN THE Preloader SHALL run the Finish_Ramp and perform the Dashboard_Entry with the assets that loaded.
2. THE Preloader SHALL read the Safety_Cap from `timeoutMs` in the Opening_Config, which is 45 s counted from the Preloader_Appearance and not from the Landing_Page mount.
3. IF any audio file failed to load, THEN THE Audio_Engine SHALL skip the missing layer and continue the experience without that sound.
4. IF an asset arrives after the Safety_Cap, THEN THE Asset_Loader SHALL make it available to the dashboard without restarting the Preloader.

### REQ-7 Mobile

**User Story:** As a visitor on a phone, I want the full opening experience to work on my device, so that I do not get a reduced version.

#### Acceptance Criteria

1. THE Preloader SHALL render the Loading_Screen on viewports of 320 px width and above.
2. WHILE the viewport is mobile width, THE Loading_Screen SHALL render the Counter at 90 px and the Subtitle at 14 px.
3. THE Preloader SHALL sustain at least 30 fps on a mid-range phone and 60 fps on a recent laptop.
4. THE Preloader SHALL respond to orientation changes without restarting the Pacing_Plan or resetting the Counter.
5. WHEN the visitor taps the Landing_Page prompt on a touch device, THE Audio_Engine SHALL create and unlock the AudioContext within that tap (REQ-52).

### Loading screen layout

**User Story:** As a visitor, I want a loading screen that matches the CRT look of the rest of the experience, so that the mood starts at the first frame.

#### Acceptance Criteria

1. THE Loading_Screen SHALL use the Loading_Background as its background.
2. THE Loading_Screen SHALL render the Counter in VCR OSD Mono at 150 px on desktop, in white at 80% opacity with a soft glow.
3. THE Loading_Screen SHALL render the Subtitle in `#FFCD62` at 20 px on desktop.
4. THE Loading_Screen SHALL place the Counter and the Subtitle in a column 450 px wide with a fixed height of 240 px, so that a change of Subtitle text does not shift the layout.
5. THE Preloader SHALL read the font sizes, colours and column dimensions from the Opening_Config or CSS custom properties and not hardcode them in component logic.

### Loading messages

**User Story:** As a visitor, I want short advice and a content warning while I wait, so that I can prepare for the experience.

#### Acceptance Criteria

1. WHILE the Loading_Screen is visible, THE Preloader SHALL show one Subtitle at a time, rotating every 3 s and looping through the three Subtitles.
2. THE Preloader SHALL use these Subtitles in order: "Wear earphones for the best experience", "Turn your volume up", and "Contains flickering lights, flashing images and sudden sounds, PROCEED WITH CAUTION".
3. THE Preloader SHALL read the Subtitle texts and the 3 s rotation interval from the Opening_Config or the Settings_File.
4. WHILE Reduced_Motion_Mode is active, THE Preloader SHALL swap Subtitles without animated transitions.

### Mount routes

**User Story:** As a visitor, I want the site to open on the right screen for my situation, so that sound works and I never replay the opening.

#### Acceptance Criteria

1. WHEN the page loads on a first Visit, THE State_Machine SHALL mount the Landing_Page (REQ-49).
2. WHEN the Landing_Click occurs, THE State_Machine SHALL create the Audio_Engine, unlock its AudioContext and mount the Preloader within the cut time set in REQ-52, passing the same Audio_Engine instance to the Preloader.
3. WHEN the page is reloaded in the same Visit before the Dashboard_Entry, THE State_Machine SHALL mount the Landing_Page, because the browser requires a fresh click to unlock audio.
4. WHEN the page is reloaded in the same Visit after the Dashboard_Entry, THE State_Machine SHALL mount the restored beige dashboard directly.
5. WHEN the State_Machine mounts the restored beige dashboard, THE Asset_Loader SHALL load the Opening_Assets in the background.
6. THE Opening_Timer SHALL remain stopped on every Mount_Route until the Dashboard_Entry.

### Cross-cutting: REQ-34 and REQ-35

**User Story:** As a visitor with photosensitivity or motion sensitivity, I want the preloader to be safe and calm on request, so that I can use the site without harm.

#### Acceptance Criteria

1. THE Preloader SHALL flash no more than 3 times in any 1 s period (REQ-34).
2. THE Preloader SHALL show no saturated red flashes (REQ-34).
3. WHILE Reduced_Motion_Mode is active, THE Preloader SHALL replace each animation with a non-animated alternative, including the Counter and Subtitle swaps (REQ-35).
4. THE Preloader SHALL define colours as CSS custom properties so that a phase change is one class change.
5. THE Preloader SHALL read all timings, thresholds and labels from the Opening_Config or the Settings_File.

## Open Items

- The source and licence of `public/audio/preloader-music.mp3` are to be confirmed by the owner and recorded in credits (audio steering rule).
- The owner will share the shared sound mechanics (Audio_Engine layer handling) later. REQ-5 may be refined then.
- The `/dashboard` route does not exist yet. REQ-4 criterion 5 and the Dashboard_Ready definition apply once it does.
