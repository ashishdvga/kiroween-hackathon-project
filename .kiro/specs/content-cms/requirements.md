# Requirements Document

## Introduction

This spec covers the content pipeline of the Erebos Archive: how places are authored in Decap CMS, validated, compiled into `places.json` and shown on the Globe. It covers REQ-44 to REQ-48 from `docs/dev-spec.md` ("Content and CMS"), plus the work needed to install and use the data kit (`erebos-kiro-data-kit.zip`). Requirement numbers 44 to 48 match the dev spec. Requirements 201 to 207 have no dev-spec number, come from the clarify answers, and are tagged **ASM** (assumption), following the convention of the globe spec (101 to 108).

The kit's schema (`.kiro/steering/place-data.md`, enforced by `scripts/validate-places.mjs`) is the single source of truth for place fields, fixed lists and limits. Where this document and the kit differ, the kit wins and this document is corrected.

**Guard files.** The following are human-only and no task of this spec may create, edit, move or delete them after the kit is unzipped: `content/_guard/blocklist.json`, `content/_guard/approved.json`, `scripts/validate-places.mjs`, `scripts/protect-guardrails.mjs`, `.kiro/hooks/protect-guardrails.json`, `.kiro/hooks/validate-place.json`, `.kiro/steering/place-data.md`, `.kiro/steering/research-places.md`, `.github/workflows/validate-places.yml`, `.github/CODEOWNERS`. The owner edits `research-places.md` and `CODEOWNERS` by hand (Requirement 207).

**Known conflict with the globe spec.** `.kiro/specs/globe/design.md` says the three sample places migrate with `status: "published"`. This spec sets them to `draft` instead (Requirement 202), so the Globe shows no points until a real place is published. The globe design should be updated to match.

Out of scope: the place preview pop-up, researching real places, and the Decap user interface beyond its configuration.

## Glossary

