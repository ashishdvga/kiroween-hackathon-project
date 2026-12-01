"use client";
/**
 * TV room landing page (REQ-49 to REQ-55), built from the Figma "Landing"
 * section. The looping GIF is the room scene. The prompt is a beacon
 * ring on the TV's power button. On hover or keyboard focus (devices that
 * hover) a "TURN SYSTEM ON" pill appears; on touch devices it is always shown.
 *
 * No sound plays until the prompt is activated (REQ-49). The activation
 * handler calls onActivate synchronously, so the engine unlock happens inside
 * the user gesture (REQ-52).
 */
import { useEffect, useRef, useState } from "react";
import { DM_Sans } from "next/font/google";
import settings from "@/content/settings.json";
import { useReducedMotionMode } from "@/lib/reducedMotion";

const dmSans = DM_Sans({ subsets: ["latin"], weight: "400", display: "swap" });

export interface LandingProps {
  /** Called synchronously inside the click, tap, Enter or Space gesture. */
  onActivate: () => void;
}

/** Pointer-hand icon (Lucide "pointer", ISC licence). Matches the Figma pill. */
function HandIcon() {
  return (
    <svg className="landing-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 14a8 8 0 0 1-8 8" />
      <path d="M18 11v-1a2 2 0 0 0-2-2a2 2 0 0 0-2 2" />
      <path d="M14 10V9a2 2 0 0 0-2-2a2 2 0 0 0-2 2v1" />
      <path d="M10 9.5V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v10" />
      <path d="M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
    </svg>
  );
}

export default function Landing({ onActivate }: LandingProps) {
  const reduced = useReducedMotionMode();
  const sceneRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const stillRef = useRef<HTMLCanvasElement>(null);

  // Reduced motion / Calm mode: a GIF cannot be paused, so swap in a still
  // copy of the frame that is showing when the preference is read.
  const [stillReady, setStillReady] = useState(false);
  useEffect(() => {
    const img = imgRef.current;
    const canvas = stillRef.current;
    if (!reduced || !img || !canvas) {
      setStillReady(false);
      return;
    }
    const draw = () => {
      try {
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext("2d")?.drawImage(img, 0, 0);
        setStillReady(true);
      } catch {
        setStillReady(false);
      }
    };
    if (img.complete && img.naturalWidth > 0) draw();
    else img.addEventListener("load", draw, { once: true });
    return () => img.removeEventListener("load", draw);
  }, [reduced]);

  // REQ-51 (lean): small cursor shift on desktop only. Stops under reduced motion.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || reduced) return;
    if (!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const x = (e.clientX / window.innerWidth - 0.5) * 2;
        const y = (e.clientY / window.innerHeight - 0.5) * 2;
        scene.style.setProperty("--shift-x", `${(-x * 10).toFixed(1)}px`);
        scene.style.setProperty("--shift-y", `${(-y * 6).toFixed(1)}px`);
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, [reduced]);

  const { landing } = settings;

  return (
    <main className={`landing-root ${dmSans.className}`}>
      <div ref={sceneRef} className={"landing-scene"}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imgRef}
          className={"landing-video"}
          src={landing.imageSrc}
          alt=""
          aria-hidden="true"
          loading="eager"
          decoding="sync"
          fetchPriority="high"
          draggable={false}
          style={stillReady ? { visibility: "hidden" } : undefined}
        />
        <canvas
          ref={stillRef}
          className={"landing-still"}
          aria-hidden="true"
          hidden={!stillReady}
        />
        <button
          type="button"
          className={"landing-prompt"}
          aria-label={landing.promptAriaLabel}
          onClick={onActivate}
        >
          <span className={"landing-pill"} aria-hidden="true">
            <span className={"landing-pillText"}>{landing.promptLabel}</span>
            <HandIcon />
          </span>
          <span className={"landing-dot"} aria-hidden="true" />
        </button>
      </div>
    </main>
  );
}
