---
inclusion: always
---
# Audio

What actually ships, via `lib/audioEngine.ts` and `config/opening.config.ts`'s `audioConfig`/`openingAssets.audio`:

- Formats: plain MP3 today (`warmHum`, `anomalyAudio`, `preloaderMusic`, `whiteNoise`, `staticHiss`, `crtClick` are all `.mp3`/`.ogg`+`.m4a` pairs, but every file actually shipped is an MP3 with both slots pointing at it). Opus/OGG with an AAC fallback is supported by the loader (`supportsOggOpus()` in `lib/assetLoader.ts`) for whichever files do ship as true OGG/AAC pairs
- Layers, one GainNode each: `staticHiss` (pre-click), `crtClick` (one-shot), `warmHum` (the whole opening's steady ambient bed, started on the CTA click and left running through dark/recovery/beige), `preloaderMusic`, `whiteNoise` (the landing/dashboard transition cut), `anomalyAudio` (loops for the glitch phase only). There is no separate "dark drone" or "recovery hum" layer - the warm hum keeps playing underneath the dark and recovery phases
- `anomalyAudio` is a post-opening asset (`postOpeningAudioLayerIds` in `config/opening.config.ts`): excluded from the preloader's asset manifest and from eager decode-on-unlock, decoded lazily the first time the glitch phase actually requests it. A failed fetch/decode is not cached as a permanent failure - it retries on the next attempt
- Cross-fade 2-4 s using gain ramps (`AudioEngine.crossfade`), with no clicks or gaps - `warmHum` <-> `anomalyAudio` on entering/leaving the glitch phase
- Sudden sounds peak <= 6 dB above the ambient layer (`clampOneShotGain`). Normalise all files to the same loudness
- Browsers block audio before a user gesture. Blocked audio must fail silently. The CTA click (`AudioEngine.activateFromCta`) unlocks the AudioContext
- Only use original, CC0 or licensed sounds. Record the licence in `public/CREDITS.md` - `anomaly-audio.mp3` is "Creepy choir music" by crumblingstatue, CC0