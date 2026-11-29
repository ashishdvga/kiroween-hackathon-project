---
inclusion: always
---
# Product: Haunted Places Webapp (working title, name TBD)

A browser app where visitors explore a globe of haunted locations. Hackathon category: Kiroween Costume Contest, so the haunting UI must be polished and must serve the app's function.

## The opening experience
Calm beige space that slowly goes wrong, then "fixes" itself.
Preloader (CRT TV turn-on, red 0-100% screen, CTA) then a 120 s timer on the dashboard:
Warm 0-30 s, Dark 30-60 s, Glitch 60-90 s, Recovery 90-120 s. After recovery the dashboard stays beige.
Runs once per visit. All timings live in `src/config/opening.config.ts`. Never hardcode them in components.

## Voice
Plain, matter-of-fact, archive-like, dry humour. Legends are framed as reported ("said to", "visitors report").
Style references are for mood only. Never copy assets, logos or characters.

## Source of truth
The full dev spec has numbered requirements (REQ-1 to REQ-48). Cite REQ numbers in specs, tasks and commit messages.
