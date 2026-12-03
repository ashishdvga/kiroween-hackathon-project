"use client";
import { useScrambled } from "./hooks";

/** Shows scrambled characters while `active` (glitch phase), and the true text for assistive technology. */
export default function ScrambleText({ text, active }: { text: string; active: boolean }) {
  const shown = useScrambled(text, active);
  if (!active) return <>{text}</>;
  return (
    <>
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{text}</span>
    </>
  );
}