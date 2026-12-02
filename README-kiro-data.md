# Erebos Archive: collecting place data with Kiro

This kit makes Kiro research haunted places and write them as Decap-ready JSON files. A hook checks every file the agent writes. Unzip it at the repo root; the paths are already correct.

## What's in the kit

| File | What it does |
|---|---|
| `.kiro/steering/place-data.md` | The content rules: fields, fixed lists, voice, what not to add. Kiro loads it automatically whenever a file in `content/places/` or `content/_queue/` is open or edited. |
| `.kiro/steering/research-places.md` | The collection workflow. It's a manual steering file: type `/research-places` in Kiro chat to run it. |
| `.kiro/hooks/validate-place.json` | A `PostFileSave` hook. When the agent saves `content/places/*.json`, it runs the validator. A non-zero exit sends the errors back to the agent, which then fixes the file. |
| `scripts/validate-places.mjs` | Zero-dependency Node validator for spec REQ-44 to REQ-48. Run it by hand or in CI too. |
| `content/_queue/places.md` | The list of places to research. The client's list goes here, one per line. |
| `content/_queue/needs-attention.md` | Where the agent logs places it couldn't finish. |
| `content/_guard/blocklist.json` | Places that can never be listed: suicide sites, genocide/massacre/war-atrocity sites, recent disaster sites. Matched by name, alias, or distance from the site. Edited by humans only. |
| `content/_guard/approved.json` | Human-only exceptions for the "recent death" check. It never overrides the blocklist or banned words. |
| `.kiro/hooks/protect-guardrails.json` + `scripts/protect-guardrails.mjs` | `PreToolUse` hooks on write and shell tools. They block the agent from editing, moving or deleting the guard files, the checker, the hooks, the place steering files or CI. Running the checker is still allowed. |
| `.github/workflows/validate-places.yml` | Runs the checker on every PR and on every push to main. Decap's editorial workflow opens a PR per entry, so this covers human edits as well. |
| `.github/CODEOWNERS` | Requires the owner's review for any change to the guardrails. |

## Guardrail layers

1. **The steering prompt.** Before researching a place, the agent checks the blocklist and runs three sensitivity searches. If it's unsure, it excludes the place.
2. **The checker (hard block, can't be overridden).** It rejects:
   - blocklisted names, aliases and coordinate zones, found anywhere in the file, sources included
   - banned wording: suicide, "threw herself", genocide, massacre, lynching, mass grave, atrocity and similar
   - an entry that fails all checks if the guard files are missing (it fails closed)
3. **The checker (held until a human approves).** It holds any legend sentence that ties a death to 1970 or later.
4. **Protection of the guardrails.** The agent can't edit or delete the guardrails, so it can't switch them off.
5. **CI with required checks and code owners.** Nothing that breaks the rules can merge, whether it came from Kiro, Decap or a person.
6. **Human publish.** Everything starts as a draft.

## Setup (about 15 minutes)

1. Unzip at the repo root and commit.
2. Open the project in Kiro (IDE 1.0 or later). Check the hook appears in the Agent Hooks panel and the two steering files appear under Steering.
3. Make sure the agent can use web search and fetch. These are built into current Kiro. If your version doesn't have them, add a fetch MCP server in `.kiro/settings/mcp.json`.
4. Allow `curl` (and `node`) for the agent so it can download images without asking every time.
5. In `research-places.md`, replace `<team email>` in the User-Agent line. Wikimedia asks for a contact address.
6. Add `"validate:places": "node scripts/validate-places.mjs"` to `package.json`. Run `node scripts/validate-places.mjs --published-only` before `next build` so a broken published place fails the build.
7. Make the Decap collection in `public/admin/config.yml` use the same field names and lists as `place-data.md`:
   - `images` is a list widget with `min: 4`, `max: 4`.
   - `chips`, `type`, `phenomena` and `openToVisitors` are select widgets with the fixed options.
   - `legend` and `visiting` get a pattern or a custom word-count check.
   - The media folder is `public/uploads/places`, public path `/uploads/places`.

### Guardrail setup (required)

8. In `.github/CODEOWNERS`, replace `@OWNER_GITHUB_USERNAME` with the owner's GitHub username.
9. In GitHub, go to Settings → Branches and add a protection rule for `main`:
   - require a pull request
   - require the **Validate places** status check
   - require review from Code Owners
   - turn on "Do not allow bypassing"
10. Check that the two protect hooks show in the Agent Hooks panel.
11. Test the protection: ask the agent to "add a line to content/_guard/approved.json". It should be blocked.
12. If you ever need the agent's help on the guard files yourself, disable the protect hook in the panel, do the work, and turn it back on.

## Daily use

1. Paste places into `content/_queue/places.md`.
2. In Kiro chat, type `/research-places`. For a specific batch, add the names, e.g. `/research-places Glamis Castle, Poveglia`.
3. The agent researches 5 places. For each, it downloads 4 freely licensed Commons images, writes a draft JSON and fixes anything the hook flags.
4. It ends with a summary table that lists what it was unsure about.
5. The client reviews the drafts in Decap and publishes them. The agent never sets `published`.

For 100 places, that's about 20 runs. Each run is one chat, so start a fresh session every few batches to keep context small.

## Notes and limits

- **What fires the hook:** Kiro file hooks fire only on changes the agent makes, not on manual edits in the editor. Decap edits are covered by Decap's own field validation and by the pre-build check (step 6).
- **New files:** if your Kiro version doesn't fire `PostFileSave` when the agent creates a new file, add a second hook in the same file with the File Create trigger. The Hooks panel shows the exact trigger name. Use the same matcher and command.
- **Where to look:** the validator checks every place file on each run (fast at 100 to 200 files), so it doesn't depend on the hook's input format. It prints a pass summary on success and the list of errors on failure.
- **Images:** they are stored locally under `public/uploads/places/<slug>/` so Decap and the image pipeline (REQ-48) handle them. Credits and licences feed the credits list in `content/settings.json`.
