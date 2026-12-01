"use client";
/**
 * Mount gate: landing first, preloader after the click. A same-Visit reload
 * after CTA activation skips the landing and goes to the dashboard (REQ-3.7);
 * a reload before it shows the landing again, because sound needs a fresh
 * click.
 *
 * The click creates and unlocks the shared audio engine synchronously and
 * swaps to the preloader in the same update, so the cut is immediate and has
 * no fade (REQ-52). The preloader chunk and the opening assets are fetched
 * while the visitor looks at the room (REQ-54).
 */
import { useCallback, useEffect, useState } from "react";
import { getSharedAudioEngine } from "@/lib/audioEngine";
import { startDashboardLoad } from "@/lib/dashboardLoad";
import { hasActivatedCta } from "@/lib/visitStorage";
import PreloaderRoot from "@/components/preloader/PreloaderRoot";
import Landing from "./Landing";

type Screen = "landing" | "preloader";

export default function LandingGate() {
  const [screen, setScreen] = useState<Screen>(() =>
    hasActivatedCta() ? "preloader" : "landing",
  );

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
  }, [screen]);

  const handleActivate = useCallback(() => {
    void getSharedAudioEngine().unlock();
    setScreen("preloader");
  }, []);

  if (screen === "preloader") return <PreloaderRoot />;
  return <Landing onActivate={handleActivate} />;
}
