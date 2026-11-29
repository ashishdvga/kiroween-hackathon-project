"use client";

/**
 * CRT turn-on: black, thin centre line, vertical expand, static noise,
 * stabilise into the Loading_Screen. Stage durations come from
 * preloaderConfig.turnOnStagesMs; nothing is hardcoded here.
 *
 * REQ-3.1, 3.2 (stage order, min duration), 3.5 / 35.3 (reduced motion fade),
 * 3.6 (flash budget, see lib/flashSafety.ts), 5.1 / 5.2 (hiss at static onset,
 * audio failure never affects the visual), 7.1 (320px and up).
 */

import { useEffect, useRef, useState } from "react";
import { preloaderConfig } from "@/config/opening.config";
import { assertFlashSafety } from "@/lib/flashSafety";
import { useReducedMotionMode } from "@/lib/reducedMotion";
import { markTurnOnPlayed } from "@/lib/visitStorage";
import type { AudioEngine } from "@/lib/audioEngine";

type Stage = keyof typeof preloaderConfig.turnOnStagesMs;

const STAGE_ORDER: readonly Stage[] = [
  "black",
  "line",
  "expand",
  "static",
  "stabilise",
];

export interface TurnOnSequenceProps {
  /** Shared engine instance, so the CTA can later stop the same hiss. */
  audioEngine: Pick<AudioEngine, "startStaticHiss">;
  /** Called once, after the last stage (or the reduced-motion fade) ends. */
  onComplete: () => void;
}

function safeStartHiss(engine: Pick<AudioEngine, "startStaticHiss">): void {
  try {
    engine.startStaticHiss();
  } catch {
    // REQ-5.2: the visual runs regardless of audio.
  }
}

export default function TurnOnSequence({
  audioEngine,
  onComplete,
}: TurnOnSequenceProps) {
  const reduced = useReducedMotionMode();
  const [stageIndex, setStageIndex] = useState(0);
  const [faded, setFaded] = useState(false);

  // Keep the latest callback without restarting the timeline.
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);
  const engineRef = useRef(audioEngine);
  useEffect(() => {
    engineRef.current = audioEngine;
  }, [audioEngine]);

  useEffect(() => {
    // Throws at dev time if the configured timings break the flash budget.
    assertFlashSafety();

    const timers: ReturnType<typeof setTimeout>[] = [];
    const finish = () => {
      markTurnOnPlayed();
      onCompleteRef.current();
    };

    if (reduced) {
      // REQ-3.5: plain fade from black to the Loading_Screen background.
      safeStartHiss(engineRef.current);
      timers.push(setTimeout(() => setFaded(true), 0));
      timers.push(setTimeout(finish, preloaderConfig.reducedMotionFadeMs));
    } else {
      let t = 0;
      STAGE_ORDER.forEach((stage, i) => {
        if (i > 0) timers.push(setTimeout(() => setStageIndex(i), t));
        if (stage === "static") {
          timers.push(setTimeout(() => safeStartHiss(engineRef.current), t));
        }
        t += preloaderConfig.turnOnStagesMs[stage];
      });
      timers.push(setTimeout(finish, t));
    }

    return () => timers.forEach(clearTimeout);
  }, [reduced]);

  const stage: Stage = STAGE_ORDER[stageIndex];
  const ms = preloaderConfig.turnOnStagesMs;

  if (reduced) {
    return (
      <div className="turnon" role="presentation" aria-hidden="true">
        <div className="turnon-screen" />
        <div
          className="turnon-black"
          style={{
            opacity: faded ? 0 : 1,
            transition: `opacity ${preloaderConfig.reducedMotionFadeMs}ms linear`,
          }}
        />
      </div>
    );
  }

  const lineVisible = stage !== "black";
  const expanded = stage === "expand" || stage === "static" || stage === "stabilise";
  const staticOn = stage === "static";
  const stabilised = stage === "stabilise";

  return (
    <div className="turnon" role="presentation" aria-hidden="true">
      {/* Final colour sits underneath and is revealed in the stabilise stage. */}
      <div className="turnon-screen" />
      <div
        className="turnon-black"
        style={{
          opacity: stabilised ? 0 : 1,
          transition: `opacity ${ms.stabilise}ms ease-out`,
        }}
      />
      <div
        className="turnon-beam"
        style={{
          opacity: lineVisible && !stabilised ? 1 : 0,
          transform: `scaleY(${expanded ? 1 : 0.004})`,
          transition: `transform ${ms.expand}ms ease-in, opacity ${ms.stabilise}ms ease-out`,
        }}
      />
      <div
        className="turnon-noise"
        style={{
          opacity: staticOn ? 1 : 0,
          transition: `opacity ${ms.stabilise}ms ease-out`,
        }}
      />
    </div>
  );
}
