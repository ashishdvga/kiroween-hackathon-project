# Design Document

## Overview

Live Data adds three real readouts to the Dashboard: the visitor's local clock, the count of haunted locations (read from the same parsed `places.json` instance the Globe renders), and a live users count backed by a small presence service. Nothing is faked: when presence cannot be reached, the Users_Readout shows an explicit dash rather than a guessed number.

Design goals, in priority order:

1. **Pure logic separated from components.** Clock formatting, locations counting, roll-animation decisions and the floor-of-1 display rule are plain functions in `lib/liveData.ts`, independent of React, Redis or `fetch`, so they are directly property-testable.
2. **The presence backend is swappable.** `lib/presence.ts` defines a `PresenceClient` interface; the Upstash-backed implementation is one swappable piece, matching Assumption A1 and REQ-31.12. The server-side counting logic takes an injectable Redis-shaped client so it can be tested without a network call.
3. **No literals in components.** Heartbeat interval, activity window, request timeout and the rate limit all live in `config/opening.config.ts` (`liveDataConfig`), never as bare numbers in components or `lib` code.
4. **Honest failure.** A timeout, a non-success status, a network error or missing environment variables never produce a placeholder, estimated or last-known number — they produce the explicit Unavailable_State.
5. **Reuse, don't duplicate.** `ScrambleText` (from `.kiro/specs/atmosphere-sequence/design.md`'s `components/dashboard/ScrambleText.tsx`) wraps every readout's label and value; this spec adds no second scramble implementation. `Places_Array` is read through the existing `lib/globePlaces.ts` loader (`.kiro/specs/globe/design.md`) so the Locations_Readout and the Globe always agree.

This spec covers REQ-29 to REQ-33. It reads `Phase`/`reducedMotion` only to decide whether readouts scramble (glitch phase) or roll (reduced motion); it owns no timer of its own.

## Architecture

```
components/dashboard/
 ├─ ClockReadout.tsx        (renders formatClock() output every second, wrapped in ScrambleText)
 ├─ LocationsReadout.tsx    (renders locationsCount(places), wrapped in ScrambleText)
 ├─ UsersReadout.tsx        (renders nextPresenceDisplay()/rollDisplay() output, wrapped in ScrambleText)
 └─ NumberRoll.tsx          (thin wiring: plays the roll animation described by rollDisplay(), or swaps instantly)

lib/liveData.ts             (new: formatClock, locationsCount, rollDisplay, nextPresenceDisplay - all pure)
lib/presence.ts             (new: PresenceClient interface, browser implementation, Tab_ID generation,
                              server-side presence store update/count logic with an injectable Redis client)
app/api/presence/route.ts   (new: Next.js route handler - POST heartbeat, DELETE removal, wraps lib/presence.ts)

lib/globePlaces.ts          (existing, from the globe spec: loadPlaces()/parsePlace() - reused, not duplicated)
components/dashboard/ScrambleText.tsx (existing, from the atmosphere-sequence spec - reused, not duplicated)
lib/phaseMachine.ts         (existing: usePhaseState() - read only, for the glitch-phase scramble flag)
lib/reducedMotion.ts        (existing: useReducedMotionMode() - read only, gates the roll animation)
config/opening.config.ts    (extended: liveDataConfig block)
```

**Why `lib/liveData.ts` is separate from `lib/presence.ts`.** `liveData.ts` holds functions with no I/O at all (clock formatting, counting, display/roll decisions) that are identical whether the data came from a successful heartbeat or a test fixture. `presence.ts` holds the one thing that does I/O — the Redis-backed store update and the browser heartbeat scheduler — behind an interface, so the display-logic property tests in `liveData.ts` never need a Redis client, and the store-logic property tests in `presence.ts` never need a browser.

