# Implementation Plan: Content CMS

## Overview

Implements the content pipeline for REQ-44 to REQ-48 and ASM requirements 201 to 207 (cite as "REQ-44" etc. in commit messages). Order: install the kit, migrate the samples, build the pure compile and image modules, then Decap config, OAuth, build wiring, owner checklist, and the globe spec follow-up. The language is TypeScript for `app/` and `lib/`, and ESM `.mjs` for `scripts/`, as in the design.

**Guard files (human-only, Requirement 206).** After the kit is unzipped in task 1.2, no task may create, edit, move or delete these. Tasks may only run the validator, never change it. Keep both `protect-guardrails` hooks enabled while tasks run.

- `content/_guard/blocklist.json`
- `content/_guard/approved.json`
- `scripts/validate-places.mjs`
- `scripts/protect-guardrails.mjs`
- `.kiro/hooks/protect-guardrails.json`
- `.kiro/hooks/validate-place.json`
- `.kiro/steering/place-data.md`
- `.kiro/steering/research-places.md`
- `.github/workflows/validate-places.yml`
- `.github/CODEOWNERS`

Tests use Vitest and `fast-check`. Files that spawn `node` or use `sharp` start with `// @vitest-environment node`. Each property test carries the tag `Feature: content-cms, Property N: <title>` and uses at least 100 runs, except Properties 9 and 10 (see design). Tasks marked **MANUAL** are owner-only. A coding agent must skip them.

## Tasks

- [x] 1. Install the data kit (REQ-44, ASM-1)
  - [x] 1.1 Write `scripts/install-kit.mjs`
    - List every entry of `erebos-kiro-data-kit.zip`; for each target path at the repo root, skip it if identical, create it if absent, and stop with a non-zero exit naming the path if it exists with different content. Never overwrite, never modify the zip.
    - Do not unzip over `.gitignore` or `package.json` (the kit does not ship them; treat any such entry as a conflict).
    - _Requirements: 201.1, 201.2, 201.6_

  - [x] 1.2 Run the installer and record guard-file hashes
    - Run `node scripts/install-kit.mjs`. Leave `content/_queue/places.md` and `content/_queue/needs-attention.md` as shipped.
    - Write SHA-256 hashes of the ten guard files to `.kiro/specs/content-cms/guard-hashes.json` (not a guard file) so later checks can show they are unchanged.
    - If the installer reports a conflict, stop and report the path to the owner.
    - _Requirements: 201.1, 201.2, 201.5, 201.6, 206.2_

  - [x] 1.3 Update `.gitignore` and add the `validate:places` script
    - Append `/public/optimised/` and `/public/places-images.json` to `.gitignore`. Do not remove or reorder existing entries. Confirm nothing ignores `.kiro/`, `content/_guard/`, `scripts/` or `.github/`. Note that `docs` is already ignored.
    - Add `"validate:places": "node scripts/validate-places.mjs"` to `package.json` scripts.
    - _Requirements: 201.3, 201.4, 46.9_

  - [ ]* 1.4 Write example test for the installer
    - File: `scripts/__tests__/installKit.test.ts`. In a temp directory, check that a conflicting file stops the install and stays unchanged, and that an identical file is skipped.
    - _Requirements: 201.2_

- [x] 2. Migrate the sample places (REQ-45, ASM-2)
  - [x] 2.1 Write `scripts/make-sample-images.mjs` and generate originals
    - Use `sharp` to create 4 original flat-colour JPEGs per sample under `public/uploads/places/<slug>/1.jpg` to `4.jpg`. No third-party material.
    - _Requirements: 202.5_

  - [x] 2.2 Rewrite the three sample place files
    - Rewrite `content/places/harbour-lighthouse.json`, `night-library.json`, `old-assembly-hall.json` in the shape of `.kiro/steering/place-data.md`: `slug` equals file name, `lng` not `lon`, no `id`, `summary` or `placeholder`, `status: "draft"`.
    - Each has a 60 to 100 word legend framed as reported and stating the place is fictional, 4 images credited "Erebos Archive" with licence "CC0", 1 to 3 chips, type, era, phenomena, `openToVisitors`, a `visiting` line of at most 25 words, and 2 honest sources on 2 hosts (neutral genre pages, not fabricated citations).
    - Avoid banned wording, death sentences with years from 1970, and coordinates near any blocklist entry. Do not edit any guard file or the validator.
    - _Requirements: 202.1, 202.2, 202.3, 202.4, 202.5_

  - [x] 2.3 Run the full validator on the samples
    - Run `node scripts/validate-places.mjs` (no `--published-only`). Expect 0 errors for the samples.
    - If a sample cannot pass without a fabricated source or a guard-file change, leave it as a draft, and report the reason in the final message and in the owner checklist. Do not edit the validator.
    - _Requirements: 202.6, 202.7, 206.4_

  - [ ]* 2.4 Write example test for the samples
    - File: `scripts/__tests__/samplePlaces.test.ts` (node environment). Assert all three are `draft`, the legend mentions fictional status, and the compiled output excludes them. Run the real validator on the repo and assert 0 errors, or only assert draft status and exclusion if 202.7 applies.
    - _Requirements: 202.2, 202.4, 202.6, 202.8_

