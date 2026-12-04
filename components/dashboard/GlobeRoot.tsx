"use client";
/** The globe loads on its own so three.js stays out of the opening bundle. */
import dynamic from "next/dynamic";
import { forwardRef } from "react";
import type { GlobeHandle, GlobeProps } from "./Globe";

const Globe = dynamic(() => import("./Globe"), { ssr: false });

const GlobeRoot = forwardRef<GlobeHandle, GlobeProps>(function GlobeRoot(props, ref) {
  return <Globe {...props} ref={ref} />;
});

export default GlobeRoot;