- **Build_Script**: `scripts/build-places.mjs`, which compiles place files into `public/places.json`.
- **Places_Data**: The static `public/places.json` file produced by the Build_Script.
- **Place_File**: One JSON file at `content/places/<slug>.json`, shaped as defined in `.kiro/steering/place-data.md`.
- **Published_Place**: A Place_File whose `status` is `published`.
- **Draft_Place**: A Place_File whose `status` is `draft`.
- **Sample_Place**: One of the three fictional files `harbour-lighthouse`, `night-library` and `old-assembly-hall`.
- **Place_Validator**: `scripts/validate-places.mjs`, the kit checker.
- **Decap_Config**: `public/admin/config.yml`, the Decap CMS configuration.
- **Decap_Admin**: The Decap CMS page served at `/admin`.
- **OAuth_Handler**: The server route that completes the GitHub OAuth flow for Decap_Admin on Vercel.
- **Image_Pipeline**: The build step that resizes and compresses place images with `sharp`.
- **Guard_Files**: The files listed under "Guard files" in the Introduction.
- **Data_Kit**: The contents of `erebos-kiro-data-kit.zip`.
- **Owner_Checklist**: `docs/owner-checklist.md`, the manual steps only the repository owner can do.
- **Runtime_Place**: The compiled shape written to `public/places.json`. **Revised**: this is the full `Place` record defined in `lib/places.ts` (`slug`, `name`, `country`, `region`, `city`, `lat`, `lng`, `legend`, `images`, `chips`, `type`, `era`, `phenomena`, `openToVisitors`, `visiting`, `sources`, optional `namedFigure`), not the 5-field slim shape an earlier draft of this spec and of `.kiro/specs/globe/design.md` assumed. The place-overlay feature (built after this spec's first draft) reads `legend`, `images`, `chips` and the other editorial fields straight from `places.json` at runtime, so compiling away those fields would break it.

## Requirements

### Requirement 44: Decap stores places and settings as files (REQ-44)

**User Story:** As an editor, I want to edit places and site settings in Decap, so that content changes land in the repository as reviewable files.

#### Acceptance Criteria

1. THE Decap_Config SHALL define a `places` collection that stores one JSON file per place in `content/places/` named by slug.
2. THE Decap_Config SHALL define a settings file collection for `content/settings.json`.
3. THE Decap_Config SHALL use the GitHub backend with `publish_mode: editorial_workflow`.
4. THE Decap_Config SHALL use the field names of `.kiro/steering/place-data.md` exactly: `name`, `slug`, `country`, `region`, `city`, `lat`, `lng`, `status`, `legend`, `images`, `chips`, `type`, `era`, `phenomena`, `openToVisitors`, `visiting`, `sources`, `namedFigure`, `tags`.
5. THE Decap_Config SHALL set `media_folder` to `public/uploads/places` and `public_folder` to `/uploads/places`.
6. WHEN Decap_Admin is opened at `/admin`, THE System SHALL serve an HTML page that loads Decap CMS and reads the Decap_Config.
7. THE Decap_Config SHALL offer `draft` and `published` as the only `status` values, with `draft` as the default.

### Requirement 45: Compiled places file (REQ-45)

**User Story:** As a developer, I want all published places compiled into one static file, so that the Globe and every later screen read content without calling the CMS at runtime.

#### Acceptance Criteria

1. WHEN the Build_Script runs, THE Build_Script SHALL write `public/places.json` containing a JSON array of Runtime_Place objects, one for each Published_Place.
2. THE Build_Script SHALL emit for each Runtime_Place every field of the `Place` shape in `lib/places.ts` (`slug`, `name`, `country`, `region`, `city`, `lat`, `lng`, `legend`, `images`, `chips`, `type`, `era`, `phenomena`, `openToVisitors`, `visiting`, `sources`, `namedFigure` when present), copied from the Place_File. **Revised** from an earlier 5-field-only version of this criterion (see the Runtime_Place glossary entry).
3. THE Build_Script SHALL sort the Runtime_Place objects by `slug` in ascending order.
4. WHEN `next build` runs, THE System SHALL run the Build_Script before `next build` compiles the app.
5. THE System SHALL make no request to Decap, GitHub or any CMS service when the Globe, the locations count or any later screen reads Places_Data at runtime.
6. IF a Place_File cannot be parsed as JSON, THEN THE Build_Script SHALL exit with a non-zero code and name the file in the error message.
7. IF a Published_Place lacks `slug`, `name`, `country`, `lat` or `lng`, THEN THE Build_Script SHALL exit with a non-zero code and name the file in the error message.

### Requirement 46: Save-time and pre-build validation (REQ-46)

**User Story:** As an editor, I want Decap and the build to refuse invalid places, so that a broken entry cannot be published.

#### Acceptance Criteria

1. THE Decap_Config SHALL mark every field that `.kiro/steering/place-data.md` lists as required as `required: true`, and `namedFigure` and `tags` as `required: false`.
2. THE Decap_Config SHALL define `images` as a list widget with `min: 4` and `max: 4`, each item having required `src`, `alt`, `credit`, `licence` and `sourceUrl` fields.
3. THE Decap_Config SHALL define `chips` as a multiple select with `min: 1` and `max: 3`, whose options are the ten chips of the kit.
4. THE Decap_Config SHALL define `type`, `phenomena` and `openToVisitors` as select widgets whose options equal the kit's fixed lists, with `phenomena` allowing multiple values and a minimum of 1.
5. THE Decap_Config SHALL define `lat` as a number with range -90 to 90 and `lng` as a number with range -180 to 180, each with at most 4 decimal places.
6. THE Decap_Config SHALL reject a `legend` of fewer than 60 or more than 100 words, using a pattern or a custom word-count validation.
7. THE Decap_Config SHALL reject a `visiting` value of more than 25 words, using a pattern or a custom word-count validation.
8. THE Decap_Config SHALL define `sources` as a list with at least 2 items, each with required `title` and `url`.
9. THE System SHALL define an npm script `validate:places` that runs `node scripts/validate-places.mjs`.
10. WHEN `next build` runs, THE System SHALL run `node scripts/validate-places.mjs --published-only` before the Build_Script and before `next build` compiles the app.
11. IF the Place_Validator reports an error for a Published_Place, THEN THE System SHALL exit the build with a non-zero code before `next build` compiles the app.
12. WHEN a Draft_Place fails validation, THE System SHALL complete `next build` successfully, because the pre-build check covers Published_Places only.

### Requirement 47: Published places only (REQ-47)

**User Story:** As a visitor, I want the Globe and the locations count to include only real, published places, so that the numbers are honest.

#### Acceptance Criteria

1. THE Build_Script SHALL exclude every Draft_Place from Places_Data.
2. THE Build_Script SHALL exclude every Place_File whose `status` is missing or is not `published`.
3. THE System SHALL derive the "Haunted locations live" count from the number of entries in Places_Data, so that the count equals the number of Place_Points on the Globe.
4. WHEN no Published_Place exists, THE Build_Script SHALL write an empty array to `public/places.json` and exit with code 0.
5. THE Build_Script SHALL log the number of published places compiled and the number of drafts skipped.

### Requirement 48: Image resize and compression (REQ-48)

**User Story:** As a visitor, I want place images to be small and consistent, so that pages load quickly whatever source an editor used.

#### Acceptance Criteria

1. WHEN the Image_Pipeline runs, THE Image_Pipeline SHALL read every image referenced by a Published_Place from `public/uploads/places/<slug>/`.
2. THE Image_Pipeline SHALL output each image as WebP or AVIF.
3. THE Image_Pipeline SHALL scale each image so that its long edge is at most 1600 px, without upscaling smaller images.
4. THE Image_Pipeline SHALL target an output size of 400 KB or less per image by lowering quality in steps until the target is met or a minimum quality of 50 is reached.
5. IF an image still exceeds 400 KB at the minimum quality, THEN THE Image_Pipeline SHALL log a warning that names the file and its size, and continue.
6. IF an image cannot be decoded, THEN THE Image_Pipeline SHALL exit with a non-zero code and name the file.
7. THE Image_Pipeline SHALL keep every `src` path in each Place_File resolvable after processing, without editing the Place_File.
8. THE Image_Pipeline SHALL leave the original source files in `public/uploads/places/` unchanged in the repository.
9. THE System SHALL run the Image_Pipeline during the build, after validation and before `next build` compiles the app.
10. THE Image_Pipeline SHALL apply no grain or VHS texture, because the UI applies them.

### Requirement 201: Install the data kit (ASM-1, assumption)

**User Story:** As a developer, I want the data kit installed at the repository root, so that the validator, hooks, CI and steering files are in place.

#### Acceptance Criteria

1. WHEN the kit is installed, THE System SHALL contain every file of the Data_Kit at the path it has in the zip, extracted at the repository root.
2. IF a file from the Data_Kit already exists at the target path with different content, THEN THE installer SHALL stop and report the path instead of overwriting the file.
3. THE System SHALL keep `.kiro/` tracked by git, with no `.gitignore` entry that excludes it, `content/_guard/`, `scripts/` or `.github/`.
4. THE System SHALL add `"validate:places": "node scripts/validate-places.mjs"` to `package.json`.
5. THE System SHALL leave `content/_queue/places.md` and `content/_queue/needs-attention.md` as shipped in the Data_Kit.
6. WHEN the kit is installed, THE System SHALL leave `erebos-kiro-data-kit.zip` in place and unmodified.

### Requirement 202: Migrate the sample places (ASM-2, assumption)

**User Story:** As a developer, I want the three sample places converted to the kit shape and marked as drafts, so that they pass the kit checks and never appear as real places.

#### Acceptance Criteria

1. THE System SHALL rewrite `harbour-lighthouse.json`, `night-library.json` and `old-assembly-hall.json` in the shape of `.kiro/steering/place-data.md`, with `slug` equal to the file name, `lng` in place of `lon`, and no `id`, `summary` or `placeholder` keys.
2. THE System SHALL set `status` to `draft` in each Sample_Place.
3. THE System SHALL give each Sample_Place valid fictional content for every required field, including a legend of 60 to 100 words framed as reported, 4 images, 1 to 3 chips, a type, an era, phenomena, `openToVisitors`, a `visiting` line and at least 2 sources.
4. THE System SHALL state in the legend or era of each Sample_Place that the place is fictional.
5. THE System SHALL store the 4 images of each Sample_Place as original files under `public/uploads/places/<slug>/`, each credited to "Erebos Archive" with licence "CC0".
6. WHEN the Place_Validator runs without `--published-only`, THE Place_Validator SHALL report no errors for the Sample_Places.
7. IF a Sample_Place cannot pass the Place_Validator without a fabricated source or a change to a Guard_File, THEN THE System SHALL leave it as a draft that fails the full check and report the reason to the owner, and no task SHALL edit the Place_Validator.
8. THE System SHALL exclude every Sample_Place from Places_Data and from the locations count.

### Requirement 203: Build script shape for the Globe (ASM-3, assumption)

**User Story:** As a developer, I want the Build_Script to emit exactly the shape the Globe design defines, so that the Globe loader accepts every entry.

#### Acceptance Criteria

1. THE Build_Script SHALL replace the existing unfiltered script and emit the Runtime_Place shape defined in `lib/places.ts` (see the revised Runtime_Place glossary entry above).
2. THE Build_Script SHALL emit `lat` within -90 to 90 and `lng` within -180 to 180 for every entry.
3. **Removed (reversed by the Runtime_Place revision).** The Build_Script keeps every editorial field (`legend`, `images`, `sources`, `chips`, etc.) in Places_Data, because the place-overlay feature reads them from `places.json` at runtime. This criterion originally excluded them; it is struck out rather than silently dropped so the history is visible.
4. THE System SHALL provide automated tests showing that, for any set of Place_Files, the output contains only Published_Places, has every Runtime_Place field (not just five keys), and is sorted by `slug`.
5. WHEN the Build_Script runs twice on the same input, THE Build_Script SHALL produce byte-identical output.

### Requirement 204: Decap OAuth handler on Vercel (ASM-4, assumption)

**User Story:** As an editor, I want to log in to Decap with GitHub on the Vercel deployment, so that I can save content through the editorial workflow.

#### Acceptance Criteria

1. THE System SHALL provide an OAuth_Handler under `app/api/` with a route that starts the GitHub OAuth flow and a route that receives the GitHub callback.
2. THE Decap_Config SHALL set `backend.base_url` to the deployment origin and `auth_endpoint` to the path of the OAuth_Handler start route.
3. WHEN the callback route receives a valid `code`, THE OAuth_Handler SHALL exchange the code for a GitHub access token and pass the token to the Decap_Admin window with the message format Decap expects.
4. THE OAuth_Handler SHALL read the GitHub client ID and client secret from the environment variables `GITHUB_OAUTH_CLIENT_ID` and `GITHUB_OAUTH_CLIENT_SECRET`.
5. THE System SHALL keep both secrets out of the repository, out of client bundles and out of logs.
6. WHEN the start route runs, THE OAuth_Handler SHALL send a random `state` value and store it in an HttpOnly, Secure cookie.
7. IF the `state` returned to the callback route does not match the cookie, THEN THE OAuth_Handler SHALL reject the request with HTTP 400 and send no token.
8. IF the environment variables are missing, THEN THE OAuth_Handler SHALL respond with HTTP 500 and a message that names the missing variable but not its value.
9. IF GitHub returns an error or no token, THEN THE OAuth_Handler SHALL pass the error to the Decap_Admin window in the format Decap expects and send no token.
10. THE OAuth_Handler SHALL send the token only to the deployment origin.

### Requirement 205: Admin route is excluded from the opening (ASM-5, assumption)

**User Story:** As an editor, I want `/admin` to load without the opening experience, so that I can work in a plain page.

#### Acceptance Criteria

1. WHEN a visitor opens `/admin`, THE System SHALL show Decap_Admin without the landing page, preloader, audio or screen effects.
2. THE System SHALL load Decap_Admin assets only on `/admin`, so that they do not count toward the opening asset budget of 8 MB.

### Requirement 206: Guard files stay untouched (ASM-6, assumption)

**User Story:** As the owner, I want automated work to leave the guardrails alone, so that the content rules cannot be switched off.

#### Acceptance Criteria

1. THE System SHALL list the Guard_Files in the Introduction of this document and in the header of `tasks.md`.
2. THE tasks of this spec SHALL NOT create, edit, move or delete any Guard_File after the kit is unzipped.
3. WHERE a task needs a changed Guard_File, THE task SHALL be written as an Owner_Checklist step instead.
4. THE tasks of this spec SHALL only run the Place_Validator, never alter it.
5. THE `protect-guardrails` hooks of the Data_Kit SHALL remain enabled while the tasks run.

### Requirement 207: Owner checklist (ASM-7, assumption)

**User Story:** As the owner, I want one checklist of the steps only I can do, so that setup is complete and verified.

#### Acceptance Criteria

1. THE System SHALL provide `docs/owner-checklist.md` listing each manual step with a checkbox.
2. THE Owner_Checklist SHALL include replacing `<team email>` in the User-Agent line of `.kiro/steering/research-places.md`.
3. THE Owner_Checklist SHALL include replacing `@OWNER_GITHUB_USERNAME` in `.github/CODEOWNERS` with the owner's GitHub username.
4. THE Owner_Checklist SHALL include a branch protection rule for `main` that requires a pull request, requires the "Validate places" status check, requires review from Code Owners and disallows bypassing.
5. THE Owner_Checklist SHALL include creating a GitHub OAuth app, with the callback URL of the OAuth_Handler, and setting `GITHUB_OAUTH_CLIENT_ID` and `GITHUB_OAUTH_CLIENT_SECRET` in Vercel.
6. THE Owner_Checklist SHALL include confirming that both protect hooks appear in the Agent Hooks panel.
7. THE Owner_Checklist SHALL include a test that asks the agent to add a line to `content/_guard/approved.json` and records that the hook blocked the edit and the file is unchanged.
8. THE Owner_Checklist SHALL include a test that the Decap_Admin login completes and creates a pull request that the "Validate places" check runs on.
9. THE Owner_Checklist SHALL state that the kit's file hooks fire only on agent edits, and that Decap edits are covered by Decap_Config validation and the pre-build check.
