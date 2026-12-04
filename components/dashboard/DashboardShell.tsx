"use client";
/**
 * The dashboard (Figma "Main Dashboard"). It owns the atmosphere timer view:
 * phase class, flicker, glitch, meter and the instruction text. The Opening
 * timer starts when the Preloader hands over (state.timer). A reload after
 * that goes straight to the finished, beige dashboard (REQ-22).
 *
 * Calm mode, or a reduced-motion setting, turns the special effects off: no
 * flicker, no dark phase, no glitch, no scrambling. It is then a normal,
 * beige dashboard (REQ-35, REQ-36).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import settings from "@/content/settings.json";
import { getSharedAudioEngine } from "@/lib/audioEngine";
import { audioConfig } from "@/config/opening.config";
import { setSoundOn, useSoundOn } from "@/lib/comfort";
import type { PhaseState } from "@/lib/phaseMachine";
import type { Place } from "@/lib/places";
import { setCalmMode, useCalmMode, usePrefersReducedMotion, useReducedMotionMode } from "@/lib/reducedMotion";
import { usePresence } from "@/lib/usePresence";
import { Controls, ClockPanel, Logo, LiveReadouts, MeterPanel, ZoomControls } from "./Hud";
import GlobeRoot from "./GlobeRoot";
import type { GlobeHandle } from "./Globe";
import { globeConfig } from "@/config/opening.config";
import PlaceOverlay from "./PlaceOverlay";
import ScrambleText from "./ScrambleText";
import { useAtmosphere, usePlaces } from "./hooks";

const instructions = settings.dashboard.instructions;
const lockedMessage = settings.dashboard.instructions.locked;

export interface DashboardShellProps {
  state: PhaseState;
}

export function DashboardShell({ state }: DashboardShellProps) {
  const places = usePlaces();
  const calm = useCalmMode();
  const reduced = useReducedMotionMode();
  const osReduced = usePrefersReducedMotion();
  const soundOn = useSoundOn();
  const presence = usePresence(true);
  const atm = useAtmosphere(state, reduced);
  // Development only: ?open=0 opens the overlay for the first place, to check its layout.
  const [selected, setSelected] = useState<number | null>(() => {
    if (process.env.NODE_ENV === "production" || typeof window === "undefined") return null;
    const raw = new URLSearchParams(window.location.search).get("open");
    const n = raw === null ? NaN : Number(raw);
    return Number.isInteger(n) && n >= 0 ? n : null;
  });
  const [advanced, setAdvanced] = useState(false);
  const globeRef = useRef<GlobeHandle>(null);
  const [zoomBounds, setZoomBounds] = useState({ atMin: true, atMax: false });
  // REQ-19 (revised per product owner): every dashboard control locks out during
  // the glitch phase, with no exemptions. Any attempted click/key/pointer anywhere
  // on the dashboard while locked swaps the instruction text to lockedMessage until
  // the glitch phase ends, when it resets.
  const [lockedAttempt, setLockedAttempt] = useState(false);

  // REQ-109.12: poll the globe's current zoom (a ref, not React state, inside
  // Globe itself) at a light interval so the Zoom_In/Zoom_Out buttons disable
  // at the right bound without the globe's per-frame loop driving React state.
  useEffect(() => {
    const id = setInterval(() => {
      const zoom = globeRef.current?.getZoom();
      const restCameraZ = globeRef.current?.getRestCameraZ();
      if (zoom === undefined || restCameraZ === undefined) return;
      setZoomBounds({ atMin: zoom >= restCameraZ, atMax: zoom <= globeConfig.minCameraZ });
    }, 150);
    return () => clearInterval(id);
  }, []);

  // REQ-36: Sound off silences the shared audio engine. The choice is remembered (REQ-40).
  useEffect(() => {
    getSharedAudioEngine().setMuted(!soundOn);
  }, [soundOn]);

  // REQ-17.1: anomalyAudio is a post-opening layer (excluded from the
  // preloader's eager preload/budget), so it has never been fetched or
  // decoded by the time the dashboard mounts. Kick that off once here,
  // well before the glitch phase starts, instead of waiting for the
  // crossfade at glitch start to request it cold - with the glitch window
  // now short, a cold fetch+decode can still be in flight when the window
  // closes, so the crossfade back to warmHum removes it from the engine's
  // wanted set before it ever starts playing, and the layer is silently
  // skipped for that entire glitch.
  useEffect(() => {
    getSharedAudioEngine().preloadLayer("anomalyAudio");
  }, []);

  const glitch = atm.phase === "glitch";
  const dark = atm.visual === "dark" || atm.visual === "glitch";
  const flushing = atm.phase === "dark" || atm.phase === "glitch";

  // Reset the locked-attempt message once the glitch phase ends.
  useEffect(() => {
    if (!glitch) setLockedAttempt(false);
  }, [glitch]);

  const onLockedAttempt = useCallback(() => setLockedAttempt(true), []);

  // REQ-16.3, REQ-17.1, REQ-17.3: each phase has its own looping audio
  // layer, crossfaded from the previous one. warmHum carries warm; dark and
  // glitch both use anomalyAudio ("low drone and distant thuds" through dark,
  // continuing as the glitch layer per REQ-17.1 - one file serves both,
  // there is no separate dark-drone asset); recovery crossfades back to
  // warmHum. A gain ramp, not a hard stop, so there is no click or gap
  // (audio.md). The previous layer id is tracked so a skip straight from
  // warm to glitch (or any other non-adjacent jump) still crossfades from
  // whatever was actually playing, not a hardcoded assumption.
  const audioPhase = atm.visual === "beige" ? "recovery" : atm.visual;
  const layerForPhase: Record<string, "warmHum" | "anomalyAudio"> = {
    warm: "warmHum",
    dark: "anomalyAudio",
    glitch: "anomalyAudio",
    recovery: "warmHum",
  };
  const prevAudioLayer = useRef<"warmHum" | "anomalyAudio">("warmHum");
  useEffect(() => {
    const next = layerForPhase[audioPhase] ?? "warmHum";
    const prev = prevAudioLayer.current;
    if (next !== prev) {
      getSharedAudioEngine().crossfade(prev, next, audioConfig.crossfadeMs);
      prevAudioLayer.current = next;
    }
  }, [audioPhase]);

  // REQ-13, REQ-19: the globe and the overlay ignore input while the glitch runs.
  useEffect(() => {
    if (!glitch) return;
    const id = setTimeout(() => setSelected(null), 0);
    return () => clearTimeout(id);
  }, [glitch]);

  const onSelect = useCallback(
    (p: Place) => {
      const i = places.findIndex((x) => x.slug === p.slug);
      if (i >= 0) setSelected(i);
    },
    [places],
  );
  const onRotatedEnough = useCallback(() => setAdvanced(true), []);
  const closeOverlay = useCallback(() => setSelected(null), []);

  const instruction =
    glitch && lockedAttempt
      ? lockedMessage
      : flushing
        ? instructions.flushing
        : advanced
          ? instructions.lights
          : instructions.drag;

  return (
    <div
      className={`dash phase-${atm.visual}${glitch ? " is-glitch" : ""}`}
      data-phase={atm.phase}
      data-timer={state.timer.status}
      data-calm={calm ? "true" : "false"}
    >
      <div className="d-grid">
        <header className="d-area-logo d-jit">
          <Logo />
        </header>
        <div className="d-area-readouts d-jit">
          <LiveReadouts locations={places.length} users={presence} scramble={glitch} reduced={reduced} />
        </div>
        <main className="d-area-globe" aria-label="Globe">
          <div className="globe-box">
            <GlobeRoot
              ref={globeRef}
              places={places}
              interactive={!glitch}
              glitch={glitch}
              dark={dark}
              osReduced={osReduced}
              onSelect={onSelect}
              onRotatedEnough={onRotatedEnough}
            />
            <ZoomControls
              atMin={zoomBounds.atMin}
              atMax={zoomBounds.atMax}
              locked={glitch}
              onZoomIn={() => globeRef.current?.zoomIn()}
              onZoomOut={() => globeRef.current?.zoomOut()}
            />
          </div>
        </main>
        <div className="d-area-controls">
          <Controls
            soundOn={soundOn}
            calm={calm}
            locked={glitch}
            onSound={() => setSoundOn(!soundOn)}
            onCalm={() => setCalmMode(!calm)}
          />
        </div>
        <div className="d-area-clock d-jit">
          <ClockPanel scramble={glitch} />
        </div>
        <div className="d-area-side">
          <p className="d-area-instruction d-instruction d-jit">
            <ScrambleText text={instruction} active={glitch} />
          </p>
          <div className="d-area-meter d-jit">
            <MeterPanel elapsedMs={atm.elapsedMs} scramble={glitch} />
          </div>
        </div>
      </div>
      {glitch && (
        // Catches any attempted click/tap/keypress anywhere on the dashboard while
        // locked - including on now-disabled buttons, which fire no click event of
        // their own - and swaps the instruction text to lockedMessage (REQ-19, revised).
        // Sits above every control so the attempt is caught before it reaches one.
        <div
          className="glitch-lock-capture"
          aria-hidden="true"
          onPointerDown={onLockedAttempt}
          onKeyDown={onLockedAttempt}
        />
      )}
      {glitch && (
        <div className="glitch-overlay" aria-hidden="true">
          <i /><i /><i />
        </div>
      )}
      {selected !== null && places[selected] && (
        <PlaceOverlay place={places[selected]} index={selected} onClose={closeOverlay} />
      )}
    </div>
  );
}

export default DashboardShell;
