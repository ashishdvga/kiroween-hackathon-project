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
import { landingTransitionConfig, preloaderConfig } from "@/config/opening.config";
import { getSharedAudioEngine } from "@/lib/audioEngine";
import { useReducedMotionMode } from "@/lib/reducedMotion";
import WhiteNoiseTransition from "@/components/transition/WhiteNoiseTransition";
import { startDashboardLoad } from "@/lib/dashboardLoad";
import { createLoadKnots, loadProgressAt } from "@/lib/loadProgress";
import {
  initialPreloaderState,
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
import LoadingScreen from "./LoadingScreen";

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
  const [audio] = useState(() => getSharedAudioEngine());
  const [state, dispatch] = useReducer(
    preloaderReducer,
    route,
    () => initialPreloaderState(true),
  );
  const [phaseState, phaseDispatch] = useReducer(
    phaseReducer,
    route,
    phaseMountState,
  );

  // Loading music: starts when the Loading_Screen appears (the landing click
  // already unlocked audio) and stops when the dashboard is entered. A missing
  // file or a blocked context is a silent no-op (REQ-6.3, REQ-6.4).
  useEffect(() => {
    if (route === "dashboard") return;
    audio.playLayer("preloaderMusic");
    return () => audio.stopLayer("preloaderMusic");
  }, [route, audio]);

  // Counter: 0 to holdPercent over loadingMinDurationMs (uneven pace), then waits for the
  // dashboard to be ready, then goes to 100. The reducer receives the percent
  // as settled/100, so computeProgress and the reducer stay unchanged.
  useEffect(() => {
    if (route === "dashboard") return;
    // A different uneven pace on every visit, always ending at loadingMinDurationMs.
    const knots = createLoadKnots(
      Math.random,
      preloaderConfig.loadingMinDurationMs,
      preloaderConfig.holdPercent,
      preloaderConfig.loadPacing,
    );
    const startedAt = performance.now();
    let readyAt: number | null = null;
    let last = -1;
    let raf = 0;
    let active = true;
    void startDashboardLoad().then(() => {
      if (active) readyAt = performance.now() - startedAt;
    });
    const tick = () => {
      const percent = Math.floor(
        loadProgressAt(performance.now() - startedAt, readyAt, {
          minDurationMs: preloaderConfig.loadingMinDurationMs,
          holdPercent: preloaderConfig.holdPercent,
          finishDurationMs: preloaderConfig.finishDurationMs,
          knots,
        }),
      );
      if (percent !== last) {
        last = percent;
        dispatch({ type: "LOADER_PROGRESS", settled: percent, total: 100 });
      }
      if (percent < 100) raf = requestAnimationFrame(tick);
    };
    tick();
    // Safety cap: enter the dashboard anyway if it is still not ready.
    const cap = setTimeout(
      () => dispatch({ type: "TIMEOUT_ELAPSED" }),
      preloaderConfig.timeoutMs,
    );
    return () => {
      active = false;
      cancelAnimationFrame(raf);
      clearTimeout(cap);
    };
  }, [route]);
  const handleActivate = useCallback(() => {
    // The audio engine was unlocked by the landing click.
    dispatch({ type: "CTA_ACTIVATED" });
    markCtaActivated();
    phaseDispatch({ type: "ACTIVATE_CTA", at: Date.now() });
    // REQ-5.4-5.6: hiss off, CRT click, warm layer. Failures stay silent (REQ-6.4).
    void audio
      .activateFromCta()
      .catch(() => {})
      .finally(() => dispatch({ type: "AUDIO_UNLOCKED" }));
  }, [audio]);

  // No button: the screen cuts to the dashboard as soon as the counter is done
  // (or the safety cap fires). Replace this with navigation to /dashboard once
  // that route exists and is configured.
  // After the counter, a white noise transition (GIF and sound) plays, then the
  // dashboard appears and the Opening_Timer starts. With reduced motion or
  // Calm mode the cut is instant.
  const reduced = useReducedMotionMode();
  const [noise, setNoise] = useState(false);
  const enteredRef = useRef(false);
  useEffect(() => {
    if (state.phase !== "ctaReady" || enteredRef.current) return;
    enteredRef.current = true;
    if (reduced) {
      handleActivate();
      return;
    }
    audio.stopLayer("preloaderMusic");
    audio.playLayer("whiteNoise");
    setNoise(true);
  }, [state.phase, reduced, audio, handleActivate]);
  useEffect(() => {
    if (!noise) return;
    const id = setTimeout(() => {
      audio.stopLayer("whiteNoise");
      handleActivate();
    }, landingTransitionConfig.durationMs);
    return () => clearTimeout(id);
  }, [noise, audio, handleActivate]);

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


  if (noise) return <WhiteNoiseTransition />;
  return <LoadingScreen progress={state.progress} />;
}
