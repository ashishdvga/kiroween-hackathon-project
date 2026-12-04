# Design Document

## Overview

The content pipeline turns Decap-edited place files into a small static `public/places.json` that the Globe reads, plus optimised images for later screens. Everything runs at build time. Nothing calls Decap, GitHub or a CMS at runtime (REQ-45).

Design goals:

1. **The kit is the schema.** `scripts/validate-places.mjs` and `.kiro/steering/place-data.md` define fields, fixed lists and limits. This design copies them into the Decap config and never edits the kit (Requirement 206).
2. **Pure logic in small modules, thin scripts around them.** Compile, image planning and OAuth helpers are pure functions that Vitest and `fast-check` can test. The `.mjs` scripts only read and write files.
3. **`places.json` holds the full Runtime_Place record.** It holds every field the Globe and the place-overlay parse (`lib/places.ts`'s `Place` shape) - not a 5-field slim projection, as an earlier draft of this design assumed. At 99 places this stays small (roughly 250 KB) relative to the 8 MB opening budget. Only image *bytes* (the optimised WebP files and `places-images.json`) go elsewhere, as a post-opening asset.
4. **Every `src` path stays valid.** Place files are never rewritten by the build (Requirement 48.7).
5. **Fail the build on bad published data, not on drafts** (Requirement 46.10 to 46.12).

This spec covers REQ-44 to REQ-48 and ASM requirements 201 to 207.

## Note for a follow-up edit to the globe spec

`.kiro/specs/globe/design.md` (the "Architecture" block, lines about `content/places/*.json (migrated ...)`) says the three sample places migrate as `published`. This spec sets them to `draft` (Requirement 202.2), so the Globe shows zero points and uses its zero-place fallback until a real place is published. The globe spec should be edited to say `draft`, and any globe test or task that assumes three live points from the samples should use fixture places instead. No change to the globe code is needed, because `Place` is `{ slug, name, country, lat, lng }` in both specs.

## Architecture

```
content/places/<slug>.json          Decap + agent write these (kit shape)
public/uploads/places/<slug>/N.jpg  originals, untouched, committed
public/admin/index.html             Decap loader (plain page)
public/admin/config.yml             Decap config
app/api/auth/route.ts               OAuth start
app/api/auth/callback/route.ts      OAuth callback
lib/oauth.ts                        pure OAuth helpers (state, message, origin)

scripts/validate-places.mjs         KIT, human-only, run never edited
scripts/build-places.mjs            rewritten: thin file I/O around compilePlaces
scripts/optimise-images.mjs         new: thin file I/O around sharp + imagePlan
scripts/lib/compilePlaces.mjs       pure: filter, project, sort, serialise
scripts/lib/imagePlan.mjs           pure: scale, quality ladder, output path

public/places.json                  OUTPUT: [{slug,name,country,lat,lng}]
public/optimised/places/<slug>/N.webp   OUTPUT: optimised images
public/places-images.json           OUTPUT: image manifest (see below)
docs/owner-checklist.md             manual owner steps
```

Build order (Requirement 46.10, 45.4, 48.9):

```
npm run build
  = node scripts/validate-places.mjs --published-only
 && node scripts/build-places.mjs
 && node scripts/optimise-images.mjs
 && next build
```

A non-zero exit from any step stops the chain, so `next build` never starts after a validation, compile or decode error. `predev` runs `node scripts/build-places.mjs` so `/places.json` exists in `next dev`. The validator keeps its fail-closed behaviour for missing guard files.

### Scripts in `package.json`

```json
{
  "scripts": {
    "predev": "node scripts/build-places.mjs",
    "build": "node scripts/validate-places.mjs --published-only && node scripts/build-places.mjs && node scripts/optimise-images.mjs && next build",
    "validate:places": "node scripts/validate-places.mjs"
  },
  "devDependencies": { "sharp": "^0.35.6", "yaml": "^2" }
}
```

`sharp` 0.35.6 is already installed as a Next.js dependency. It is declared as a devDependency so the pipeline does not rely on a transitive install. On Vercel, devDependencies are installed for the build, so this works. `yaml` is used only by the Decap config test.

## Components and Interfaces

### Compile: `scripts/lib/compilePlaces.mjs` (Requirements 45, 47, 203)

```js
/** @typedef {{ file: string, text: string }} PlaceSource */
/** @typedef {{ slug: string, name: string, country: string, lat: number, lng: number }} RuntimePlace */

/**
 * Pure. Parses every source, keeps only status === "published", projects to every
 * Runtime_Place field in fixed key order (matching lib/places.ts's Place interface:
 * slug, name, country, region, city, lat, lng, legend, images, chips, type, era,
 * phenomena, openToVisitors, visiting, sources, namedFigure), sorts by slug
 * (code-unit order, not locale), and serialises with JSON.stringify (no spaces,
 * trailing newline).
 * REVISED: an earlier draft of this spec projected to only 5 keys
 * (slug/name/country/lat/lng). That was wrong - the place-overlay feature (built
 * after this spec's first draft) reads legend/images/chips/sources/etc. straight
 * from places.json at runtime, so compiling them away breaks the overlay. The real
 * lib/places.ts Place type (not a 5-field slim type) is now the single source of
 * truth for this shape.
 * Throws CompileError(file, message) on bad JSON (45.6) or a published place missing
 * a required field (45.7).
 * @returns {{ places: RuntimePlace[], json: string, published: number, skipped: number }}
 */
export function compilePlaces(sources) {}
```

- A file with `status` missing or not `"published"` counts as skipped (Requirement 47.2). Only a *published* file is checked for required fields, so a half-written draft cannot break the build (46.12).
- Files starting with `_` or not ending in `.json` are not passed in, matching the validator.
- Key order is fixed (matching `lib/places.ts`'s `Place` interface) and file order is normalised by sort, so two runs on the same input are byte-identical (203.5).
- Sorting uses `a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0`. `localeCompare` is avoided because it depends on the machine locale.
- Empty input yields `"[]\n"` and exit code 0 (47.4).

`scripts/build-places.mjs` reads `content/places/*.json` (skipping `_*`), calls `compilePlaces`, writes `public/places.json`, and logs `compiled N places, skipped M drafts` (47.5). It catches `CompileError`, prints `content/places/<file>: <message>` to stderr and exits 1.

The compiled shape equals the real `Place` interface in `lib/places.ts` (the full editorial record, not a 5-field slim type). `lib/places.ts`'s `parsePlace`/`parsePlaces` are the oracle in tests - there is no separate `lib/globePlaces.ts` module; an earlier draft of this design invented one that was never built.

### Locations count (Requirement 47.3)

The count is `places.length` of the loaded `places.json`. The Globe spec already builds one `Place_Point` per entry, so the count and the points share one source. No separate counter file exists.

### Image pipeline: `scripts/lib/imagePlan.mjs` and `scripts/optimise-images.mjs` (Requirement 48)

**How `src` stays resolvable.** The Place_File keeps its original `src`, for example `/uploads/places/harbour-lighthouse/1.jpg`. The original file stays in `public/uploads/places/` and Next serves it, so that path always resolves, whether or not the pipeline has run. Optimised files are written alongside under a separate output tree:

```
public/uploads/places/<slug>/1.jpg        original (committed, unchanged)
public/optimised/places/<slug>/1.webp     output (generated, gitignored)
```

The mapping from `src` to the optimised URL is a pure function, `optimisedPath(src)`: strip the `/uploads/` prefix, prepend `/optimised/`, and replace the extension with `.webp`. Because the mapping is deterministic, no per-image lookup is needed. A later screen calls `optimisedPath(image.src)` and falls back to `image.src` if the file is missing.

The pipeline also writes `public/places-images.json`, keyed by slug, so later screens can read dimensions and sizes without probing files:

```json
{ "harbour-lighthouse": [
  { "src": "/uploads/places/harbour-lighthouse/1.jpg",
    "optimised": "/optimised/places/harbour-lighthouse/1.webp",
    "width": 1600, "height": 1067, "bytes": 212345, "quality": 78 } ] }
```

This is a separate file on purpose. `places.json` must keep exactly five keys (Requirement 203.3) and is in the opening asset manifest (`config/opening.config.ts`, `data: ["/places.json"]`), so image data there would count toward the 8 MB opening budget. `places-images.json` is a post-opening asset.

The alternative of rewriting `src` in the Place_File to point at the WebP was rejected: it edits human-owned content, breaks the validator's "file exists" check against the original, and makes Decap show a path that differs from the upload.

```js
export const IMAGE_LIMITS = Object.freeze({
  maxLongEdge: 1600,
  maxBytes: 400 * 1024,
  startQuality: 82,
  minQuality: 50,
  qualityStep: 8,
});

/** Pure. Long edge <= maxLongEdge, aspect kept (rounded to whole px, each side >= 1), never upscales. */
export function planResize(width, height, maxLongEdge = IMAGE_LIMITS.maxLongEdge) {}
// -> { width, height }

/** Pure. "/uploads/places/a/1.jpg" -> "/optimised/places/a/1.webp". Other prefixes throw. */
export function optimisedPath(src) {}

/** Pure ladder: 82, 74, 66, 58, 50 (last step clamps to minQuality). */
export function qualityLadder(limits = IMAGE_LIMITS) {}

/**
 * Walks the ladder with an injected encoder `(quality) => Promise<Buffer>`.
 * Stops at the first result <= maxBytes, or returns the minQuality result with
 * `overBudget: true`.
 * @returns {Promise<{ buffer: Buffer, quality: number, overBudget: boolean }>}
 */
export async function encodeWithinBudget(encode, limits = IMAGE_LIMITS) {}
```

`optimise-images.mjs` flow, per Published_Place from `content/places/*.json` (Requirement 48.1):

1. For each `images[].src`, open `public<src>` with `sharp(...).rotate()` (applies EXIF orientation, then drops metadata). A decode failure prints the file name and exits 1 (48.6).
2. Read metadata, call `planResize`, then `resize(width, height, { fit: "inside", withoutEnlargement: true })`.
3. Call `encodeWithinBudget((q) => pipeline.clone().webp({ quality: q }).toBuffer())`.
4. If `overBudget`, log `WARN <file> <kb> KB at quality 50` and continue (48.5).
5. Write the WebP under `public/optimised/`, and add the entry to the manifest.
6. Skip an image whose output is newer than its source and whose manifest entry exists, so repeat builds are fast.

Format is WebP only. It is supported by all current browsers and `sharp` has it built in, so no AVIF fallback logic is needed (48.2). No grain, blur or colour change is applied (48.10). Originals are opened read-only and never written (48.8). `public/optimised/` and `public/places-images.json` are added to `.gitignore`; they are build outputs.

### Decap: `public/admin/index.html` and `public/admin/config.yml` (Requirements 44, 46, 205)

`public/admin/index.html` is a static file with a `<script src="https://unpkg.com/decap-cms@^3/dist/decap-cms.js">` tag. Because it is a static file under `public/`, it bypasses `app/layout.tsx`, so none of the landing page, preloader, audio or screen effects load (205.1). The Decap script loads only on `/admin`, so it adds nothing to the opening budget (205.2). A smoke test checks that no file under `app/` or `components/` references `/admin`.

`config.yml` outline:

```yaml
backend:
  name: github
  repo: <owner>/<repo>          # owner fills in; listed in the checklist
  branch: main
  base_url: https://<deployment-origin>
  auth_endpoint: api/auth
publish_mode: editorial_workflow
media_folder: public/uploads/places
public_folder: /uploads/places

collections:
  - name: places
    label: Places
    folder: content/places
    extension: json
    format: json
    create: true
    slug: "{{slug}}"
    identifier_field: slug
    fields:
      - { name: name,    label: Name,    widget: string }
      - { name: slug,    label: Slug,    widget: string, pattern: ["^[a-z0-9]+(-[a-z0-9]+)*$", "kebab-case"] }
      - { name: country, widget: string }
      - { name: region,  widget: string }
      - { name: city,    widget: string }
      - { name: lat, widget: number, value_type: float, min: -90,  max: 90,  step: 0.0001 }
      - { name: lng, widget: number, value_type: float, min: -180, max: 180, step: 0.0001 }
      - { name: status, widget: select, options: [draft, published], default: draft }
      - { name: legend, widget: text,
          pattern: ["^\\s*(?:\\S+\\s+){59,99}\\S+\\s*$", "60 to 100 words"] }
      - name: images
        widget: list
        min: 4
        max: 4
        fields:
          - { name: src,       widget: image }
          - { name: alt,       widget: string }
          - { name: credit,    widget: string }
          - { name: licence,   widget: select, options: [CC0, Public domain, CC BY, CC BY-SA] }
          - { name: sourceUrl, widget: string }
      - { name: chips, widget: select, multiple: true, min: 1, max: 3, options: [<ten kit chips>] }
      - { name: type,  widget: select, options: [<twenty kit types>] }
      - { name: era,   widget: string }
      - { name: phenomena, widget: select, multiple: true, min: 1, options: [<twelve kit phenomena>] }
      - { name: openToVisitors, widget: select, options: [yes, limited, exterior-only, no] }
      - { name: visiting, widget: string,
          pattern: ["^\\s*(?:\\S+\\s+){0,24}\\S+\\s*$", "1 to 25 words"] }
      - name: sources
        widget: list
        min: 2
        fields:
          - { name: title, widget: string }
          - { name: url,   widget: string }
      - { name: namedFigure, widget: string, required: false }
      - { name: tags, widget: list, required: false, field: { name: tag, widget: string } }

  - name: settings
    label: Settings
    files:
      - { name: settings, label: Settings, file: content/settings.json, format: json, fields: [...] }
```

Design decisions and caveats:

- Field names, option lists and limits are copied from the kit. A test (below) reads the constants out of `scripts/validate-places.mjs` and compares them, so drift is caught.
- `licence` is a select limited to the four allowed families. The validator also accepts versioned forms such as "CC BY-SA 4.0", so the Decap select is stricter than the validator. Editors who need a version number use the validator-accepted text through the agent flow. This is a known, harmless narrowing. If the owner wants versions in Decap, the options list gets "CC BY 4.0" and "CC BY-SA 4.0" added.
- Decap `pattern` is a JavaScript regex over the whole value. The word-count patterns above count whitespace-separated tokens, which is the same definition as the validator's `s.trim().split(/\s+/)`. A test confirms that the patterns and the validator agree on generated strings.
- Decap's `lat`/`lng` step of `0.0001` and the `min`/`max` bounds cover the range and the 4-decimal rule in the editor. The validator and pre-build check remain the hard gate for the 4-decimal rule.
- Decap's widgets cannot enforce "unique slug equals file name" or the guardrails. The CI check "Validate places" runs on the pull request that the editorial workflow opens, and the pre-build check covers anything that reaches `main`.
- Decap's `image` widget uploads into `media_folder` (`public/uploads/places`), not into `public/uploads/places/<slug>/`. A per-slug folder is possible with `media_folder: ""` set per collection (relative to the entry), but JSON entries have no folder of their own. The design keeps the global media folder, and the Image_Pipeline reads whatever `src` the place file names, so both layouts work. The agent flow keeps the per-slug layout from the kit. If editors upload through Decap, the `src` is `/uploads/places/<file>`, and `optimisedPath` maps it the same way.
- The `settings` collection mirrors the keys of `content/settings.json`. The exact field list is read from the file when the task is done, and extended when other specs add keys (for example `globe.prompts`).

### OAuth handler: `app/api/auth/route.ts`, `app/api/auth/callback/route.ts`, `lib/oauth.ts` (Requirement 204)

Decap's GitHub backend with a custom `auth_endpoint` opens a popup at `<base_url>/<auth_endpoint>`. The popup must end by posting a string message to `window.opener`.

Pure helpers in `lib/oauth.ts`:

```typescript
export type OAuthEnv = { clientId: string; clientSecret: string };

/** Returns the missing variable NAME, never a value. */
export function missingEnv(env: Record<string, string | undefined>): string | null;

/** 32 random bytes from crypto.getRandomValues, hex. */
export function newState(): string;

/** Constant-time equality; false for different length or missing values. */
export function statesMatch(cookieState: string | undefined, queryState: string | null): boolean;

/** "authorization:github:success:{...}" or "authorization:github:error:{...}" (Decap format). */
export function formatDecapMessage(
  result: { token: string } | { error: string },
): string;

/** The HTML body of the callback response: a script that posts to the opener. */
export function renderCallbackHtml(message: string, origin: string): string;
```

Start route (`GET /api/auth`):

1. If `missingEnv(process.env)` returns a name, respond 500 with `Missing environment variable: <NAME>` (204.8).
2. Create `state = newState()`. Set cookie `oauth_state` with `HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=600`.
3. Redirect to `https://github.com/login/oauth/authorize?client_id=...&scope=repo&state=...`. `repo` scope is required by Decap to commit; if the repository is public and the owner wants least privilege, `public_repo` is enough and is a one-word change (the checklist notes this).

Callback route (`GET /api/auth/callback`):

1. Read env, cookie and query. Env missing returns 500 as above.
2. If `statesMatch` is false, respond 400 with no token and no script (204.7). Clear the cookie in every response.
3. If GitHub's `error` parameter is present or `code` is missing, respond with the callback HTML carrying `formatDecapMessage({ error })` (204.9).
4. POST to `https://github.com/login/oauth/access_token` with `Accept: application/json`, the code, and the id and secret. If the response has no `access_token`, respond with the error message form. Otherwise respond with the success form (204.3).
5. The HTML script follows the handshake Decap expects: on load it posts `"authorizing:github"` to `"*"`, listens once for a `message` from the opener, and then posts the final message with `targetOrigin` set to the event's origin, but only if that origin equals the deployment origin (204.10). The deployment origin comes from `new URL(request.url).origin`, and the message string is embedded with `JSON.stringify` and `<` escaped as `\u003c`, so a token or error text cannot break out of the script.
6. Responses carry `Cache-Control: no-store`. Neither route logs the code, token or secret (204.5). Secrets are read only inside the route handlers, in server code, so they never enter client bundles.

Both routes use `export const dynamic = "force-dynamic"`. This project sets `cacheComponents: true`, which may reject some route segment config; the task checks the build and uses reading `cookies()`/`request` (already dynamic) instead if the flag is refused.

### Install and migration (Requirements 201, 202, 206, 207)

These are one-off tasks, not runtime code:

- **Kit install.** Extract `erebos-kiro-data-kit.zip` at the repo root with a script that first lists every zip entry and compares it with the existing file. If a file exists with different content, stop and print the path (201.2). The zip is left in place (201.6). The kit has these entries: `README-kiro-data.md`, `.github/CODEOWNERS`, `.github/workflows/validate-places.yml`, `.kiro/hooks/protect-guardrails.json`, `.kiro/hooks/validate-place.json`, `.kiro/steering/place-data.md`, `.kiro/steering/research-places.md`, `content/_guard/approved.json`, `content/_guard/blocklist.json`, `content/_queue/*.md`, `public/uploads/places/.gitkeep`, `scripts/protect-guardrails.mjs`, `scripts/validate-places.mjs`.
- **`.gitignore`.** The current file ignores `/docs`, `/font-files`, `/sound`. None of those hide `.kiro/`, `content/_guard/`, `scripts/` or `.github/`, so no removal is needed (201.3). Add `/public/optimised/` and `/public/places-images.json`. The compiled `public/places.json` stays tracked so the repo works before the first build.
- **Sample migration.** Each sample gets the kit shape, `status: "draft"`, a fictional-marked legend of 60 to 100 words framed as reported, 4 original images, 1 to 3 chips and two sources. Section "Sample images and sources" below covers the two practical limits.
- **Owner checklist.** `docs/owner-checklist.md` lists the steps of Requirement 207 with checkboxes. Note that `/docs` is in `.gitignore`. The checklist is for the owner, so the task asks the owner whether it should be tracked, and by default writes it where Requirement 207 says. If the owner wants it in git, they remove `/docs` from `.gitignore` or move the file.

### Sample images and sources

- **Images.** The kit's validator requires a file that exists, a credit, a licence in the allowed family and a `sourceUrl` that parses as a URL. Samples use four original generated images per place (flat colour plates made with `sharp`, no third-party material), credited to "Erebos Archive", licence "CC0", with a `sourceUrl` on the project's own repository (for example the GitHub repo URL).
- **Sources.** The validator needs two sources from two different hosts. A fictional place has no real source. Fabricating one would be false citation. The design uses two real, neutral reference pages about the *genre* (for example a Wikipedia page on lighthouses and a heritage-body page), titled honestly ("Background: lighthouses"), and the legend states that the place is fictional. If no honest pair passes, Requirement 202.7 applies: leave the sample as a draft that fails the full check and report why. The validator is never edited.
- **Guardrails.** Sample text avoids banned wording, death sentences with years of 1970 or later, and coordinates near any blocklist entry, because the validator checks all of these on drafts too.

## Data Models

### Place_File (kit shape, unchanged)

```typescript
type Chip = "Curse" | "Apparition" | "Possession" | "Ritual" | "Black Magic"
  | "Unknown Entity" | "Vanishing" | "Abandoned" | "Religion" | "On Screen";

interface PlaceImage { src: string; alt: string; credit: string; licence: string; sourceUrl: string }
interface PlaceSource { title: string; url: string }

interface PlaceFile {
  name: string; slug: string; country: string; region: string; city: string;
  lat: number; lng: number;
  status: "draft" | "published";
  legend: string;                 // 60..100 words
  images: PlaceImage[];           // exactly 4
  chips: Chip[];                  // 1..3
  type: string;                   // one of 20
  era: string;
  phenomena: string[];            // >= 1, from 12
  openToVisitors: "yes" | "limited" | "exterior-only" | "no";
  visiting: string;               // 1..25 words
  sources: PlaceSource[];         // >= 2, >= 2 hosts
  namedFigure?: string;
  tags?: string[];
}
```

### Runtime_Place (compiled)

```typescript
// Matches lib/places.ts's Place interface exactly (REVISED: not a 5-field slim type).
interface RuntimePlace {
  slug: string;
  name: string;
  country: string;
  region: string;
  city: string;
  lat: number;
  lng: number;
  legend: string;
  images: { src: string; alt: string; credit: string; licence: string; sourceUrl: string }[];
  chips: string[];
  type: string;
  era: string;
  phenomena: string[];
  openToVisitors: string;
  visiting: string;
  sources: { title: string; url: string }[];
  namedFigure?: string;
}
```

`public/places.json` is `RuntimePlace[]`, sorted by `slug`, minified, one trailing newline. At 99 published places this is roughly 250 KB, which stays well inside the 8 MB opening asset budget (`config/opening.config.ts`'s `assetBudget.totalBytes`) even though `places.json` is in the opening preload manifest (`openingAssets.data`) - confirmed by running `npm run check:assets` after this revision.

### Image manifest

```typescript
interface ImageManifestEntry {
  src: string; optimised: string; width: number; height: number; bytes: number; quality: number;
}
type ImageManifest = Record<string /* slug */, ImageManifestEntry[]>;
```

## Error Handling

| Condition | Behaviour |
|---|---|
| Place file is not valid JSON | Validator reports it (published-only mode skips only files it can parse). `build-places` exits 1 naming the file (45.6). |
| Published place lacks a required Runtime_Place field | `compilePlaces` throws `CompileError`; exit 1 naming the file (45.7). |
| Published place fails any kit rule or guardrail | Validator exits 1; `&&` chain stops; `next build` does not run (46.11). |
| Draft place fails validation | `--published-only` skips it; build passes (46.12). Full `validate:places` and CI still report it. |
| Guard files missing or broken | Validator fails closed. Build stops. |
| Zero published places | `places.json` is `[]`, exit 0 (47.4). The Globe uses its zero-place fallback. |
| Image cannot be decoded | Exit 1 naming the file (48.6). |
| Image over 400 KB at quality 50 | Warn with file and size; continue (48.5). |
| Image `src` outside `/uploads/places/` | `optimisedPath` throws; exit 1 naming the file. The validator already rejects URLs and missing files. |
| Optimised file missing at runtime | Callers fall back to `image.src`, which always resolves. |
| OAuth env var missing | 500 naming the variable only (204.8). |
| OAuth state mismatch or missing cookie | 400, no token, cookie cleared (204.7). |
| GitHub error or no token | Callback page posts the Decap error message; no token (204.9). |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Acceptance criteria that are file contents, configuration, owner steps or UI loading (for example 44.1 to 44.7, 46.1 to 46.9, 201, 205, 206, 207) are checked with smoke or example tests, not properties. Property tests use `fast-check` with at least 100 runs, except where noted.

### Property 1: Compile output is exactly the published places

*For any* set of Place_Files with arbitrary mixes of `published`, `draft`, missing and unexpected `status` values, the slugs in the compiled output equal the set of slugs of files whose `status` is `"published"`, with no duplicates and none missing. The reported `published` and `skipped` counts equal the number of published files and the number of other files.

**Validates: Requirements 45.1, 47.1, 47.2, 47.5, 203.4**

### Property 2: Drafts never appear

*For any* set of Place_Files that contains at least one non-published file, no slug, name or coordinate pair that belongs only to non-published files appears in the compiled output text.

**Validates: Requirements 47.1, 47.2, 202.8**

### Property 3: Compiled entries match the Globe's Place type

*For any* published place file, the compiled entry has every field of `lib/places.ts`'s `Place` interface (REVISED: not just `slug`/`name`/`country`/`lat`/`lng`), with values equal to the source values, `lat` within -90 to 90 and `lng` within -180 to 180, and `lib/places.ts`'s `parsePlace` accepts it and returns an equal object. Editorial fields (`legend`, `images`, `sources` and the rest) are present and unchanged from the source, since the place-overlay reads them at runtime.

**Validates: Requirements 45.2, 203.1, 203.2, 203.3**

### Property 4: Output is sorted and deterministic

*For any* set of Place_Files, the output slugs are in ascending code-unit order, and compiling any permutation of the same files yields byte-identical output, as does compiling the same input twice.

**Validates: Requirements 45.3, 203.4, 203.5**

### Property 5: Compile round trip and empty case

*For any* set of published places, `JSON.parse(output)` yields an array whose length equals the number of published files (and the Globe's point count). *For any* set containing no published place, the output is `[]`.

**Validates: Requirements 45.1, 47.3, 47.4**

### Property 6: Bad published input fails and names the file

*For any* published place file with one of `slug`, `name`, `country`, `lat` or `lng` removed, or any file with text that is not valid JSON, `compilePlaces` throws an error whose message contains that file's name.

**Validates: Requirements 45.6, 45.7**

### Property 7: Resize bounds

*For any* positive integer width and height up to 20000, `planResize` returns integers with `1 <= w <= width`, `1 <= h <= height`, `max(w, h) <= 1600`, and when `max(width, height) <= 1600` the result equals the input (no upscaling). The aspect ratio `w/h` differs from `width/height` by no more than one pixel of rounding on the shorter side.

**Validates: Requirements 48.3**

### Property 8: Quality ladder and size budget

*For any* encoder whose output size is non-increasing as quality drops, `encodeWithinBudget` returns a result with `50 <= quality <= 82`. If `overBudget` is false then `buffer.length <= 409600`, and the quality used is the highest ladder step that meets the budget. If `overBudget` is true then the quality is 50 and the buffer is still above the budget. The encoder is never called with a quality outside the ladder, or more than once per step.

**Validates: Requirements 48.4, 48.5**

### Property 9: Real pipeline output respects size and dimension bounds

*For any* generated image with width and height from 1 to 4000 pixels and random pixel content (noise, gradients, flat), running the real `sharp` pipeline yields a WebP whose decoded long edge is at most 1600, whose dimensions equal `planResize` of the input, whose format is `webp`, and whose size is at most 400 KB unless the logged `overBudget` flag is set. This property uses 25 runs because each run encodes a real image.

**Validates: Requirements 48.2, 48.3, 48.4, 48.5**

### Property 10: Every src stays resolvable and the originals are untouched

*For any* published place with 4 images under `/uploads/places/`, after the pipeline runs on a temporary copy of the tree: the Place_File bytes are unchanged, every original file exists with identical bytes, `optimisedPath(src)` exists on disk for each image, and `optimisedPath` is deterministic and injective over distinct `src` values. `optimisedPath` of any `src` outside `/uploads/places/` throws.

**Validates: Requirements 48.1, 48.7, 48.8**

### Property 11: Validator accepts a generated valid place

*For any* generated place that follows every kit rule (slug equals file name, 60 to 100 safe words, 4 distinct existing images with allowed licences, 1 to 3 distinct chips, fixed-list values, coordinates in range with at most 4 decimals and not 0,0, a visiting line of 1 to 25 words, at least 2 sources on 2 hosts), the validator run in a temporary directory with fixture guard files reports no error for that file. The generator avoids banned wording, exclamation marks and years from 1970. The generated places are written into one directory and checked in one validator run, so 100 cases cost one process.

**Validates: Requirements 202.6, 46.10, 46.11**

### Property 12: Validator rejects each single-rule mutation

*For any* valid generated place and each one of four mutations, the validator reports an error for that file that names the broken rule, and no other error for that file:

- legend word count made fewer than 60 or more than 100 (`legend is N words`)
- image count changed to any number other than 4 (`images (must be exactly 4)`)
- chip count changed to 0 or 4 or more (`chips (must be 1 to 3)`)
- `lat` outside -90 to 90 or `lng` outside -180 to 180 (`is out of range`)

The valid place from Property 11 is used as the base, so a rejection is caused by the mutation alone. Each mutation kind is a separate batch run of one validator process. In published-only mode, the same mutation on a `draft` file produces no error, and the process exits 0.

**Validates: Requirements 46.2, 46.3, 46.5, 46.6, 46.11, 46.12**

### Property 13: Decap word-count patterns agree with the validator

*For any* string of tokens separated by arbitrary whitespace, the Decap `legend` pattern matches exactly when the validator's word count is 60 to 100, and the `visiting` pattern matches exactly when the count is 1 to 25.

**Validates: Requirements 46.6, 46.7**

### Property 14: OAuth state check

*For any* pair of strings (cookie value, query value), `statesMatch` returns true only when both are present and equal, and never throws. *For any* generated state from `newState`, it is 64 hex characters and two calls differ.

**Validates: Requirements 204.6, 204.7**

### Property 15: Decap message round trip and no token leakage in errors

*For any* token string, `formatDecapMessage({ token })` starts with `authorization:github:success:`, and the JSON after the prefix parses to `{ token, provider: "github" }`. *For any* error text, the message starts with `authorization:github:error:` and its JSON does not contain any token. *For any* message string, `renderCallbackHtml` contains no unescaped `</script>`, and the embedded message parses back to the original.

**Validates: Requirements 204.3, 204.9, 204.10**

### Property 16: Missing-env message never contains a value

*For any* environment where one or both of the two variables is missing or empty, `missingEnv` returns the name of the first missing variable, and the 500 response body contains that name and none of the values present in the environment.

**Validates: Requirements 204.4, 204.5, 204.8**

## Testing Strategy

**Dual approach.** Property tests cover the pure modules and the validator batches above. Example and smoke tests cover everything else.

Tests live in `scripts/__tests__/` and `lib/__tests__/`, use Vitest and `fast-check` (both already installed), and follow the existing naming (`*.property.test.ts`). `vitest.config.ts` includes `**/*.{test,spec}.{ts,tsx}` and uses `jsdom`; tests that spawn `node` or use `sharp` start with `// @vitest-environment node`. Each property test carries the tag `Feature: content-cms, Property N: <title>`.

| Area | Test type | Notes |
|---|---|---|
| Properties 1 to 6 | Property, `numRuns >= 100` | Pure `compilePlaces`; in-memory sources. |
| Property 3 oracle | Property | Imports `parsePlace` from `lib/globePlaces.ts` once it exists. |
| Properties 7, 8, 14 to 16 | Property, `numRuns >= 100` | Pure functions, injected encoder. |
| Property 9 | Property, 25 runs | Real `sharp`; documented deviation from 100 because each run encodes an image. |
| Property 10 | Property, 10 to 25 runs on a temp tree | Run `optimise-images` against a temp working directory. |
| Properties 11, 12 | Property, 100 cases per batch | One `node scripts/validate-places.mjs` process per batch, `cwd` set to a temp directory. Fixture `content/_guard/*.json` are written inside the temp directory only. The real guard files are never read or written by the test. |
| Property 13 | Property | The patterns are read from `config.yml` with `yaml`. |
| Decap config | Smoke | Parse `config.yml`. Check backend, `publish_mode`, media folders, field names, option lists equal to the constants in `validate-places.mjs` (read with a regex over the source), `min`/`max`, `required`. |
| `package.json` scripts | Smoke | `build` order is validate, compile, optimise, `next build`; `validate:places` exists. |
| Sample places | Example | Run the real validator (no `--published-only`) on the repository: 0 errors for the three samples, all `draft`, `places.json` is `[]`. If 202.7 applies, assert only the draft status and the exclusion. |
| Build with failing draft | Example | Temp copy with one invalid draft and one valid published place: published-only validation exits 0; full validation exits 1. |
| OAuth routes | Example | Call the route handlers with a mocked `fetch`: missing env gives 500; state mismatch gives 400; GitHub error gives the error message; success gives the token message. |
| Kit install | Example | Installer stops on a conflicting file and leaves the file unchanged. |
| Guard files | Smoke | After install, `git status` for the ten guard paths shows no change from the tasks (compare hashes recorded at install). |
| `/admin` isolation | Smoke | `public/admin/index.html` exists; no `app/` or `components/` file imports Decap. |

Notes on validator tests:

- The generator builds legends from a fixed vocabulary of neutral words that contains no banned term, no exclamation mark and no digits, so the guardrail checks cannot cause false failures.
- The mutations produce exactly one broken rule. The legend mutation keeps the text otherwise valid; the image mutation adds or removes entries and keeps files existing and distinct; the chip mutation adds valid chips only; the coordinate mutation uses a value beyond the range with at most 4 decimals.
- Error text is matched by substring because the kit prints human messages. If the kit's wording changes, these tests fail and show which message moved. Since the kit wins, the test strings follow the kit.

## Open Points

- `repo` and `base_url` in `config.yml` need the owner's repository and Vercel origin. They go in the owner checklist and in `config.yml` placeholders that the config smoke test treats as required to be replaced before deploy.
- `globePlaces.ts` does not exist yet. Property 3 uses a local copy of the `Place` predicate until the globe spec lands.
- `docs/` is gitignored, so `docs/owner-checklist.md` is local unless the owner changes that.
