# Requirements Document

## Introduction

The dashboard shows three live readouts: the visitor's local time, the number of haunted locations in the directory, and the number of people on the site right now. All three are real values. Nothing is faked for effect. This spec covers REQ-29 to REQ-33 from `docs/dev-spec.md` ("Live data"). Requirement numbers match the dev spec.

The readouts sit in the dashboard corners: local time, day and year at top left next to the logo, and the locations and users counters at top right. The presence backend (Requirement 31 to 33) is an ASSUMPTION, described in the Assumptions section. The dev spec leaves the provider open, so it is isolated behind a client interface and can be swapped.


Readout placement and type follow the Figma dashboard frames (file ZrjI3rmt9icDvWkBMrl7qI); see .kiro/steering/figma.md.

## Assumptions

- **A1 Presence backend:** a Next.js route handler at `app/api/presence`, backed by Upstash Redis provisioned through the Vercel Marketplace, using one sorted set where the score is the last-seen timestamp. This can be replaced by Supabase Realtime Presence, Ably, Pusher or PartyKit without changing the Presence_Client interface.
- **A2 Heartbeat:** about every 10 seconds while the tab is visible.
- **A3 Activity window:** 30 seconds, as set by REQ-31.
- **A4 Request timeout:** 5 seconds per presence request.
- **A5 Privacy:** no cookies and no personal data. The Presence_Client generates a random per-tab identifier held in memory only.
- **A6 Load timing:** presence code and requests start after the preloader, in the post-opening load. They are not part of the 8 MB opening budget.
- **A7 Glitch scramble:** the glitch-phase scramble (REQ-18) is owned by the atmosphere-sequence spec. This spec only wraps readouts in its ScrambleText component.


Readout placement and type follow the Figma dashboard frames (file ZrjI3rmt9icDvWkBMrl7qI); see .kiro/steering/figma.md.

## Glossary

- **Dashboard**: The full-screen view shown after the preloader.
- **Clock_Readout**: The top-left readout showing local time, day and year.
- **Locations_Readout**: The top-right readout `HAUNTED LOCATIONS LIVE <n>`.
- **Users_Readout**: The top-right readout `USERS LIVE NOW <n>`.
- **Readouts**: Clock_Readout, Locations_Readout and Users_Readout together.
- **Places_Array**: The parsed array of published places from the static `places.json` that the Globe renders.
- **Globe**: The 3D globe on the Dashboard, specified in the globe spec.
- **Presence_API**: The route handler at `app/api/presence`.
- **Presence_Store**: The Upstash Redis sorted set holding one member per active tab, scored by last-seen time.
- **Presence_Client**: The client module that sends heartbeats and returns the live users count through an interface that does not depend on the backend provider.
- **Tab_ID**: A random identifier generated per open tab and kept in memory only.
- **Activity_Window**: The 30 second period within which a tab counts as active.
- **Heartbeat**: A request from the Presence_Client that marks its tab as active and returns the current count.
- **Unavailable_State**: The state in which the Users_Readout displays `USERS LIVE NOW —`.
- **ScrambleText**: The component from the atmosphere-sequence spec that scrambles characters during the glitch phase (REQ-18).
- **Reduced_Motion**: The state where the system `prefers-reduced-motion` setting or Calm mode is active.
- **OSD_Type**: The monospace on-screen-display typeface used for dashboard text.

## Requirements

### Requirement 29: Local clock (REQ-29)

**User Story:** As a visitor, I want to see my own local time, so that the dashboard feels tied to my moment.

#### Acceptance Criteria

1. THE Clock_Readout SHALL display the time using the visitor's browser clock and time zone, in the format `11:47:03 PM`, followed by the day of the week in uppercase and the four-digit year, in OSD_Type.
2. WHILE the Dashboard is displayed, THE Clock_Readout SHALL update once every second.
3. WHEN the browser time zone differs from the server time zone, THE Clock_Readout SHALL display the browser time zone value.
4. THE Clock_Readout SHALL render its digits with tabular figures.
5. THE Clock_Readout SHALL wrap its label and value in ScrambleText, as defined by REQ-18 in the atmosphere-sequence spec.

### Requirement 30: Locations count (REQ-30)

**User Story:** As a visitor, I want the locations count to match the lights on the globe, so that the number can be trusted.

#### Acceptance Criteria

