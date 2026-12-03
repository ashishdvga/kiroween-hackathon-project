"use client";
/** The globe loads on its own so three.js stays out of the opening bundle. */
import dynamic from "next/dynamic";
import type { GlobeProps } from "./Globe";

const Globe = dynamic(() => import("./Globe"), { ssr: false });

export default function GlobeRoot(props: GlobeProps) {
  return <Globe {...props} />;
}