**Why the server-side presence update takes an injectable client.** REQ-31.6's "record, prune, count" sequence is one pure-enough operation if the store is abstracted as `{ zadd, zremrangebyscore, zcard }` (the three Redis sorted-set calls Upstash's REST client exposes). A fake in-memory implementation of that same three-method shape lets the property tests in the Correctness Properties section run the exact production code path (`recordHeartbeatAndCount`) with zero network calls, with the real `@upstash/redis` client swapped in only in `app/api/presence/route.ts`.

**Why rate limiting reuses the same injectable-client pattern.** REQ-31.10 needs per-IP request counts over a short window. This is modeled as a second sorted set (`rate:<ip>`) through the same injected client, so `checkRateLimit` is testable with the same fake store used for presence counting, without a second testing strategy.

### Config: `liveDataConfig` (new block in `config/opening.config.ts`)

```typescript
/**
 * Live data configuration (REQ-29 to REQ-33).
 * Every number the clock, locations and presence readouts use at runtime is
 * read from here; none is a literal in components/dashboard/*Readout.tsx,
 * lib/liveData.ts or lib/presence.ts.
 */
export const liveDataConfig = {
  clock: {
    /** REQ-29.2: the Clock_Readout re-renders this often. */
    tickIntervalMs: 1000,
  },
  presence: {
    /** A2, REQ-31.3: Heartbeat cadence while the tab is visible. */
    heartbeatIntervalMs: 10_000,
    /** A3, REQ-31.1, REQ-31.6: a Heartbeat counts as active for this long. */
    activityWindowMs: 30_000,
    /** A4, REQ-33.1: client-side request timeout before entering Unavailable_State. */
    requestTimeoutMs: 5_000,
    /**
     * REQ-31.10: requests allowed per client IP per rolling minute before the
     * Presence_API responds 429. 30 req/min comfortably covers one tab's
     * heartbeat (6/min at the 10 s cadence) plus the occasional extra tab,
     * reload or removal-beacon burst from the same IP (shared office/NAT
     * traffic), while still bounding abuse far below a scraping rate.
     */
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
    /** REQ-31.2: the displayed count never drops below this floor. */
    minDisplayedUsers: 1,
  },
} as const;

export type LiveDataConfig = typeof liveDataConfig;
```

## Components and Interfaces

### `lib/liveData.ts` (pure, dependency-free)

```typescript
/** REQ-29.1, REQ-29.3: formats `now` in `timeZone` as "11:47:03 PM", "WEDNESDAY" and "2025",
 * joined by the caller. Always uses the supplied timeZone (the browser's, via
 * Intl.DateTimeFormat().resolvedOptions().timeZone), never a server-assumed zone. */
export interface ClockParts { time: string; weekday: string; year: string }
export function formatClock(now: Date, timeZone: string): ClockParts;

/** REQ-30.1, REQ-30.2: length of the parsed places array. Trivial, but kept as a named,
 * independently-testable function so the readout and any future caller agree on one definition
 * of "the count" (e.g. if filtering were ever added, it changes in one place). */
export function locationsCount(places: readonly unknown[]): number;

/** REQ-31.2: the floor-of-1 display rule, applied to any raw non-negative server count. */
export function nextPresenceDisplay(rawCount: number, config: LiveDataConfig["presence"]): number;

/** REQ-32.1, REQ-32.2, REQ-32.4: pure decision for how the Users_Readout should move from
 * `previous` to `next`. `previous: null` means the readout is showing Unavailable_State right
 * before this update (REQ-32.4: never roll out of Unavailable_State). Reduced motion always
 * skips the roll. The function returns the decision only; NumberRoll.tsx performs the animation. */
export interface RollDecision { shouldRoll: boolean; from: number; to: number }
export function rollDisplay(
  previous: number | null,
  next: number,
  reducedMotion: boolean,
): RollDecision;
```

`formatClock` never reads `Date.prototype.getTimezoneOffset()` or any server-side zone; the caller always passes `Intl.DateTimeFormat().resolvedOptions().timeZone` (or a test-supplied zone), which is what makes REQ-29.3 ("display the browser time zone value") a property of the function's contract rather than something the component has to get right each time.