1. THE Locations_Readout SHALL display the length of the Places_Array.
2. WHEN the Places_Array changes, THE Locations_Readout SHALL display the new length of the Places_Array.
3. THE Locations_Readout SHALL read the Places_Array from the same parsed data instance that the Globe renders.
4. THE Locations_Readout SHALL display the count without any runtime call to a CMS or network service.
5. THE Locations_Readout SHALL render its digits with tabular figures.
6. THE Locations_Readout SHALL wrap its label and value in ScrambleText, as defined by REQ-18 in the atmosphere-sequence spec.

### Requirement 31: Live users count (REQ-31)

**User Story:** As a visitor, I want to see how many people are on the site right now, so that I know the archive is not empty.

#### Acceptance Criteria

1. THE Users_Readout SHALL display the number of open tabs that have sent a Heartbeat within the Activity_Window of 30 seconds, including the visitor's own tab.
2. THE Users_Readout SHALL display a value of at least 1 whenever it shows a number.
3. WHILE the tab is visible, THE Presence_Client SHALL send a Heartbeat about every 10 seconds.
4. WHILE the tab is hidden, THE Presence_Client SHALL stop sending Heartbeats.
5. WHEN a hidden tab becomes visible, THE Presence_Client SHALL send a Heartbeat immediately.
6. WHEN the Presence_API receives a Heartbeat, THE Presence_API SHALL record the Tab_ID in the Presence_Store with the current time as its score, remove members whose score is older than the Activity_Window, and return the count of remaining members.
7. WHEN the Presence_API returns a count, THE Presence_API SHALL include the sender's Tab_ID in that count.
8. WHEN the page fires `pagehide`, THE Presence_Client SHALL send a removal request for its Tab_ID using `navigator.sendBeacon`.
9. THE Presence_Client SHALL generate the Tab_ID randomly, hold it in memory only, and send no cookies and no personal data.
10. IF a single client IP address exceeds the configured request rate limit, THEN THE Presence_API SHALL respond with HTTP status 429 and leave the Presence_Store unchanged.
11. THE Presence_Client SHALL start after the preloader completes, as part of the post-opening load.
12. THE Presence_Client SHALL expose a backend-independent interface so that the Presence_API and Upstash Redis can be replaced by Supabase Realtime Presence, Ably, Pusher or PartyKit without changes to the Users_Readout.
13. THE Users_Readout SHALL render its digits with tabular figures.
14. THE Users_Readout SHALL wrap its label and value in ScrambleText, as defined by REQ-18 in the atmosphere-sequence spec.

### Requirement 32: Number roll (REQ-32)

**User Story:** As a visitor, I want the users number to roll to its new value, so that changes feel natural instead of jumpy.

#### Acceptance Criteria

1. WHEN the live users count changes, THE Users_Readout SHALL animate the displayed number from the previous value to the new value as a roll.
2. WHILE Reduced_Motion is active, THE Users_Readout SHALL display the new number without the roll animation.
3. WHEN the live users count changes and the displayed digits change, THE Users_Readout SHALL keep its width constant by using tabular figures.
4. WHEN the Users_Readout changes from the Unavailable_State to a number, THE Users_Readout SHALL display the number without a roll from any earlier value.

### Requirement 33: Presence unavailable (REQ-33)

**User Story:** As a visitor, I want an honest readout when presence is unavailable, so that I am never shown a made-up number.

#### Acceptance Criteria

1. IF the Presence_Client receives no response within 5 seconds, THEN THE Users_Readout SHALL enter the Unavailable_State and display `USERS LIVE NOW —`.
2. IF the Presence_API responds with a non-success HTTP status or the network request fails, THEN THE Users_Readout SHALL enter the Unavailable_State.
3. IF the Presence_API environment variables for Upstash Redis are missing, THEN THE Presence_API SHALL respond with HTTP status 503.
4. WHILE the Users_Readout is in the Unavailable_State, THE Users_Readout SHALL display `USERS LIVE NOW —` and SHALL NOT display a placeholder, estimated or last-known number as the current count.
5. WHILE the Users_Readout is in the Unavailable_State, THE Presence_Client SHALL continue to send Heartbeats at the normal interval.
6. WHEN a Heartbeat succeeds after an Unavailable_State, THE Users_Readout SHALL display the returned count.
7. WHEN the Users_Readout is in the Unavailable_State, THE Users_Readout SHALL expose the text `USERS LIVE NOW —` to assistive technology without announcing it as an alert.
