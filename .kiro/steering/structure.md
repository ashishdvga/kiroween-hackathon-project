---
inclusion: always
---
# Structure

The real layout, kept up to date as the project changed shape from the original scaffolding plan.

```
.kiro/                 steering, specs, hooks (NEVER gitignore)
docs/dev-spec.md        the original numbered dev spec (REQ-1 to REQ-48) - historical, see note below
docs/owner-checklist.md manual setup steps only the repo owner can do (local only, gitignored)

content/places/          one JSON per place, Decap-edited
content/_guard/          blocklist + approved-exceptions, human-only, hook-protected
content/_queue/          research queue and needs-attention log
content/settings.json    site copy, also a Decap file collection

public/admin/           Decap CMS (index.html + config.yml)
public/audio/           opening + dashboard audio (warm hum, glitch bursts, etc.)
public/textures/        globe + screen-overlay textures
public/uploads/places/  place photos, as uploaded (originals)
public/optimised/       resized/compressed place photos, build output, gitignored
public/places.json      compiled places, build output
public/data/            Natural Earth land outline (topojson)

app/                    Next.js App Router: page.tsx, layout.tsx, dashboard.css, globals.css
app/api/auth/           Decap GitHub OAuth start + callback routes
app/api/presence/       live visitor count, Upstash Redis REST

components/landing/     the landing gate and its own anomaly-meter wander
components/preloader/   CRT turn-on, loading screen, white-noise transition
components/transition/  shared white-noise transition component
components/dashboard/   the dashboard itself: DashboardShell, Globe, GlobeRoot, globeTexture,
                        Hud (logo/readouts/clock/meter/controls/zoom), PlaceOverlay, ScrambleText, hooks
                        (there is no separate globe/, meter/ or controls/ folder - everything
                        dashboard-related lives flat in components/dashboard/)

config/opening.config.ts   all timings, percentages, labels, gains, zoom/globe tuning - the one
                            place every one of those numbers lives; never hardcode them elsewhere

lib/                    pure logic + hooks: phaseMachine, preloaderMachine, atmosphere, meter,
                        globeMath, audioEngine, assetLoader, liveData, usePresence, places,
                        reducedMotion, comfort, oauth, scrambleText, chipColors, dashboardLoad
lib/__tests__/          vitest + fast-check property tests

scripts/                build-places, validate-places, optimise-images, install-kit,
                        make-sample-images, check-asset-budget, protect-guardrails
```

**Note on `docs/dev-spec.md`:** this was the original numbered requirements document (REQ-1 to REQ-48) used to scaffold the `.kiro/specs/*` folders before any Figma frame existed. The real UI was then built to match Figma, not to this document, so where the two disagree, Figma and the shipped code are correct and this file is historical. See each spec's own notes for where it diverged.