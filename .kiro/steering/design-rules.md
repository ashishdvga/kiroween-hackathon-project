---
inclusion: always
---
# Design rules

- Look: low-res, VHS/camcorder grain, flat fluorescent lighting, on-screen-display (OSD) monospace text
- Warm palette: beige / warm white / ink. Dark palette: near-black with dim red points. Define both as CSS variables.
- Text contrast >= 4.5:1 in both palettes (except during the glitch phase)
- Visible focus outline in both palettes
- SAFETY: never flash more than 3 times in any 1 second (WCAG 2.3.1). No saturated red flashes. The static red loading screen must be steady, not pulsing.
- Reduced motion / Calm mode: CRT animation becomes a fade, glitch becomes a still "signal lost" frame, no shake or tears
- Meter numbers use tabular figures
