---
inclusion: always
---
# Tech

This reflects what the project actually runs today, not the original scaffolding options.

- Next.js 16 (App Router), React 19, TypeScript (strict)
- Globe: react-three-fiber + three.js (`components/dashboard/Globe.tsx`), a sphere textured by a canvas 2D map drawn from Natural Earth land outlines - not `globe.gl`, which was never used
- Screen effects: plain CSS (`app/dashboard.css`, `app/globals.css`) - keyframe animations, CSS custom properties per phase, a DOM overlay for grain/scanlines/glitch tears. pmndrs `postprocessing` was never added; there is no WebGL post-processing pass
- Animation: plain CSS transitions/keyframes and React state. GSAP and Framer Motion were never added as dependencies
- Audio: the Web Audio API directly (`lib/audioEngine.ts`), one GainNode per layer, crossfades as gain ramps. Howler.js was never added
- State: a small reducer/hook per concern (`lib/phaseMachine.ts`, `lib/preloaderMachine.ts`, `components/dashboard/hooks.ts`'s `useAtmosphere`) - plain React state and `useReducer`, not XState
- Data: places compiled to a static `public/places.json` at build time (`scripts/build-places.mjs`). No runtime CMS calls from the app itself
- CMS: Decap CMS at `/admin` (`public/admin/`), GitHub-backed with an editorial workflow, authenticated through a small OAuth route (`app/api/auth/`, logic in `lib/oauth.ts`) since Vercel has no built-in Git-based auth the way Netlify does
- Live presence: Upstash Redis via its REST API (`app/api/presence/route.ts`), not a persistent connection
- Design source: **Figma** (file `ZrjI3rmt9icDvWkBMrl7qI`, pulled into code live with the project's Figma MCP server - see `.kiro/settings/mcp.json`) - every screen (landing, preloader, dashboard, globe, overlay, controls) was built to match real Figma frames, not invented from the written spec alone. Where Figma and an older written spec disagreed, Figma won
- Hosting: Vercel

## Budget
- Opening assets total <= 8 MB (audio <= 3 MB, globe texture <= 1 MB) - enforced by `scripts/check-asset-budget.ts`
- 60 fps target on a recent laptop, 30 fps on a mid-range phone
- Post-opening assets (place images, the glitch-phase audio layer) load after the preloader, excluded from its manifest - see `postOpeningAudioLayerIds` in `config/opening.config.ts`

## Rules
- `lib/phaseMachine.ts` plus `useAtmosphere` in `components/dashboard/hooks.ts` own phase and timer, not a single state-machine library
- Colours are CSS custom properties per phase; a phase change is one class change on the dashboard root
- Every animation needs a `prefers-reduced-motion` alternative, checked via `lib/reducedMotion.ts`
