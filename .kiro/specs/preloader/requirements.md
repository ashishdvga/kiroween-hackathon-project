# Requirements: Preloader (REQ-1 to REQ-7)

## Introduction
A CRT television turn-on that preloads every opening asset, shows real progress, and ends with one click ("Open Monitor"). That click unlocks sound and starts the opening timer.

## Requirements

### REQ-1 Preload assets
**User Story:** As a visitor, I want everything loaded before the experience starts, so nothing pops in late.
1. WHEN the site loads THEN the system SHALL preload fonts, screen-texture overlays, globe textures and geometry, the places data, and every audio file used in the opening sequence.
2. THE system SHALL NOT show the CTA until loading completes or REQ-6 triggers.

### REQ-2 Real progress
1. THE loading screen SHALL show a red screen with progress from 0 to 100%, computed as files loaded / total files.
2. THE system SHALL NOT use a fake timer for progress.

### REQ-3 CRT turn-on
1. THE sequence SHALL be: black screen, thin bright horizontal line at centre, line expands vertically, static noise, stabilises into the red loading screen.
2. THE turn-on SHALL last at least 2.5 s even if loading finishes sooner.
3. THE turn-on SHALL play only once per visit.

### REQ-4 CTA
1. WHEN loading reaches 100% THEN the system SHALL show the CTA and wait.
2. THE opening timer SHALL NOT start until the visitor clicks the CTA.
3. THE CTA label SHALL come from content/settings.json (resolve "Open Monitor" vs "Turn on Monitor" first).

### REQ-5 Audio
1. WHEN static appears THEN the system SHALL try to play the static hiss until the CTA is clicked.
2. IF the browser blocks the hiss THEN the static SHALL continue silently with no error.
3. WHEN the CTA is clicked THEN the system SHALL start the audio engine, play the CRT click, cut to the dashboard and start the warm-phase sound.

### REQ-6 Timeout
1. IF loading has not finished after 15 s THEN the system SHALL show the CTA anyway and continue with what loaded.
2. IF audio failed to load THEN the system SHALL continue with no sound.

### REQ-7 Mobile
1. THE full opening experience SHALL run on mobile, optimised for touch and small screens, within the performance budget.

## Loading messages (rotating, one at a time)
- "Wear earphones for the best experience."
- "Turn your volume up."
- Always visible, not rotated: "Contains flickering lights, flashing images and sudden sounds."

## Cross-cutting
- REQ-34 (no more than 3 flashes/second, no saturated red flashes) and REQ-35 (reduced motion) apply to this spec.