- [x] 3. Compile places (REQ-45, REQ-47, ASM-3)
  - [x] 3.1 Implement `scripts/lib/compilePlaces.mjs`
    - Export `compilePlaces(sources)` and `CompileError(file, message)`. Parse each source, keep only `status === "published"`, project to `slug, name, country, lat, lng` in that key order, sort by slug using code-unit comparison (no `localeCompare`), serialise with `JSON.stringify` plus one trailing newline. Return `{ places, json, published, skipped }`.
    - Throw on invalid JSON (any file) and on a published place missing a required field, naming the file. Empty or no published input gives `"[]\n"`.
    - _Requirements: 45.1, 45.2, 45.3, 45.6, 45.7, 47.1, 47.2, 47.4, 203.1, 203.2, 203.3, 203.5_

  - [x] 3.2 Rewrite `scripts/build-places.mjs`
    - Replace the existing unfiltered script. Read `content/places/*.json` (skip names starting with `_` and non-`.json`), call `compilePlaces`, write `public/places.json`, log `compiled N places, skipped M drafts`. On `CompileError` print `content/places/<file>: <message>` to stderr and exit 1.
    - Make no network calls.
    - _Requirements: 45.1, 45.5, 45.6, 45.7, 47.4, 47.5, 203.1_

  - [ ]* 3.3 Write property test for published-only output
    - File: `scripts/__tests__/compilePublished.property.test.ts`
    - **Property 1: Compile output is exactly the published places**
    - **Validates: Requirements 45.1, 47.1, 47.2, 47.5, 203.4**

  - [ ]* 3.4 Write property test for drafts never appearing
    - File: `scripts/__tests__/compileDrafts.property.test.ts`
    - **Property 2: Drafts never appear**
    - **Validates: Requirements 47.1, 47.2, 202.8**

  - [ ]* 3.5 Write property test for the Globe Place shape
    - File: `scripts/__tests__/compileShape.property.test.ts`
    - Use a local copy of the `Place` predicate until `lib/globePlaces.ts` exists, then switch to its `parsePlace`.
    - **Property 3: Compiled entries match the Globe's Place type**
    - **Validates: Requirements 45.2, 203.1, 203.2, 203.3**

  - [ ]* 3.6 Write property test for sorting and determinism
    - File: `scripts/__tests__/compileSorted.property.test.ts`
    - **Property 4: Output is sorted and deterministic**
    - **Validates: Requirements 45.3, 203.4, 203.5**

  - [ ]* 3.7 Write property test for round trip and empty case
    - File: `scripts/__tests__/compileRoundTrip.property.test.ts`
    - **Property 5: Compile round trip and empty case**
    - **Validates: Requirements 45.1, 47.3, 47.4**

  - [ ]* 3.8 Write property test for bad input
    - File: `scripts/__tests__/compileErrors.property.test.ts`
    - **Property 6: Bad published input fails and names the file**
    - **Validates: Requirements 45.6, 45.7**