### `lib/presence.ts`

```typescript
/** REQ-31.12: backend-independent client interface consumed by UsersReadout/useLiveUsers.
 * The Upstash-backed app/api/presence/route.ts is one implementation behind this shape; a
 * Supabase/Ably/Pusher/PartyKit backend would implement the same three methods. */
export interface PresenceClient {
  /** A2, REQ-31.3, REQ-31.5: send one heartbeat; resolves to the live count, or "unavailable"
   * on timeout/non-success/network failure (REQ-33.1, REQ-33.2). Never rejects. */
  heartbeat(tabId: string): Promise<{ status: "ok"; count: number } | { status: "unavailable" }>;
  /** REQ-31.8: best-effort removal via navigator.sendBeacon; fire-and-forget, never throws. */
  leave(tabId: string): void;
  /** REQ-31.9: generates a random per-tab id, held only in the closure/module scope that calls this. */
  generateTabId(): string;
}

/** REQ-31.9, A5: default browser implementation. Uses fetch with an AbortController timeout of
 * config.requestTimeoutMs, POSTs { tabId } with no cookies (credentials: "omit") and no body
 * fields beyond tabId, and sendBeacon for leave(). */
export function createPresenceClient(config: LiveDataConfig["presence"]): PresenceClient;

/** REQ-31.4, REQ-31.5: pure scheduling decision for one visibility-change event. Given the
 * current visibility state and whether this is the transition INTO "visible" from "hidden",
 * returns whether the interval heartbeat timer should be running and whether an immediate,
 * one-off heartbeat should fire right now. The caller (a small effect in UsersReadout.tsx)
 * owns the actual setInterval/clearInterval and calls this on each visibilitychange event and
 * once on mount. */
export interface HeartbeatSchedule { intervalRunning: boolean; fireImmediateHeartbeat: boolean }
export function heartbeatSchedule(
  visibility: "visible" | "hidden",
  previousVisibility: "visible" | "hidden" | null,
): HeartbeatSchedule;

// --- Server-side (app/api/presence/route.ts only) ---

/** Minimal shape of the three Upstash Redis sorted-set calls this module needs. The real
 * @upstash/redis client satisfies this; tests use an in-memory fake. */
export interface SortedSetClient {
  zadd(key: string, score: number, member: string): Promise<unknown>;
  zremrangebyscore(key: string, min: number | "-inf", max: number): Promise<unknown>;
  zcard(key: string): Promise<number>;
}

/** REQ-31.6, REQ-31.7: records tabId at `nowMs`, prunes members with score < nowMs -
 * activityWindowMs, and returns the resulting member count (which always includes tabId,
 * since it was just written with score === nowMs, inside the window by definition). */
export async function recordHeartbeatAndCount(
  client: SortedSetClient,
  key: string,
  tabId: string,
  nowMs: number,
  config: LiveDataConfig["presence"],
): Promise<number>;

/** REQ-31.10: per-IP sliding-window rate check using the same SortedSetClient shape against a
 * separate key (`rate:<ip>`). Returns `"allow"` and records the request, or `"limit"` and leaves
 * the store for `key` (the presence set, not the rate set) untouched. */
export async function checkRateLimit(
  client: SortedSetClient,
  ip: string,
  nowMs: number,
  config: LiveDataConfig["presence"]["rateLimit"],
): Promise<"allow" | "limit">;
```

`app/api/presence/route.ts` wires these together: `POST` reads the client IP (from `x-forwarded-for` on Vercel), calls `checkRateLimit` first and returns 429 untouched if it says `"limit"`; otherwise calls `recordHeartbeatAndCount` and returns `{ count }`. `DELETE` (used by `navigator.sendBeacon` on `pagehide`) removes the tab's member without touching the rate limiter. Both handlers return 503 immediately, before touching Redis, if the Upstash environment variables are missing (REQ-33.3).

