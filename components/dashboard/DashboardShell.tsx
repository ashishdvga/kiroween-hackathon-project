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
import { useCallback, useEffect, useState } from "react";
import settings from "@/content/settings.json";
import { getSharedAudioEngine } from "@/lib/audioEngine";
import { setSoundOn, useSoundOn } from "@/lib/comfort";
import type { PhaseState } from "@/lib/phaseMachine";
import type { Place } from "@/lib/places";
import { setCalmMode, useCalmMode, usePrefersReducedMotion, useReducedMotionMode } from "@/lib/reducedMotion";
import { usePresence } from "@/lib/usePresence";
import { Controls, ClockPanel, Logo, LiveReadouts, MeterPanel } from "./Hud";
import GlobeRoot from "./GlobeRoot";
import PlaceOverlay from "./PlaceOverlay";
import ScrambleText from "./ScrambleText";
import { useAtmosphere, usePlaces } from "./hooks";

const instructions = settings.dashboard.instructions;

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

  // REQ-36: Sound off silences the shared audio engine. The choice is remembered (REQ-40).
  useEffect(() => {
    getSharedAudioEngine().setMuted(!soundOn);
  }, [soundOn]);

  const glitch = atm.phase === "glitch";
  const dark = atm.visual === "dark" || atm.visual === "glitch";
  const flushing = atm.phase === "dark" || atm.phase === "glitch";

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

  const instruction = flushing ? instructions.flushing : advanced ? instructions.lights : instructions.drag;

  return (
    <div
      className={`dash phase-${atm.visual}${glitch ? " is-glitch" : ""}`}
      data-phase={atm.phase}
      data-timer={state.timer.status}
      data-calm={calm ? "true" : "false"}
    >
      <div className="d-grid">
        <header className="d-area-logo d-jit">
          <Logo dark={dark} />
        </header>
        <div className="d-area-readouts d-jit">
          <LiveReadouts locations={places.length} users={presence} scramble={glitch} reduced={reduced} />
        </div>
        <main className="d-area-globe" aria-label="Globe">
          <div className="globe-box">
            <GlobeRoot
              places={places}
              interactive={!glitch}
              glitch={glitch}
              dark={dark}
              osReduced={osReduced}
              onSelect={onSelect}
              onRotatedEnough={onRotatedEnough}
            />
          </div>
        </main>
        <div className="d-area-controls">
          <Controls
            soundOn={soundOn}
            calm={calm}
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