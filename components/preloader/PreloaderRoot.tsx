"use client";

/**
 * Client entry for the opening. It is only rendered by LandingGate, which is
 * itself client-only (ssr: false), so Preloader can read sessionStorage in its
 * state initializers. Preloader is imported statically, so the cut from the
 * landing page to the Loading_Screen has no loading gap.
 *
 * The phase class lives on <html>, so a phase change is one class change
 * (REQ-34.4) and the page background follows the palette. The Preloader owns
 * the phase machine and hands off to DashboardShell on ACTIVATE_CTA (REQ-4.6).
 *
 * REQ-1.4, 3.7, 4.6, 7.1, 34.4.
 */

import { useCallback } from "react";
import { phaseClassName, type Phase } from "@/lib/phaseMachine";

import Preloader from "./Preloader";

const PHASE_CLASS_PREFIX = "phase-";

export default function PreloaderRoot() {
  const handlePhaseChange = useCallback((phase: Phase) => {
    const root = document.documentElement;
    for (const cls of Array.from(root.classList)) {
      if (cls.startsWith(PHASE_CLASS_PREFIX)) root.classList.remove(cls);
    }
    root.classList.add(phaseClassName(phase));
  }, []);

  return <Preloader onPhaseChange={handlePhaseChange} />;
}
