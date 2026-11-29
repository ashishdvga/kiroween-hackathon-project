"use client";

/**
 * CTA: native <button> so mouse, touch and keyboard (Enter/Space) work with no
 * extra code. Label comes from content/settings.json. Focus moves to it on
 * mount. The visible :focus-visible outline is defined once in globals.css.
 * Hit target is at least 44 x 44 CSS px.
 *
 * The click handler calls audio.unlock() synchronously first, so the
 * AudioContext is created or resumed inside the user gesture, then calls
 * onActivate (the Preloader dispatches CTA_ACTIVATED).
 *
 * REQ-4.3 (label from settings), 4.4 (mouse/touch/keyboard), 4.5 (focus
 * outline), 4.7 (focus on mount), 5.3 and 7.5 (unlock in the handler),
 * 7.2 (44 x 44 target), 35.3 (reduced-motion entrance).
 */

import { useEffect, useRef, useState } from "react";
import { preloaderConfig } from "@/config/opening.config";
import settings from "@/content/settings.json";
import type { AudioEngine } from "@/lib/audioEngine";
import { getMotionVariant, useReducedMotionMode } from "@/lib/reducedMotion";

export interface CtaProps {
  /** Only unlock() is used. */
  audio: Pick<AudioEngine, "unlock">;
  /** Called after unlock(). The Preloader dispatches CTA_ACTIVATED here. */
  onActivate: () => void;
}

export default function Cta({ audio, onActivate }: CtaProps) {
  const reduced = useReducedMotionMode();
  const variant = getMotionVariant("ctaReady", reduced);
  const ref = useRef<HTMLButtonElement>(null);
  const [shown, setShown] = useState(false);

  // REQ-4.7: focus on mount.
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);

  // Start the entrance on the next tick so the transition has a start state.
  useEffect(() => {
    const t = setTimeout(() => setShown(true), 0);
    return () => clearTimeout(t);
  }, []);

  const handleClick = () => {
    // REQ-5.3, 7.5: unlock first, synchronously, inside the gesture.
    void audio.unlock();
    onActivate();
  };

  const durationMs =
    variant.kind === "fade"
      ? variant.durationMs
      : variant.kind === "full"
        ? preloaderConfig.ctaEntranceMs
        : 0;
  const rise = variant.kind === "full" && !shown ? "translateY(8px)" : "none";

  return (
    <button
      ref={ref}
      type="button"
      onClick={handleClick}
      data-motion={variant.kind}
      className="cta min-h-[44px] min-w-[44px] cursor-pointer border-2 border-current bg-transparent px-6 py-3 text-lg uppercase tracking-widest"
      style={{
        color: "var(--fg)",
        opacity: variant.kind === "none" || shown ? 1 : 0,
        transform: rise,
        transition:
          durationMs > 0
            ? `opacity ${durationMs}ms linear, transform ${durationMs}ms ease-out`
            : "none",
      }}
    >
      {settings.cta.label}
    </button>
  );
}
