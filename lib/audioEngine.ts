/**
 * Audio_Engine: Web Audio wrapper with one GainNode per layer.
 * REQ-5.1, 5.2: pre-click static hiss via a looping HTMLAudioElement; a blocked play() is swallowed.
 * REQ-5.3, 7.5: unlock() creates or resumes the AudioContext; call it synchronously in the CTA handler.
 * REQ-5.4-5.6: activateFromCta() stops the hiss, plays the CRT click, starts the warm layer.
 * REQ-5.7: one-shots are clamped to the configured dB above the ambient layer.
 * REQ-5.8: Opus/OGG with AAC fallback (canPlayType).
 * REQ-6.3, 6.4: missing layers and a failing AudioContext are silent no-ops.
 * Paths, gains and timings come from config/opening.config.ts.
 */
import {
  audioConfig,
  openingAssets,
  postOpeningAudioLayerIds,
  preloaderConfig,
} from "@/config/opening.config";
import { getCachedAsset, supportsOggOpus } from "@/lib/assetLoader";

export interface AudioLayer {
  id: string;
  gainNode: GainNode;
  buffer: AudioBuffer | null;
  loop: boolean;
}

interface LayerSettings {
  loop: boolean;
  gain: number;
}

/** REQ-5.7: min(requestedGain, ambientGain * 10^(maxDb/20)). */
export function clampOneShotGain(
  ambientGain: number,
  requestedGain: number,
  maxDb: number,
): number {
  return Math.min(requestedGain, ambientGain * Math.pow(10, maxDb / 20));
}

/** Keeps a crossfade inside the configured 2-4 s window. */
export function clampCrossfadeMs(durationMs: number): number {
  const { crossfadeMinMs, crossfadeMaxMs, crossfadeMs } = audioConfig;
  const d = Number.isFinite(durationMs) ? durationMs : crossfadeMs;
  return Math.min(crossfadeMaxMs, Math.max(crossfadeMinMs, d));
}

type AudioSources = { readonly ogg: string; readonly aac: string };
type CtxCtor = typeof AudioContext;

function getContextCtor(): CtxCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    AudioContext?: CtxCtor;
    webkitAudioContext?: CtxCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function sourcesFor(id: string): AudioSources | null {
  const entry = (openingAssets.audio as Record<string, AudioSources>)[id];
  return entry ?? null;
}

