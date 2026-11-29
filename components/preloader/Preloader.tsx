"use client";

/**
 * Preloader: phase router for the opening. Owns the preloader reducer, the
 * phase-handoff reducer, the asset load, the timers and the audio engine.
 *
 * - Mount route is read in useState initializers (no wrong-phase flash). Render
 *   this component client-only (e.g. next/dynamic with ssr: false), because
 *   sessionStorage does not exist on the server.
 * - `dashboard` route: no turn-on, loading screen or CTA. Assets load in the
 *   background, audio stays off, the Opening_Timer stays stopped.
 * - CTA: markCtaActivated, ACTIVATE_CTA to the phase machine, then the audio
 *   engine stops the hiss, plays the CRT click and starts the warm layer, then
 *   the view cuts to DashboardShell.
 * - No resize or orientation listeners, so neither can restart the sequence
 *   or reset progress.
 *
 * REQ-1.1, 1.3, 3.3, 3.4, 3.7, 4.1, 4.2, 4.6, 5.4, 5.5, 5.6, 6.1, 6.4, 7.4.
 */

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { preloaderConfig } from "@/config/opening.config";
import { AudioEngine } from "@/lib/audioEngine";
import { buildManifest, loadAssets } from "@/lib/assetLoader";
import {
  initialPreloaderState,
  isCtaVisible,
  preloaderReducer,
} from "@/lib/preloaderMachine";
import {
  phaseMountState,
  phaseReducer,
  type Phase,
} from "@/lib/phaseMachine";
import {
  hasActivatedCta,
  hasPlayedTurnOn,
  markCtaActivated,
  resolveMountRoute,
} from "@/lib/visitStorage";
import DashboardShell from "@/components/dashboard/DashboardShell";
import Cta from "./Cta";
import LoadingScreen from "./LoadingScreen";
import TurnOnSequence from "./TurnOnSequence";

export interface PreloaderProps {
  /** Called once when the view cuts to the dashboard. */
  onEnterDashboard?: () => void;
  /** Called on mount and on every phase change, so the root can swap one class (REQ-34.4). */
  onPhaseChange?: (phase: Phase) => void;
}

export default function Preloader({ onEnterDashboard, onPhaseChange }: PreloaderProps) {
  // REQ-3.4, 3.7: read once, synchronously, before first paint.
  const [route] = useState(() =>
    resolveMountRoute({
      turnOnPlayed: hasPlayedTurnOn(),
      ctaActivated: hasActivatedCta(),
    }),
  );
  const [audio] = useState(() => new AudioEngine());
  const [state, dispatch] = useReducer(
    preloaderReducer,
    route,
    (r) => initialPreloaderState(r !== "turnOn"),
  );
  const [phaseState, phaseDispatch] = useReducer(
    phaseReducer,
    route,
    phaseMountState,
  );

  // REQ-3.2/3.3: MIN_DURATION_ELAPSED needs both the turn-on animation to end
  // and the configured minimum to pass (the reduced-motion fade is shorter).
  const holdRef = useRef({ animationDone: false, timerDone: false });
  const releaseHold = useCallback((key: "animationDone" | "timerDone") => {
    holdRef.current[key] = true;
    if (holdRef.current.animationDone && holdRef.current.timerDone) {
      dispatch({ type: "MIN_DURATION_ELAPSED" });
    }
  }, []);
  const handleTurnOnComplete = useCallback(
    () => releaseHold("animationDone"),
    [releaseHold],
  );

  // REQ-1.1: load assets on mount. REQ-6.5: loading continues after timeout.
  useEffect(() => {
    let active = true;
    void loadAssets(buildManifest(), (settled, total) => {
      if (active && route !== "dashboard") {
        dispatch({ type: "LOADER_PROGRESS", settled, total });
      }
    });
    return () => {
      active = false;
    };
  }, [route]);

  // Timers only exist for the preloader routes (dashboard route: timer stays stopped).
  useEffect(() => {
    if (route === "dashboard") return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (route === "turnOn") {
      timers.push(
        setTimeout(() => releaseHold("timerDone"), preloaderConfig.minTurnOnDurationMs),
      );
    }
    // REQ-6.1
    timers.push(
      setTimeout(() => dispatch({ type: "TIMEOUT_ELAPSED" }), preloaderConfig.timeoutMs),
    );
    return () => timers.forEach(clearTimeout);
  }, [route, releaseHold]);

  const handleActivate = useCallback(() => {
    // Cta has already called audio.unlock() synchronously in the click.
    dispatch({ type: "CTA_ACTIVATED" });
    markCtaActivated();
    phaseDispatch({ type: "ACTIVATE_CTA", at: Date.now() });
    // REQ-5.4-5.6: hiss off, CRT click, warm layer. Failures stay silent (REQ-6.4).
    void audio
      .activateFromCta()
      .catch(() => {})
      .finally(() => dispatch({ type: "AUDIO_UNLOCKED" }));
  }, [audio]);

  const inDashboard = phaseState.phase !== "preloader";

  useEffect(() => {
    onPhaseChange?.(phaseState.phase);
  }, [phaseState.phase, onPhaseChange]);

  const notifiedRef = useRef(false);
  useEffect(() => {
    if (inDashboard && !notifiedRef.current) {
      notifiedRef.current = true;
      onEnterDashboard?.();
    }
  }, [inDashboard, onEnterDashboard]);

  if (inDashboard) return <DashboardShell state={phaseState} />;

  if (state.phase === "turnOn") {
    return (
      <TurnOnSequence audioEngine={audio} onComplete={handleTurnOnComplete} />
    );
  }

  const showCta =
    isCtaVisible(state) &&
    (state.phase === "ctaReady" || state.phase === "activating");

  return (
    <>
      <LoadingScreen progress={state.progress} />
      {showCta && (
        <div className="fixed inset-x-0 bottom-12 flex justify-center">
          <Cta audio={audio} onActivate={handleActivate} />
        </div>
      )}
    </>
  );
}