- [x] 4. Image pipeline (REQ-48)
  - [x] 4.1 Implement `scripts/lib/imagePlan.mjs`
    - Export `IMAGE_LIMITS` (1600 px, 400 KB, quality 82 down to 50, step 8), `planResize`, `optimisedPath` (throws outside `/uploads/places/`), `qualityLadder` (82, 74, 66, 58, 50) and `encodeWithinBudget(encode, limits)` returning `{ buffer, quality, overBudget }`.
    - _Requirements: 48.3, 48.4, 48.5, 48.7_

  - [x] 4.2 Implement `scripts/optimise-images.mjs`
    - For each Published_Place, read `images[].src` from `public/`, run `sharp(...).rotate()`, resize with `fit: "inside"` and `withoutEnlargement`, encode WebP through `encodeWithinBudget`, write to `public/optimised/places/<slug>/N.webp`, and write `public/places-images.json` keyed by slug.
    - Exit 1 naming the file on decode failure. Log `WARN <file> <kb> KB at quality 50` when over budget and continue. Skip images whose output is newer than the source and already in the manifest. Open originals read-only. Apply no grain or blur.
    - Never edit Place_Files.
    - _Requirements: 48.1, 48.2, 48.3, 48.4, 48.5, 48.6, 48.7, 48.8, 48.10_

  - [ ]* 4.3 Write property test for resize bounds
    - File: `scripts/__tests__/planResize.property.test.ts`
    - **Property 7: Resize bounds**
    - **Validates: Requirements 48.3**

  - [ ]* 4.4 Write property test for the quality ladder
    - File: `scripts/__tests__/encodeWithinBudget.property.test.ts`
    - **Property 8: Quality ladder and size budget**
    - **Validates: Requirements 48.4, 48.5**

  - [ ]* 4.5 Write property test for the real sharp pipeline
    - File: `scripts/__tests__/pipelineSharp.property.test.ts` (node environment, 25 runs)
    - **Property 9: Real pipeline output respects size and dimension bounds**
    - **Validates: Requirements 48.2, 48.3, 48.4, 48.5**

  - [ ]* 4.6 Write property test for src resolvability and untouched originals
    - File: `scripts/__tests__/pipelineSrc.property.test.ts` (node environment, temp tree, 10 to 25 runs)
    - **Property 10: Every src stays resolvable and the originals are untouched**
    - **Validates: Requirements 48.1, 48.7, 48.8**

- [x] 5. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Decap configuration (REQ-44, REQ-46, ASM-5)
  - [x] 6.1 Create `public/admin/index.html`
    - Static page that loads `decap-cms@^3` from unpkg. No import from `app/` or `components/`, so no landing page, preloader, audio or effects load.
    - _Requirements: 44.6, 205.1, 205.2_

  - [x] 6.2 Create `public/admin/config.yml` with the places collection
    - Backend `github`, `publish_mode: editorial_workflow`, `media_folder: public/uploads/places`, `public_folder: /uploads/places`, `base_url` and `repo` as clearly marked placeholders, `auth_endpoint: api/auth`.
    - `places` collection: folder `content/places`, JSON, slug `{{slug}}`, all 19 kit field names, `status` select (`draft` default), `lat`/`lng` ranges with step 0.0001, `legend` pattern 60 to 100 words, `visiting` pattern at most 25 words, `images` list min 4 max 4 with required subfields, `chips` multiple select min 1 max 3, `phenomena` multiple min 1, `sources` min 2 with `title` and `url`, `namedFigure` and `tags` `required: false`, everything else required.
    - Copy option lists (10 chips, 20 types, 12 phenomena, `openToVisitors` values) from `scripts/validate-places.mjs` and `.kiro/steering/place-data.md`, read-only.
    - _Requirements: 44.1, 44.3, 44.4, 44.5, 44.7, 46.1, 46.2, 46.3, 46.4, 46.5, 46.6, 46.7, 46.8, 204.2_

  - [x] 6.3 Add the settings file collection to `config.yml`
    - Read `content/settings.json` and mirror its keys as fields of a file collection pointing at that file, format JSON.
    - _Requirements: 44.2_

  - [ ]* 6.4 Write smoke test for the Decap config
    - File: `scripts/__tests__/decapConfig.test.ts`. Parse `config.yml` with `yaml`. Check backend, `publish_mode`, media folders, field names, required flags, `min`/`max`, and that option lists equal the constants read from `validate-places.mjs` by regex. Check the `repo` and `base_url` placeholders are flagged for replacement.
    - _Requirements: 44.1, 44.2, 44.3, 44.4, 44.5, 44.7, 46.1, 46.2, 46.3, 46.4, 46.5, 46.8, 204.2_

  - [ ]* 6.5 Write property test for word-count patterns
    - File: `scripts/__tests__/decapPatterns.property.test.ts`
    - **Property 13: Decap word-count patterns agree with the validator**
    - **Validates: Requirements 46.6, 46.7**

  - [ ]* 6.6 Write smoke test for `/admin` isolation
    - File: `scripts/__tests__/adminIsolation.test.ts`. Assert `public/admin/index.html` exists and no file under `app/` or `components/` references `/admin` or imports Decap.
    - _Requirements: 205.1, 205.2_

