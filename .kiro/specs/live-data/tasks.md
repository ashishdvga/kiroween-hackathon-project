# Implementation Plan: Live Data

## Overview

Adds three real dashboard readouts (REQ-29 to REQ-33): local clock, locations count and live users count. Pure display logic goes in `lib/liveData.ts`. Presence logic (client interface, heartbeat scheduling, Redis-backed counting and rate limiting) goes in `lib/presence.ts`, with an injectable `SortedSetClient` so it is testable without a network. `app/api/presence/route.ts` wraps the server side using `@upstash/redis`. All numbers live in `liveDataConfig` in `config/opening.config.ts`. Language: TypeScript (strict). Tests use vitest and fast-check (both already installed).

Notes on the existing workspace: `.gitignore` contains `.env*`, so a committed `.env.example` would be ignored. Env var names are documented in `README.md` instead. `ScrambleText` (atmosphere-sequence spec) and `loadPlaces()` (globe spec) are reused. If either is not yet in the repo when a task needs it, stop and ask rather than writing a duplicate.

## Tasks

- [ ] 1. Add dependency and configuration
  - [ ] 1.1 Add the `@upstash/redis` package
    - Run `npm install @upstash/redis` so it appears in `dependencies` in `package.json` and `package-lock.json`
    - Import it only from `app/api/presence/route.ts` (server side), never from client components
    - _Requirements: 31.6, 31.12_

  - [ ] 1.2 Add the `liveDataConfig` block to `config/opening.config.ts`
    - Export `liveDataConfig` and `LiveDataConfig` exactly as in the design: `clock.tickIntervalMs`, `presence.heartbeatIntervalMs` (10 s), `activityWindowMs` (30 s), `requestTimeoutMs` (5 s), `rateLimit { maxRequests, windowMs }`, `minDisplayedUsers` (1)
    - No other file may hold these numbers as literals
    - _Requirements: 29.2, 31.1, 31.2, 31.3, 31.10, 33.1_

- [ ] 2. Implement pure display logic
  - [ ] 2.1 Create `lib/liveData.ts`
    - Implement `formatClock(now, timeZone)` returning `{ time, weekday, year }` (`11:47:03 PM`, uppercase weekday, 4-digit year) via `Intl.DateTimeFormat` with the supplied zone
    - Implement `locationsCount(places)`, `nextPresenceDisplay(rawCount, config)` (floor at `minDisplayedUsers`) and `rollDisplay(previous, next, reducedMotion)` returning `{ shouldRoll, from, to }`
    - No React, no I/O
    - _Requirements: 29.1, 29.3, 30.1, 30.2, 31.2, 32.1, 32.2, 32.4_

  - [ ]* 2.2 Write property test for clock formatting
    - File: `lib/__tests__/clockFormat.property.test.ts`
    - **Property 1: Clock formatting always matches the configured pattern and the supplied time zone**
    - **Validates: Requirements 29.1, 29.3**

  - [ ]* 2.3 Write property test for locations count
    - File: `lib/__tests__/locationsCount.property.test.ts`
    - **Property 2: Locations count always equals the parsed array length**
    - **Validates: Requirements 30.1, 30.2**

  - [ ]* 2.4 Write property test for the users display floor
    - File: `lib/__tests__/usersDisplayFloor.property.test.ts`
    - **Property 3: Displayed users count is never below the configured floor**
    - **Validates: Requirements 31.2**

  - [ ]* 2.5 Write property test for the roll decision
    - File: `lib/__tests__/rollDisplay.property.test.ts`
    - **Property 8: The roll animation follows previous value, reduced motion, and Unavailable recovery exactly**
    - **Validates: Requirements 32.1, 32.2, 32.4**