function settingsFor(id: string): LayerSettings | null {
  const entry = (audioConfig.layers as Record<string, LayerSettings>)[id];
  return entry ?? null;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private enabled: boolean = getContextCtor() !== null;
  private layers = new Map<string, AudioLayer>();
  private loading = new Map<string, Promise<void>>();
  private sources = new Map<string, AudioBufferSourceNode>();
  /** Layers the caller wants playing; guards against late buffer decodes. */
  private wanted = new Set<string>();
  private ambientGains = new Map<string, number>();
  private hiss: HTMLAudioElement | null = null;

  private urlFor(id: string): string | null {
    const s = sourcesFor(id);
    if (!s) return null;
    return supportsOggOpus() ? s.ogg : s.aac;
  }

  /** REQ-5.1, 5.2: pre-click hiss. A blocked play() is swallowed. */
  startStaticHiss(): void {
    try {
      if (this.hiss || typeof Audio === "undefined") return;
      const url = this.urlFor("staticHiss");
      if (!url) return;
      const el = new Audio(url);
      el.loop = true;
      el.volume = audioConfig.staticHissVolume;
      this.hiss = el;
      const p = el.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch {
      // Blocked or unsupported: stay silent, the visual keeps running.
    }
  }

  stopStaticHiss(): void {
    const el = this.hiss;
    this.hiss = null;
    if (!el) return;
    try {
      el.pause();
      el.removeAttribute("src");
      el.load();
    } catch {
      // Ignore.
    }
  }

  /**
   * REQ-5.3, 7.5: create or resume the AudioContext. Call synchronously
   * inside the click/touch handler. resume() is invoked before any await.
   */
  unlock(): Promise<void> {
    if (!this.enabled) return Promise.resolve();
    try {
      if (!this.ctx) {
        const Ctor = getContextCtor();
        if (!Ctor) {
          this.enabled = false;
          return Promise.resolve();
        }
        this.ctx = new Ctor();
      }
      const resumed =
        this.ctx.state === "suspended" ? this.ctx.resume() : Promise.resolve();
      void this.preloadLayers();
      return resumed.catch(() => {});
    } catch {
      this.enabled = false;
      this.ctx = null;
      return Promise.resolve();
    }
  }

  /**
   * Builds a GainNode per layer and decodes its buffer. Failures leave buffer
   * null (REQ-6.3). Post-opening layers (e.g. the glitch audio) are skipped
   * here and decode lazily on first playLayer/crossfade instead, so they
   * never load during the opening sequence.
   */
  private preloadLayers(): Promise<void[]> {
    return Promise.all(
      Object.keys(audioConfig.layers)
        .filter((id) => !(postOpeningAudioLayerIds as readonly string[]).includes(id))
        .map((id) => this.ensureLayer(id)),
    );
  }

  private ensureLayer(id: string): Promise<void> {
    const ctx = this.ctx;
    const settings = settingsFor(id);
    if (!this.enabled || !ctx || !settings) return Promise.resolve();
    const pending = this.loading.get(id);
    if (pending) return pending;

    if (!this.layers.has(id)) {
      const gainNode = ctx.createGain();
      gainNode.gain.value = 0;
      gainNode.connect(ctx.destination);
      this.layers.set(id, {
        id,
        gainNode,
        buffer: null,
        loop: settings.loop,
      });
    }
    const layer = this.layers.get(id)!;
    const p = (async () => {
      try {
        const url = this.urlFor(id);
        if (!url) {
          if (process.env.NODE_ENV !== "production") console.warn(`audioEngine: no url for layer "${id}"`);
          return;
        }
        let blob = getCachedAsset(url);
        if (!blob) {
          const res = await fetch(url);
          if (!res.ok) {
            if (process.env.NODE_ENV !== "production") {
              console.warn(`audioEngine: fetch failed for "${id}" (${url}): HTTP ${res.status}`);
            }
            return;
          }
          blob = await res.blob();
        }
        layer.buffer = await ctx.decodeAudioData(await blob.arrayBuffer());
      } catch (e) {
        layer.buffer = null;
        if (process.env.NODE_ENV !== "production") {
          console.warn(`audioEngine: decode/fetch threw for "${id}":`, e);
        }
      }
    })();
    // Retry on the next call instead of permanently caching a failed
    // fetch/decode: a transient network error must not silently disable
    // this layer (e.g. anomalyAudio) for the rest of the Visit.
    void p.finally(() => {
      if (!layer.buffer) this.loading.delete(id);
    });
    this.loading.set(id, p);
    return p;
  }

  /**
   * Starts fetching and decoding a layer in the background without playing
   * it. For a post-opening layer like anomalyAudio (REQ-17.1), the crossfade
   * into it on the glitch phase start cannot afford to wait on a cold
   * fetch+decode: with a short glitch window, the decode can still be in
   * flight when the window closes, so the crossfade back out removes the
   * layer from `wanted` before `startSource` ever runs, and the layer never
   * plays at all. Calling this once, well before the glitch phase, lets the
   * buffer be ready by the time crossfade() actually needs it. A no-op if
   * the engine is not yet unlocked or the id is unknown.
   */
  preloadLayer(id: string): void {
    if (!this.enabled || !this.ctx || !settingsFor(id)) return;
    void this.ensureLayer(id);
  }

  /** REQ-6.3: a missing or failed layer is a silent no-op. */
  playLayer(id: string): void {
    if (!this.enabled || !this.ctx || !settingsFor(id)) return;
    this.wanted.add(id);
    void this.ensureLayer(id).then(() => this.startSource(id));
  }

  private startSource(id: string, fadeInMs = 0): void {
    try {
      const ctx = this.ctx;
      const layer = this.layers.get(id);
      const settings = settingsFor(id);
      if (!this.enabled || !ctx || !layer || !layer.buffer || !settings) {
        if (process.env.NODE_ENV !== "production") {
          console.warn(`audioEngine: startSource("${id}") blocked - enabled=${this.enabled} ctx=${!!ctx} layer=${!!layer} buffer=${!!layer?.buffer} settings=${!!settings}`);
        }
        return;
      }
      if (!this.wanted.has(id) || this.sources.has(id)) {
        if (process.env.NODE_ENV !== "production") {
          console.warn(`audioEngine: startSource("${id}") blocked - wanted=${this.wanted.has(id)} alreadyPlaying=${this.sources.has(id)}`);
        }
        return;
      }

      const src = ctx.createBufferSource();
      src.buffer = layer.buffer;
      src.loop = layer.loop;
      src.connect(layer.gainNode);
      src.onended = () => {
        if (this.sources.get(id) === src) this.sources.delete(id);
      };

      const target = this.ambientGains.get(id) ?? settings.gain;
      const g = layer.gainNode.gain;
      const now = ctx.currentTime;
      g.cancelScheduledValues(now);
      if (fadeInMs > 0) {
        g.setValueAtTime(0, now);
        g.linearRampToValueAtTime(target, now + fadeInMs / 1000);
      } else {
        g.setValueAtTime(target, now);
      }
      src.start(now);
      this.sources.set(id, src);
    } catch {
      // Silent.
    }
  }

  /** Sound off silences everything by suspending the AudioContext (REQ-36). */
  setMuted(muted: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      void (muted ? ctx.suspend() : ctx.resume());
    } catch {
      // Silent.
    }
  }

  stopLayer(id: string): void {
    this.wanted.delete(id);
    const ctx = this.ctx;
    const layer = this.layers.get(id);
    const src = this.sources.get(id);
    if (!ctx || !layer || !src) return;
    this.sources.delete(id);
    try {
      const fade = audioConfig.stopFadeMs / 1000;
      const g = layer.gainNode.gain;
      const now = ctx.currentTime;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(0, now + fade);
      src.stop(now + fade + 0.01);
    } catch {
      // Silent.
    }
  }

  /** Gain ramp from one layer to another over 2-4 s, anchored so there is no click. */
  crossfade(fromId: string, toId: string, durationMs: number): void {
    const ctx = this.ctx;
    if (!this.enabled || !ctx) return;
    const seconds = clampCrossfadeMs(durationMs) / 1000;

    const from = this.layers.get(fromId);
    const fromSrc = this.sources.get(fromId);
    if (from && fromSrc) {
      try {
        const g = from.gainNode.gain;
        const now = ctx.currentTime;
        g.cancelScheduledValues(now);
        g.setValueAtTime(g.value, now);
        g.linearRampToValueAtTime(0, now + seconds);
        fromSrc.stop(now + seconds + 0.01);
      } catch {
        // Silent.
      }
      this.sources.delete(fromId);
    }
    this.wanted.delete(fromId);

    if (!settingsFor(toId)) return;
    this.wanted.add(toId);
    void this.ensureLayer(toId).then(() =>
      this.startSource(toId, seconds * 1000),
    );
  }

  setAmbientGain(id: string, gain: number): void {
    if (!Number.isFinite(gain) || gain < 0) return;
    this.ambientGains.set(id, gain);
    const ctx = this.ctx;
    const layer = this.layers.get(id);
    if (!ctx || !layer || !this.sources.has(id)) return;
    try {
      const g = layer.gainNode.gain;
      const now = ctx.currentTime;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(gain, now + audioConfig.stopFadeMs / 1000);
    } catch {
      // Silent.
    }
  }

  private currentAmbientGain(): number {
    let ambient = 0;
    for (const [id, layer] of this.layers) {
      if (!layer.loop || !this.sources.has(id)) continue;
      ambient = Math.max(ambient, this.ambientGains.get(id) ?? settingsFor(id)?.gain ?? 0);
    }
    return ambient > 0 ? ambient : audioConfig.defaultAmbientGain;
  }

  /** REQ-5.7: plays a non-looping layer, clamped to maxDbAboveAmbient. */
  playOneShot(
    id: string,
    maxDbAboveAmbient: number = preloaderConfig.oneShotMaxDbAboveAmbient,
  ): void {
    const settings = settingsFor(id);
    if (!this.enabled || !this.ctx || !settings) return;
    void this.ensureLayer(id).then(() => {
      try {
        const ctx = this.ctx;
        const layer = this.layers.get(id);
        if (!ctx || !layer || !layer.buffer) return;
        const gain = clampOneShotGain(
          this.currentAmbientGain(),
          this.ambientGains.get(id) ?? settings.gain,
          maxDbAboveAmbient,
        );
        layer.gainNode.gain.cancelScheduledValues(ctx.currentTime);
        layer.gainNode.gain.setValueAtTime(gain, ctx.currentTime);
        const src = ctx.createBufferSource();
        src.buffer = layer.buffer;
        src.connect(layer.gainNode);
        src.start(ctx.currentTime);
      } catch {
        // Silent.
      }
    });
  }

  /**
   * REQ-5.3-5.6: CTA handler entry point. Call synchronously from the
   * click/touch handler. Unlock first, then hiss off, click, warm layer.
   */
  activateFromCta(): Promise<void> {
    const unlocked = this.unlock();
    this.stopStaticHiss();
    this.stopLayer("preloaderMusic");
    this.playOneShot("crtClick", preloaderConfig.oneShotMaxDbAboveAmbient);
    this.playLayer("warmHum");
    return unlocked;
  }
}

let sharedEngine: AudioEngine | null = null;

/**
 * One engine for the whole Visit. The landing click creates and unlocks it
 * (REQ-52); the Preloader reuses the same instance (REQ-5).
 */
export function getSharedAudioEngine(): AudioEngine {
  if (!sharedEngine) sharedEngine = new AudioEngine();
  return sharedEngine;
}