### `components/dashboard/*Readout.tsx`

```typescript
export function ClockReadout(): JSX.Element {
  // ticks formatClock(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone)
  // every liveDataConfig.clock.tickIntervalMs via a single interval; wraps label+value in
  // <ScrambleText scrambling={phase === "glitch" && !reducedMotion} .../>.
}

export interface LocationsReadoutProps { places: Place[] } // from lib/globePlaces.ts, same array Globe renders
export function LocationsReadout(props: LocationsReadoutProps): JSX.Element;

export function UsersReadout(): JSX.Element {
  // Owns one PresenceClient (useRef, created once via createPresenceClient(liveDataConfig.presence)),
  // one Tab_ID (generated once via client.generateTabId()), and displayed-state:
  //   { status: "unavailable" } | { status: "ok"; count: number }
  // Drives heartbeats through heartbeatSchedule() reacting to document.visibilitychange,
  // calls client.leave(tabId) on `pagehide`, and renders via <NumberRoll> when status is "ok"
  // or the literal em dash when "unavailable" (aria-live="polite", not role="alert" - REQ-33.7).
}
```

### `components/dashboard/NumberRoll.tsx`

```typescript
export interface NumberRollProps {
  previous: number | null; // null means "was Unavailable_State" (REQ-32.4)
  value: number;
  reducedMotion: boolean;
}
// Calls rollDisplay(previous, value, reducedMotion) and either plays a tabular-nums roll
// animation from `from` to `to` (GSAP/Framer, per the tech steering) or renders `to` instantly
// when shouldRoll is false.
export function NumberRoll(props: NumberRollProps): JSX.Element;
```

`DashboardShell` wires the readouts into its existing corner slots:

```tsx
<DashboardShell
  clockReadout={<ClockReadout />}
  locationsReadout={<LocationsReadout places={places} />}
  usersReadout={<UsersReadout />}
  globe={<GlobeRoot />}
  meter={...}
/>
```

