---
inclusion: always
---
# Audio

- Formats: Opus/OGG with AAC fallback for Safari
- Layers (one looping layer per phase, each with its own GainNode): warm hum, dark drone, glitch bursts, recovery hum
- Cross-fade 2-4 s using gain ramps, with no clicks or gaps
- Sudden sounds peak <= 6 dB above the ambient layer. Normalise all files to the same loudness.
- Browsers block audio before a user gesture. Blocked audio must fail silently. The CTA click unlocks the AudioContext.
- Only use original, CC0 or licensed sounds. Record the licence in credits.
