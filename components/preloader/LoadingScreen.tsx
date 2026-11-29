"use client";

/**
 * Steady red Loading_Screen: Progress_Value, one rotating advice message and
 * the fixed content-warning line. Text and timings come from preloaderConfig.
 * The background is the --preloader-bg token and is never animated.
 *
 * REQ-2.1 / 2.3 (progress shown, 0-100), 2.4 (tabular figures),
 * 2.5 (steady background), 2.6 (contrast, via tokens), 6.2 (progress is
 * rendered as given, so it stays at the value reached when the timeout fires),
 * L.1 - L.4 (rotating message, fixed warning, swap without transition when
 * reduced).
 */

import { useEffect, useState } from "react";
import { preloaderConfig } from "@/config/opening.config";
import { currentMessageIndex } from "@/lib/messageRotation";
import { useReducedMotionMode } from "@/lib/reducedMotion";

export interface LoadingScreenProps {
  /** Progress_Value from the loader, 0-100. Rendered as-is (clamped for display only). */
  progress: number;
}

function displayProgress(progress: number): number {
  if (!Number.isFinite(progress)) return 0;
  return Math.min(100, Math.max(0, Math.round(progress)));
}

export default function LoadingScreen({ progress }: LoadingScreenProps) {
  const reduced = useReducedMotionMode();
  const { rotatingMessages, messageRotationIntervalMs, fixedWarningMessage } =
    preloaderConfig;
  const [elapsedMs, setElapsedMs] = useState(0);

  // Advance elapsed time to each rotation boundary. Only the text changes, so
  // the same schedule serves normal and reduced motion (REQ-L.4: no transition).
  useEffect(() => {
    if (rotatingMessages.length < 2) return;
    const start = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const elapsed = Date.now() - start;
      const wait =
        messageRotationIntervalMs - (elapsed % messageRotationIntervalMs);
      timer = setTimeout(() => {
        setElapsedMs(Date.now() - start);
        schedule();
      }, wait);
    };
    schedule();
    return () => clearTimeout(timer);
  }, [rotatingMessages.length, messageRotationIntervalMs]);

  const index = currentMessageIndex(
    elapsedMs,
    messageRotationIntervalMs,
    rotatingMessages.length,
  );
  const value = displayProgress(progress);

  return (
    <div
      className="preloader flex min-h-screen min-w-[320px] flex-col items-center justify-center gap-8 px-6 text-center"
      data-reduced-motion={reduced ? "true" : "false"}
    >
      <p className="tabular text-6xl" aria-label={`Loading ${value} percent`}>
        <span aria-hidden="true">{value}%</span>
      </p>
      <p key={index} className="max-w-md text-lg">
        {rotatingMessages[index]}
      </p>
      <p className="max-w-md text-sm">{fixedWarningMessage}</p>
    </div>
  );
}