- [ ] 3. Implement presence logic
  - [ ] 3.1 Create `lib/presence.ts` server-side functions
    - Export the `SortedSetClient` interface (`zadd`, `zremrangebyscore`, `zcard`)
    - Implement `recordHeartbeatAndCount(client, key, tabId, nowMs, config)`: add tabId with score `nowMs`, remove scores older than `nowMs - activityWindowMs`, return `zcard`
    - Implement `checkRateLimit(client, ip, nowMs, rateLimitConfig)` using key `rate:<ip>`; returns `"allow"` or `"limit"` and never touches the presence key
    - _Requirements: 31.1, 31.6, 31.7, 31.10_

  - [ ] 3.2 Add the client side to `lib/presence.ts`
    - Export `PresenceClient`, `createPresenceClient(config)`, `HeartbeatSchedule` and `heartbeatSchedule(visibility, previousVisibility)`
    - `heartbeat` uses `fetch` POST with `{ tabId }` only, `credentials: "omit"`, an `AbortController` timeout of `requestTimeoutMs`, and always resolves to `{ status: "ok", count }` or `{ status: "unavailable" }` (never rejects)
    - `leave` uses `navigator.sendBeacon` and swallows errors; `generateTabId` is random and in memory only
    - _Requirements: 31.3, 31.4, 31.5, 31.8, 31.9, 31.12, 33.1, 33.2, 33.4, 33.6_

  - [ ]* 3.3 Write property test for failed presence requests
    - File: `lib/__tests__/heartbeatOutcome.property.test.ts`
    - Stub `fetch` with generated outcomes (timeout, non-2xx, network error, 2xx with count)
    - **Property 4: A failed, timed-out, or non-success presence request never produces a number**
    - **Validates: Requirements 33.1, 33.2, 33.4, 33.6**

  - [ ]* 3.4 Write property test for the activity window count
    - File: `lib/__tests__/presenceWindow.property.test.ts`
    - Use an in-memory fake `SortedSetClient`
    - **Property 5: The server counts only heartbeats inside the activity window, including the sender's own**
    - **Validates: Requirements 31.1, 31.6, 31.7**

  - [ ]* 3.5 Write property test for the rate limit
    - File: `lib/__tests__/presenceRateLimit.property.test.ts`
    - Use the same fake store; assert the presence key's `zcard` is unchanged on `"limit"`
    - **Property 6: Exceeding the per-IP rate limit blocks the request and leaves the presence store unchanged**
    - **Validates: Requirements 31.10**

  - [ ]* 3.6 Write property test for heartbeat scheduling
    - File: `lib/__tests__/heartbeatSchedule.property.test.ts`
    - **Property 7: Heartbeats pause exactly while hidden and fire immediately on becoming visible**
    - **Validates: Requirements 31.3, 31.4, 31.5**

- [ ] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Implement the presence route handler
  - [ ] 5.1 Create `app/api/presence/route.ts`
    - `POST`: return 503 before constructing a Redis client if the Upstash env vars are missing; read client IP from `x-forwarded-for`; call `checkRateLimit` and return 429 with no store change on `"limit"`; otherwise call `recordHeartbeatAndCount` and return `{ count }`
    - `DELETE`: remove the tab's member (the `sendBeacon` removal path), no rate limiter, same 503 check
    - Build the `@upstash/redis` client from env vars (names in task 8.1), reading them only on the server
    - Validate that `tabId` is a bounded-length string before use
    - _Requirements: 31.6, 31.7, 31.8, 31.10, 31.12, 33.3_

  - [ ]* 5.2 Write unit tests for the route handler
    - File: `app/api/presence/__tests__/route.test.ts`
    - Missing env vars returns 503 and no Redis call is made; rate-limited request returns 429
    - _Requirements: 31.10, 33.3_