- [x] 7. OAuth handler (ASM-4)
  - [x] 7.1 Implement `lib/oauth.ts`
    - Export `missingEnv`, `newState` (32 random bytes, hex), `statesMatch` (constant-time, never throws), `formatDecapMessage`, `renderCallbackHtml` (message embedded via `JSON.stringify` with `<` escaped as `\u003c`; posts `authorizing:github`, then the final message only to the deployment origin).
    - _Requirements: 204.3, 204.4, 204.6, 204.7, 204.8, 204.9, 204.10_

  - [x] 7.2 Add `app/api/auth/route.ts` and `app/api/auth/callback/route.ts`
    - Start route: 500 naming the missing variable; otherwise set HttpOnly, Secure, SameSite=Lax `oauth_state` cookie (Path `/api/auth`, Max-Age 600) and redirect to GitHub authorize with `scope=repo` and the state.
    - Callback route: 400 and no token on state mismatch; error HTML on GitHub error or missing token; otherwise exchange the code at `https://github.com/login/oauth/access_token` and return the success HTML. `Cache-Control: no-store`, clear the cookie, never log code, token or secret. Read secrets only server side.
    - Make the routes dynamic by reading `request` and `cookies()`. Use `export const dynamic = "force-dynamic"` only if the build accepts it with `cacheComponents: true`.
    - _Requirements: 204.1, 204.3, 204.4, 204.5, 204.6, 204.7, 204.8, 204.9, 204.10_

  - [ ]* 7.3 Write property test for the state check
    - File: `lib/__tests__/oauthState.property.test.ts`
    - **Property 14: OAuth state check**
    - **Validates: Requirements 204.6, 204.7**

  - [ ]* 7.4 Write property test for Decap messages
    - File: `lib/__tests__/oauthMessage.property.test.ts`
    - **Property 15: Decap message round trip and no token leakage in errors**
    - **Validates: Requirements 204.3, 204.9, 204.10**

  - [ ]* 7.5 Write property test for the missing-env message
    - File: `lib/__tests__/oauthEnv.property.test.ts`
    - **Property 16: Missing-env message never contains a value**
    - **Validates: Requirements 204.4, 204.5, 204.8**

  - [ ]* 7.6 Write example tests for the OAuth routes
    - File: `lib/__tests__/oauthRoutes.test.ts`. Call the handlers with a mocked `fetch`: missing env gives 500, state mismatch gives 400, GitHub error gives the error message, success gives the token message.
    - _Requirements: 204.3, 204.7, 204.8, 204.9_

- [ ] 8. Validator batch tests (REQ-46)
  - [ ]* 8.1 Write property test for valid generated places
    - File: `scripts/__tests__/validatorAccepts.property.test.ts` (node environment). One validator process per batch, `cwd` a temp directory with fixture guard files written there only. Never read or write the real guard files.
    - **Property 11: Validator accepts a generated valid place**
    - **Validates: Requirements 202.6, 46.10, 46.11**

  - [ ]* 8.2 Write property test for single-rule mutations
    - File: `scripts/__tests__/validatorRejects.property.test.ts` (node environment). One batch process per mutation kind. In `--published-only` mode the same mutation on a draft gives exit 0.
    - **Property 12: Validator rejects each single-rule mutation**
    - **Validates: Requirements 46.2, 46.3, 46.5, 46.6, 46.11, 46.12**

  - [ ]* 8.3 Write example test for a failing draft
    - File: `scripts/__tests__/buildDraftFailure.test.ts`. Temp copy with one invalid draft and one valid published place: `--published-only` exits 0, full validation exits 1.
    - _Requirements: 46.11, 46.12_

- [x] 9. Wire the build (REQ-45, REQ-46, REQ-48)
  - [x] 9.1 Update `package.json` scripts and devDependencies
    - Set `build` to `node scripts/validate-places.mjs --published-only && node scripts/build-places.mjs && node scripts/optimise-images.mjs && next build`. Add `predev`: `node scripts/build-places.mjs`. Keep `validate:places`, `dev`, `start`, `lint`, `test`, `typecheck` and `check:assets` as they are.
    - Add devDependencies `sharp` (`^0.35.6`) and `yaml` (`^2`), then run `npm install` to update the lockfile.
    - _Requirements: 45.4, 46.9, 46.10, 46.11, 48.9_

  - [ ]* 9.2 Write smoke test for npm scripts
    - File: `scripts/__tests__/packageScripts.test.ts`. Assert the `build` step order (validate, compile, optimise, `next build`), `predev`, and `validate:places`.
    - _Requirements: 45.4, 46.9, 46.10, 48.9_

