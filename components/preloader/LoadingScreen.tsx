"use client";
/**
 * Loading_Screen from the Figma "preloader" frames: a red CRT texture, the
 * counter (VCR OSD Mono, 150 px, 90 px on mobile) and one subtitle that
 * changes every messageRotationIntervalMs. The background is steady and is
 * never animated. Text and timings come from preloaderConfig.
 *
 * REQ-2.1, 2.3 (progress 0-100), 2.4 (tabular figures), 2.5 (steady
 * background), 6.2 (progress shown as given), L.1, L.3, L.4 (subtitle swaps
 * without a transition).
 */
import { useEffect, useState } from "react";
import { preloaderConfig } from "@/config/opening.config";
import { currentMessageIndex } from "@/lib/messageRotation";
import { useReducedMotionMode } from "@/lib/reducedMotion";
import CrtBackground from "./CrtBackground";

export interface LoadingScreenProps {
  /** Progress_Value, 0-100. Clamped for display only. */
  progress: number;
}

function displayProgress(progress: number): number {
  if (!Number.isFinite(progress)) return 0;
  return Math.min(100, Math.max(0, Math.round(progress)));
}

export default function LoadingScreen({ progress }: LoadingScreenProps) {
  const reduced = useReducedMotionMode();
  const { rotatingMessages, messageRotationIntervalMs } = preloaderConfig;
  const [elapsedMs, setElapsedMs] = useState(0);

  // Advance to each rotation boundary. Only the text changes.
  useEffect(() => {
    if (rotatingMessages.length < 2) return;
    const start = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const elapsed = Date.now() - start;
      const wait = messageRotationIntervalMs - (elapsed % messageRotationIntervalMs);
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
      className="preloader preloader-screen"
      data-reduced-motion={reduced ? "true" : "false"}
    >
      <CrtBackground />
      <div className="preloader-column">
        <p
          className="preloader-counter tabular"
          role="progressbar"
          aria-label="Loading"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={value}
        >
          {value}%
        </p>
        <p className="preloader-subtitle">{rotatingMessages[index]}</p>
      </div>
    </div>
  );
}