- [ ] 6. Implement readout components
  - [ ] 6.1 Create `components/dashboard/NumberRoll.tsx`
    - Call `rollDisplay(previous, value, reducedMotion)`; play a tabular-figures roll when `shouldRoll`, otherwise render the value at once
    - Use GSAP or Framer Motion per the tech steering, with the reduced-motion path rendering instantly
    - _Requirements: 32.1, 32.2, 32.3, 32.4_

  - [ ] 6.2 Create `components/dashboard/ClockReadout.tsx`
    - Tick `formatClock(new Date(), zone)` every `liveDataConfig.clock.tickIntervalMs` with the browser zone from `Intl.DateTimeFormat().resolvedOptions().timeZone`, falling back to `"UTC"` if the lookup throws
    - Wrap label and value in `ScrambleText`; use the `tabular` class and OSD type
    - _Requirements: 29.1, 29.2, 29.3, 29.4, 29.5_

  - [ ] 6.3 Create `components/dashboard/LocationsReadout.tsx`
    - Props: `places: Place[]`; render `HAUNTED LOCATIONS LIVE <locationsCount(places)>` wrapped in `ScrambleText`, tabular figures, no fetch
    - _Requirements: 30.1, 30.2, 30.3, 30.4, 30.5, 30.6_

  - [ ] 6.4 Create `components/dashboard/UsersReadout.tsx`
    - Create one `PresenceClient` and one Tab_ID per mount; drive heartbeats with `heartbeatSchedule` on `visibilitychange` and mount; start only after the preloader (mounted inside the dashboard); call `leave` on `pagehide`
    - Keep heartbeating while unavailable; display `USERS LIVE NOW —` with `aria-live="polite"` and no `role="alert"` when unavailable, never a last-known number; otherwise `nextPresenceDisplay` then `NumberRoll`
    - Wrap label and value in `ScrambleText`; tabular figures
    - _Requirements: 31.1, 31.2, 31.3, 31.4, 31.5, 31.8, 31.9, 31.11, 31.13, 31.14, 32.1, 32.4, 33.1, 33.2, 33.4, 33.5, 33.6, 33.7_

  - [ ]* 6.5 Write unit tests for the readouts
    - File: `components/dashboard/__tests__/liveReadouts.test.tsx`
    - Clock interval equals `tickIntervalMs`; each readout wraps content in `ScrambleText`; `pagehide` calls `sendBeacon` with the Tab_ID; heartbeat sends `credentials: "omit"` and no cookies; unavailable state keeps heartbeating and has `aria-live="polite"` without `role="alert"`
    - _Requirements: 29.2, 29.5, 30.6, 31.8, 31.9, 31.14, 33.5, 33.7_

- [ ] 7. Mount the readouts in the dashboard
  - [ ] 7.1 Add readout slots to `components/dashboard/DashboardShell.tsx` and wire the call site
    - Add optional `clockReadout`, `locationsReadout` and `usersReadout` props; render the clock top left next to the logo and the locations and users readouts top right, using phase CSS variables for colour
    - At the call site that supplies `globe`, load `places` once with `loadPlaces()` and pass the same array to the globe and to `<LocationsReadout places={places} />`; pass `<ClockReadout />` and `<UsersReadout />`
    - _Requirements: 29.1, 30.3, 30.4, 31.11_

- [ ] 8. Document environment variables
  - [ ] 8.1 Add an "Environment variables" section to `README.md`
    - List names only, never values: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (confirm these are the names the Vercel Marketplace integration injects, and use `KV_REST_API_URL` and `KV_REST_API_TOKEN` instead if it injects those)
    - State that missing values make `/api/presence` return 503 and the readout show `USERS LIVE NOW —`, and that real values belong in `.env.local` (already gitignored via `.env*`) and in Vercel project settings
    - _Requirements: 33.3_

- [ ] 9. Manual task for the repository owner (not for a coding agent)
  - [ ] 9.1 Create the Upstash Redis database via the Vercel Marketplace
    - In the Vercel project, open Storage, then Marketplace, add Upstash Redis, create the database and connect it to the project for Production and Preview
    - Confirm the injected env var names match the README section; run `vercel env pull .env.local` for local development
    - Open the deployed site in two tabs and confirm the users readout shows 2 (REQ-31.1)
    - _Requirements: 31.1, 31.12, 33.3_

- [ ] 10. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each property test lives in its own file under `lib/__tests__/` and runs at least 100 iterations with a tag comment `Feature: live-data, Property N: <text>`
- Task 9.1 is manual and must be done by the owner; the agent should not attempt it
- `.env.example` is not used because `.gitignore` excludes `.env*`

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["2.1", "3.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "2.4", "2.5", "3.2", "3.4", "3.5"] },
    { "id": 3, "tasks": ["3.3", "3.6"] },
    { "id": 4, "tasks": ["4"] },
    { "id": 5, "tasks": ["5.1", "6.1", "6.2", "6.3", "8.1"] },
    { "id": 6, "tasks": ["5.2", "6.4"] },
    { "id": 7, "tasks": ["6.5", "7.1"] },
    { "id": 8, "tasks": ["9.1"] },
    { "id": 9, "tasks": ["10"] }
  ]
}
```
