---
inclusion: always
---
# Design rules

Visual detail comes from Figma (file `ZrjI3rmt9icDvWkBMrl7qI`), not from this list alone - these are the constraints that apply across every Figma frame, carried over into the CSS in `app/dashboard.css` and `app/globals.css`.

- Look: low-res, VHS/camcorder grain, flat fluorescent lighting, on-screen-display (OSD) monospace text
- Warm palette: beige / warm white / ink. Dark palette: near-black with dim red points. Defined as CSS custom properties per phase (`--d-*` in `app/dashboard.css`), so a phase change is one class change
- Text contrast >= 4.5:1 in both palettes (except during the glitch phase)
- Visible focus outline in both palettes
- SAFETY: never flash more than 3 times in any 1 second (WCAG 2.3.1). No saturated red flashes. The static red loading screen must be steady, not pulsing.
- Reduced motion / Calm mode: CRT animation becomes a fade, glitch becomes a still "signal lost" frame, no shake or tears
- Meter numbers use tabular figures
- Every dashboard control (Sound, Calm mode, Zoom in/out) disables during the glitch phase - no exemption. An attempted click/tap/key while locked shows "You are no longer in control." in the instruction prompt until the phase ends
- The place overlay and the dashboard grid must fit the viewport at every breakpoint Figma defines (desktop/tablet/mobile) without clipping content - a fixed-pixel-width column or font size that was only checked on desktop is a bug, not a feature