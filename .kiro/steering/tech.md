---
inclusion: always
---
# Tech

- Next.js (App Router), React, TypeScript (strict)
- Globe: react-three-fiber + three.js (globe.gl is the fallback if time runs short)
- Screen effects: pmndrs `postprocessing` (noise, scanlines, chromatic aberration, vignette, glitch) + CSS overlay for DOM layers
- Animation: GSAP or Framer Motion
- Audio: Web Audio API, one GainNode per layer (Howler.js acceptable)
- Data: places compiled to a static `places.json` at build time. No runtime CMS calls.
- Hosting: Vercel

## Budget
- Opening assets total <= 8 MB (audio <= 3 MB, globe texture <= 1 MB)
- 60 fps on a recent laptop, 30 fps on a mid-range phone
- Post-opening assets load after the preloader, not in it

## Rules
- State machine (e.g. XState or a small reducer) owns phase and timer
- Colours are CSS custom properties per phase; a phase change is one class change
- Every animation needs a `prefers-reduced-motion` alternative
