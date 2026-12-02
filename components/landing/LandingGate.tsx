"use client";
/**
 * Mount gate: landing first, preloader after the click. A same-Visit reload
 * after CTA activation skips the landing and goes to the dashboard (REQ-3.7);
 * a reload before it shows the landing again, because sound needs a fresh
 * click.
 *
 * The click creates and unlocks the shared audio engine synchronously and
 * shows a white noise transition (GIF and sound) in the same update, then the
 * preloader (REQ-52). With reduced motion the cut is instant. The preloader chunk and the opening assets are fetched
 * while the visitor looks at the room (REQ-54).
 */
import { useCallback, useEffect, useState } from "react";
import { landingTransitionConfig } from "@/config/opening.config";
import { getSharedAudioEngine } from "@/lib/audioEngine";
import { useReducedMotionMode } from "@/lib/reducedMotion";
import { startDashboardLoad } from "@/lib/dashboardLoad";
import { hasActivatedCta } from "@/lib/visitStorage";
import PreloaderRoot from "@/components/preloader/PreloaderRoot";
import Landing from "./Landing";

type Screen = "landing" | "transition" | "preloader";

export default function LandingGate() {
  const [screen, setScreen] = useState<Screen>(() =>
    hasActivatedCta() ? "preloader" : "landing",
  );

  const reduced = useReducedMotionMode();

  useEffect(() => {
    if (screen !== "landing") return;
    const root = document.documentElement;
    for (const cls of Array.from(root.classList)) {
      if (cls.startsWith("phase-")) root.classList.remove(cls);
    }
    root.classList.add("phase-landing");
    // Everything the Loading_Screen needs is fetched while the visitor looks
    // at the room, so the cut to it is instant and has no loading gap.
    void startDashboardLoad();
    const bg = new Image();
    bg.src = "/images/preloader-bg.jpg";
    void document.fonts?.load('150px "VCR OSD Mono"').catch(() => {});
    // The white noise GIF is decoded before the click, so it shows at once.
    const noise = new Image();
    noise.src = landingTransitionConfig.imageSrc;
  }, [screen]);

  const handleActivate = useCallback(() => {
    const audio = getSharedAudioEngine();
    void audio.unlock();
    if (reduced) {
      // Reduced motion / Calm mode: no noise, an instant cut.
      setScreen("preloader");
      return;
    }
    audio.playLayer("whiteNoise");
    setScreen("transition");
  }, [reduced]);

  // After the white noise, the Loading_Screen appears.
  useEffect(() => {
    if (screen !== "transition") return;
    const id = setTimeout(() => {
      getSharedAudioEngine().stopLayer("whiteNoise");
      setScreen("preloader");
    }, landingTransitionConfig.durationMs);
    return () => clearTimeout(id);
  }, [screen]);

  if (screen === "preloader") return <PreloaderRoot />;
  if (screen === "transition") {
    return (
      <div className="landing-transition" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={landingTransitionConfig.imageSrc}
          alt=""
          decoding="sync"
          draggable={false}
        />
      </div>
    );
  }
  return <Landing onActivate={handleActivate} />;
}