- [x] 10. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Owner checklist document (ASM-7)
  - [x] 11.1 Write `docs/owner-checklist.md`
    - Note at the top that `/docs` is gitignored, so the file stays local unless the owner removes `docs` from `.gitignore` or moves the file.
    - One checkbox per step: replace `<team email>` in the User-Agent line of `.kiro/steering/research-places.md`; replace `@OWNER_GITHUB_USERNAME` in `.github/CODEOWNERS`; branch protection for `main` (pull request, "Validate places" status check, Code Owners review, no bypass); create the GitHub OAuth app with callback `<origin>/api/auth/callback`; set `GITHUB_OAUTH_CLIENT_ID` and `GITHUB_OAUTH_CLIENT_SECRET` in Vercel (mention `public_repo` scope for public repos); fill `repo` and `base_url` in `public/admin/config.yml`; confirm both protect hooks in the Agent Hooks panel; the `approved.json` hook test; the Decap login and pull request test.
    - State that the kit's file hooks fire only on agent edits, and Decap edits are covered by Decap config validation and the pre-build check.
    - Add any sample-place validation failure reported in task 2.3.
    - _Requirements: 207.1, 207.2, 207.3, 207.4, 207.5, 207.6, 207.7, 207.8, 207.9, 202.7_

- [x] 12. Follow-up: align the globe spec with the draft decision (ASM-2)
  - [x] 12.1 Edit `.kiro/specs/globe/design.md`
    - In the Architecture block, change the sample places from `published` to `draft`. Add a line that the Globe shows zero points and uses its zero-place fallback until a real place is published.
    - _Requirements: 202.2, 202.8, 47.3_

  - [x] 12.2 Edit `.kiro/specs/globe/tasks.md` and globe tests
    - Replace any task or test that assumes three live points from the samples with fixture places. Do not change globe code, because `Place` is the same in both specs. Re-validate the edited spec files with `validate_spec_format`.
    - _Requirements: 202.8, 203.1, 47.3_

- [ ] 13. **MANUAL (owner only): do not execute with an agent**
  - [~] 13.1 **MANUAL** Edit the guard files by hand
    - Replace `<team email>` in `.kiro/steering/research-places.md` and `@OWNER_GITHUB_USERNAME` in `.github/CODEOWNERS`.
    - _Requirements: 207.2, 207.3, 206.3_

  - [~] 13.2 **MANUAL** Configure GitHub and Vercel
    - Branch protection for `main`, create the OAuth app, set both environment variables in Vercel, and fill `repo` and `base_url` in `public/admin/config.yml`.
    - _Requirements: 207.4, 207.5_

  - [~] 13.3 **MANUAL** Verify the guardrails and login
    - Confirm both protect hooks in the Agent Hooks panel, run the `approved.json` block test, and complete a Decap login that opens a pull request with the "Validate places" check running.
    - _Requirements: 207.6, 207.7, 207.8, 206.5_

- [x] 14. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, and compare guard-file hashes with `.kiro/specs/content-cms/guard-hashes.json`. Ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP.
- Task 13 is owner-only. An agent must leave it unchecked and remind the owner.
- Each task references specific requirements for traceability. Property tests validate the 16 correctness properties of the design, one file each.
- If `lib/globePlaces.ts` does not exist when task 3.5 runs, use the local `Place` predicate.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1", "3.1", "4.1"] },
    { "id": 2, "tasks": ["1.3", "1.4", "2.2", "3.2", "3.3", "3.4", "3.5", "3.6", "3.7", "3.8", "4.2", "4.3", "4.4"] },
    { "id": 3, "tasks": ["2.3", "2.4", "4.5", "4.6"] },
    { "id": 4, "tasks": ["5"] },
    { "id": 5, "tasks": ["6.1", "6.2", "7.1", "8.1", "8.2", "9.1"] },
    { "id": 6, "tasks": ["6.3", "6.5", "6.6", "7.2", "7.3", "7.4", "7.5", "8.3", "9.2"] },
    { "id": 7, "tasks": ["6.4", "7.6"] },
    { "id": 8, "tasks": ["10"] },
    { "id": 9, "tasks": ["11.1", "12.1"] },
    { "id": 10, "tasks": ["12.2", "13.1", "13.2", "13.3"] },
    { "id": 11, "tasks": ["14"] }
  ]
}
```
