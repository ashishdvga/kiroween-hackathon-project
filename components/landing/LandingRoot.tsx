"use client";
/** Client entry: the gate reads sessionStorage, so it is loaded with ssr: false. */
import dynamic from "next/dynamic";

const LandingGate = dynamic(() => import("./LandingGate"), { ssr: false });

export default function LandingRoot() {
  return <LandingGate />;
}
