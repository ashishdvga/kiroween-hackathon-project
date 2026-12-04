---
inclusion: always
---
# Product: Oma Gate Archive

A browser app where visitors explore a globe of haunted locations. Hackathon category: Kiroween Costume Contest, so the haunting UI must be polished and must serve the app's function.

## The opening experience
Calm beige space that slowly goes wrong, then "fixes" itself.
Preloader (CRT TV turn-on, red 0-100% screen, CTA) then a 105 s timer on the dashboard:
Warm 0-30 s, Dark 30-60 s, Glitch 60-75 s, Recovery 75-85 s, then beige. After recovery the dashboard stays beige.
Runs once per visit. All timings live in `config/opening.config.ts`. Never hardcode them in components.

**Revision:** the glitch phase was shortened from 30 s to 15 s at the product owner's request (total opening: 120 s -> 105 s). During the glitch, every control locks out with no exemption - attempting to click, tap or press a key anywhere on the dashboard swaps the instruction text to "You are no longer in control." until the phase ends.

## Design source
The UI was built to match real **Figma** frames (file `ZrjI3rmt9icDvWkBMrl7qI`), pulled into code with the project's Figma MCP server (see `.kiro/settings/mcp.json`) - landing, preloader, dashboard, globe, place overlay and controls all exist as real frames, not just the written description below. The Kiro specs in `.kiro/specs/` were used to scaffold the project before Figma frames existed; where a spec and the live Figma design disagree, Figma and the shipped app win, and the spec should be read as a historical record rather than a current source of truth for visual detail.

## Globe
The globe supports zoom (wheel, pinch, and on-screen +/- buttons) so a visitor can separate a dense cluster of points - not in the original written spec, added after the first version shipped because real place data clustered more tightly than expected.

## Content
99 real, researched haunted places ship today, each with a legend, 4 credited/licensed images, chips, sources and coordinates - populated through the Kiro steering workflow in `research-places.md`, validated by `scripts/validate-places.mjs`, and editable going forward through Decap CMS at `/admin`.

## Voice
Plain, matter-of-fact, archive-like, dry humour. Legends are framed as reported ("said to", "visitors report").
Style references are for mood only. Never copy assets, logos or characters.

## Source of truth
Figma is the source of truth for layout and visual detail. `docs/dev-spec.md` is the original numbered requirements document (REQ-1 to REQ-48) used to scaffold the Kiro specs before Figma existed; cite REQ numbers in specs, tasks and commit messages where they still apply, but defer to Figma and the shipped code for anything the two disagree on.