`places` is loaded once (via `lib/globePlaces.ts`'s existing `loadPlaces()`) at the same call site that supplies `GlobeRoot`, and passed to both, satisfying REQ-30.3's "same parsed data instance."

## Data Models

```typescript
/** lib/liveData.ts */
interface ClockParts { time: string; weekday: string; year: string }
interface RollDecision { shouldRoll: boolean; from: number; to: number }

/** lib/presence.ts (client) */
interface PresenceClient {
  heartbeat(tabId: string): Promise<{ status: "ok"; count: number } | { status: "unavailable" }>;
  leave(tabId: string): void;
  generateTabId(): string;
}
interface HeartbeatSchedule { intervalRunning: boolean; fireImmediateHeartbeat: boolean }

/** lib/presence.ts (server) */
interface SortedSetClient {
  zadd(key: string, score: number, member: string): Promise<unknown>;
  zremrangebyscore(key: string, min: number | "-inf", max: number): Promise<unknown>;
  zcard(key: string): Promise<number>;
}

/** Users_Readout component-local display state */
type UsersDisplayState = { status: "unavailable" } | { status: "ok"; count: number };
```

`Place` is the existing type from `.kiro/specs/globe/design.md`'s `lib/globePlaces.ts`; this spec adds no second definition of it.

## Error Handling

| Failure | Handling |
|---|---|
| `createPresenceClient().heartbeat()` exceeds `requestTimeoutMs` | `AbortController` fires; the promise resolves (never rejects) to `{ status: "unavailable" }` (REQ-33.1). |
| Heartbeat `fetch` resolves with a non-2xx status, or the network request rejects | Caught and normalized to `{ status: "unavailable" }` (REQ-33.2). |
| Upstash environment variables missing | `app/api/presence/route.ts` returns 503 before constructing a Redis client; the client's `{ status: "unavailable" }` path handles it the same as any other non-success status (REQ-33.3). |
| Client IP exceeds the rate limit | `checkRateLimit` returns `"limit"`; the route returns 429 without calling `recordHeartbeatAndCount`, so the Presence_Store is untouched (REQ-31.10). |
| `sendBeacon` unsupported or the removal request fails | `leave()` is fire-and-forget and swallows any thrown error; the stale member simply ages out of the Presence_Store after `activityWindowMs` on its own. |
| `navigator.sendBeacon`/heartbeat fails while already `Unavailable_State` | Heartbeats keep firing on the normal interval regardless of the last outcome (REQ-33.5); a later success calls `recordHeartbeatAndCount`'s result straight into `{ status: "ok", count }`, recovering automatically (REQ-33.6). |
| `places.json` fails to load | Handled entirely by the existing `lib/globePlaces.ts` contract (`loadPlaces` resolves to `[]`); `locationsCount([])` returns `0`, which the Locations_Readout displays as-is (REQ-30 has no floor, unlike REQ-31.2's users floor). |
| Browser `Intl` time zone lookup throws (extremely old browser) | `ClockReadout` catches the lookup and falls back to `"UTC"`, passed to `formatClock` like any other explicit zone; the function itself never throws for a well-formed IANA string. |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Clock formatting always matches the configured pattern and the supplied time zone

For any `Date` and any valid IANA time zone string, `formatClock(date, timeZone)` returns a `time` string matching `HH:MM:SS AM|PM` (12-hour, zero-padded), a `weekday` that is one of the seven day names in uppercase, and a 4-digit `year` string — all computed from `date` as rendered in `timeZone`, never in any other zone. For any two time zones that render a given `date` differently, calling `formatClock` with each zone produces the correspondingly different `time`/`weekday`/`year`.

**Validates: Requirements 29.1, 29.3**

### Property 2: Locations count always equals the parsed array length

For any array of parsed places (including the empty array and arrays with duplicate or malformed-looking entries, since `locationsCount` only measures length), `locationsCount(places)` equals `places.length`, and calling it again after the array reference changes returns the new array's length.

**Validates: Requirements 30.1, 30.2**

### Property 3: Displayed users count is never below the configured floor

For any non-negative integer raw count, `nextPresenceDisplay(rawCount, config)` returns `rawCount` when `rawCount >= config.minDisplayedUsers`, and returns exactly `config.minDisplayedUsers` when `rawCount` is below it (including `rawCount === 0`). The result is never less than `config.minDisplayedUsers`.

**Validates: Requirements 31.2**

### Property 4: A failed, timed-out, or non-success presence request never produces a number

For any simulated outcome of `PresenceClient.heartbeat` — a timeout at or after `requestTimeoutMs`, an HTTP response with any non-2xx status, or a rejected/network-failed request — the resolved value is always `{ status: "unavailable" }`, never a value containing a `count`, regardless of what count (if any) a prior successful call had returned. For any outcome that is a genuine 2xx response with a valid parsed count, the resolved value is always `{ status: "ok", count }` with that count, even immediately after a prior `"unavailable"` result.

**Validates: Requirements 33.1, 33.2, 33.4, 33.6**

### Property 5: The server counts only heartbeats inside the activity window, including the sender's own

For any set of existing `(tabId, lastSeenMs)` entries in the store, any new heartbeat's `tabId`, and any `nowMs`, after `recordHeartbeatAndCount(client, key, tabId, nowMs, config)` resolves: every entry whose `lastSeenMs` (or, for the just-recorded `tabId`, `nowMs`) is strictly less than `nowMs - config.activityWindowMs` is excluded from the returned count and from the store; every entry at or after that boundary (including the just-recorded `tabId`, whose score is exactly `nowMs`) is included; and the returned count equals the number of entries meeting that condition, with no entry double-counted regardless of how many prior heartbeats it had.

**Validates: Requirements 31.1, 31.6, 31.7**

### Property 6: Exceeding the per-IP rate limit blocks the request and leaves the presence store unchanged

For any client IP and any sequence of request timestamps from that IP within a single `rateLimit.windowMs` window, `checkRateLimit` returns `"allow"` for requests up to and including the `maxRequests`-th in that window, and `"limit"` for every subsequent request in the same window; for any request where it returns `"limit"`, the presence store's member count for `key` (as observed by `zcard`) is identical before and after the call.

**Validates: Requirements 31.10**

### Property 7: Heartbeats pause exactly while hidden and fire immediately on becoming visible

For any sequence of visibility values (`"visible"`/`"hidden"`) applied one at a time to `heartbeatSchedule`, `intervalRunning` is `true` if and only if the current value is `"visible"`, and `fireImmediateHeartbeat` is `true` only on a call whose value is `"visible"` and whose immediately preceding value was `"hidden"` (or `null`, i.e. the first call) — never on a `"visible"`-to-`"visible"` repeat and never on any call whose value is `"hidden"`.

**Validates: Requirements 31.3, 31.4, 31.5**

### Property 8: The roll animation follows previous value, reduced motion, and Unavailable recovery exactly

For any previous displayed value and any new value with `previous !== null` and `reducedMotion === false` and `previous !== next`, `rollDisplay` returns `shouldRoll: true` with `from: previous, to: next`. For `reducedMotion === true`, regardless of `previous`, it returns `shouldRoll: false` with `to: next`. For `previous === null` (the display was in `Unavailable_State` immediately before), it returns `shouldRoll: false` with `to: next` regardless of `reducedMotion` or any value an earlier, now-discarded `previous` might have held.

**Validates: Requirements 32.1, 32.2, 32.4**

## Testing Strategy

**Unit tests** (example-based, in `lib/__tests__/` and `components/dashboard/__tests__/`):
- `ClockReadout` schedules its re-render on a `setInterval` of exactly `liveDataConfig.clock.tickIntervalMs` (REQ-29.2).
- `ClockReadout` and `LocationsReadout` and `UsersReadout` each wrap their label and value in `ScrambleText` (REQ-29.5, REQ-30.6, REQ-31.14).
- `UsersReadout`'s `pagehide` handler calls `navigator.sendBeacon` (via `PresenceClient.leave`) with the current `Tab_ID` (REQ-31.8).
- `generateTabId()` never reads or writes `document.cookie` and the heartbeat `fetch` is called with `credentials: "omit"` and a body containing only `tabId` (A5, REQ-31.9).
- `app/api/presence/route.ts` returns 503 before any Redis call when the Upstash env vars are absent (REQ-33.3).
- `UsersReadout` keeps sending heartbeats on the normal interval after a heartbeat resolves `"unavailable"` (REQ-33.5).
- The Unavailable_State text node has `aria-live="polite"` and no `role="alert"` (REQ-33.7).
- `places` passed to `LocationsReadout` is literally the same array reference passed to `GlobeRoot` from the shared `loadPlaces()` call site (REQ-30.3, REQ-30.4 — no second fetch/CMS call is made).

**Property tests** (`lib/__tests__/liveData.property.test.ts` and `lib/__tests__/presence.property.test.ts`, `fast-check`, minimum 100 iterations each, tagged `Feature: live-data, Property N: <text>`):
- One test per property above (Properties 1-8), generating random dates and IANA zones, random place arrays, random raw counts, random simulated fetch outcomes (timeout/status/network-error/success), random store contents and heartbeat/rate-limit timestamp sequences against an in-memory fake `SortedSetClient`, random visibility-value sequences, and random previous/next display-value pairs crossed with `reducedMotion` and the `previous === null` case.
- Property 5 and Property 6 share the same in-memory `SortedSetClient` fake and a timestamp-sequence generator, since both are sliding-window-over-a-sorted-set operations differing only in which key and threshold they apply.
