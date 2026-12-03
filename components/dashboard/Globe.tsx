"use client";
/* eslint-disable react-hooks/immutability -- the render loop updates a mutable control object on purpose (three.js is imperative). */
/**
 * Globe (REQ-8 to REQ-14), react-three-fiber. A flat paper-map sphere that
 * turns slowly on its own, spins when dragged (with inertia), shows one light
 * per place, shows the name on hover (REQ-11) and opens the place overlay on
 * click (REQ-14). During the glitch phase it ignores input and jitters
 * (REQ-13). Pointer and keyboard rotation count toward the 45 degree prompt
 * change (REQ-12).
 */
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { globeConfig } from "@/config/opening.config";
import { clampTilt, latLngToVector, spinDegrees, spinForLongitude } from "@/lib/globeMath";
import type { Place } from "@/lib/places";
import { DARK_MAP, LIGHT_MAP, drawMap, landFromTopology, type LandShapes } from "./globeTexture";

export interface GlobeProps {
  places: Place[];
  /** Pointer, touch and keyboard input is accepted (false during the glitch phase). */
  interactive: boolean;
  /** Positional jitter during the glitch phase (never brightness flicker). */
  glitch: boolean;
  /** Dark palette. */
  dark: boolean;
  /** The operating system asks for reduced motion: no auto rotation, no inertia, no jitter. */
  osReduced: boolean;
  onSelect: (place: Place) => void;
  /** Called once when the visitor has rotated the globe by promptAdvanceDeg. */
  onRotatedEnough: () => void;
}

interface Control {
  spin: number;
  tilt: number;
  vSpin: number;
  vTilt: number;
  dragging: boolean;
  lastX: number;
  lastY: number;
  lastT: number;
  lastInteract: number;
  accumDeg: number;
  advanced: boolean;
}

const POINT_LIGHT = "#b02921";
const POINT_DARK = "#ff9b5e";

function useLand(): LandShapes | null {
  const [land, setLand] = useState<LandShapes | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/data/land-110m.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("land"))))
      .then((t) => {
        if (alive) setLand(landFromTopology(t));
      })
      .catch(() => {
        if (alive) setLand([]);
      });
    return () => {
      alive = false;
    };
  }, []);
  return land;
}

interface SceneProps {
  places: Place[];
  land: LandShapes | null;
  dark: boolean;
  ctl: React.MutableRefObject<Control>;
  flags: React.MutableRefObject<{ interactive: boolean; glitch: boolean; osReduced: boolean }>;
  hoverObj: React.MutableRefObject<THREE.Object3D | null>;
  labelRef: React.RefObject<HTMLDivElement | null>;
  onHover: (p: Place | null) => void;
  onSelect: (p: Place) => void;
  onRotatedEnough: () => void;
}

function Scene({ places, land, dark, ctl, flags, hoverObj, labelRef, onHover, onSelect, onRotatedEnough }: SceneProps) {
  const tiltRef = useRef<THREE.Group>(null);
  const spinRef = useRef<THREE.Group>(null);
  const jitterRef = useRef<THREE.Group>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const jitterAt = useRef(0);

  const textures = useMemo(() => {
    const shapes = land ?? [];
    const make = (pal: typeof LIGHT_MAP) => {
      const t = new THREE.CanvasTexture(drawMap(shapes, pal));
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    };
    return { light: make(LIGHT_MAP), dark: make(DARK_MAP) };
  }, [land]);
  useEffect(() => () => {
    textures.light.dispose();
    textures.dark.dispose();
  }, [textures]);

  const points = useMemo(() => {
    const z = new THREE.Vector3(0, 0, 1);
    return places.map((place) => {
      const v = latLngToVector(place.lat, place.lng, 1);
      const normal = new THREE.Vector3(v.x, v.y, v.z).normalize();
      return {
        place,
        position: normal.clone().multiplyScalar(1.004),
        quaternion: new THREE.Quaternion().setFromUnitVectors(z, normal),
      };
    });
  }, [places]);

  useFrame((_, delta) => {
    const c = ctl.current;
    const f = flags.current;
    const dt = Math.min(delta, 0.05);
    const now = performance.now();

    if (!c.dragging) {
      if (f.osReduced) {
        c.vSpin = 0;
        c.vTilt = 0;
      } else {
        c.spin += c.vSpin * dt;
        c.tilt = clampTilt(c.tilt + c.vTilt * dt, globeConfig.minTilt, globeConfig.maxTilt);
        c.accumDeg += spinDegrees(c.vSpin * dt) + spinDegrees(c.vTilt * dt);
        const k = Math.exp((-dt * 1000) / globeConfig.inertiaMs);
        c.vSpin *= k;
        c.vTilt *= k;
        if (Math.abs(c.vSpin) < 1e-4) c.vSpin = 0;
        if (Math.abs(c.vTilt) < 1e-4) c.vTilt = 0;
      }
      const idle = now - c.lastInteract > globeConfig.idleResumeMs;
      if (!f.osReduced && idle && c.vSpin === 0) c.spin -= globeConfig.autoRotateSpeed * dt;
    }
    if (!c.advanced && c.accumDeg >= globeConfig.promptAdvanceDeg) {
      c.advanced = true;
      onRotatedEnough();
    }

    if (jitterRef.current) {
      if (f.glitch && !f.osReduced) {
        if (now - jitterAt.current > 70) {
          jitterAt.current = now;
          const a = globeConfig.glitchJitter;
          jitterRef.current.position.set((Math.random() - 0.5) * a * 2, (Math.random() - 0.5) * a, 0);
          jitterRef.current.rotation.z = (Math.random() - 0.5) * a;
        }
      } else {
        jitterRef.current.position.set(0, 0, 0);
        jitterRef.current.rotation.z = 0;
      }
    }
    if (tiltRef.current) tiltRef.current.rotation.x = c.tilt;
    if (spinRef.current) spinRef.current.rotation.y = c.spin;

    // Hover label follows its point.
    const label = labelRef.current;
    const obj = hoverObj.current;
    if (label) {
      if (obj && f.interactive) {
        obj.getWorldPosition(tmp);
        const facing = tmp.z / (tmp.length() || 1) > 0.08;
        tmp.project(camera);
        label.style.opacity = facing ? "1" : "0";
        label.dataset.flip = tmp.x > 0.3 ? "1" : "0";
        label.style.transform = `translate(${((tmp.x * 0.5 + 0.5) * size.width).toFixed(1)}px, ${((-tmp.y * 0.5 + 0.5) * size.height).toFixed(1)}px)`;
      } else {
        label.style.opacity = "0";
      }
    }
  });

  const dot = dark ? POINT_DARK : POINT_LIGHT;
  return (
    <group ref={jitterRef}>
      <group ref={tiltRef}>
        <group ref={spinRef}>
          <mesh>
            <sphereGeometry args={[1, 72, 48]} />
            <meshBasicMaterial ref={matRef} map={dark ? textures.dark : textures.light} toneMapped={false} />
          </mesh>
          {points.map(({ place, position, quaternion }) => (
            <group key={place.slug} position={position} quaternion={quaternion}>
              <mesh>
                <circleGeometry args={[0.03, 20]} />
                <meshBasicMaterial color={dot} transparent opacity={0.3} toneMapped={false} depthWrite={false} />
              </mesh>
              <mesh position={[0, 0, 0.001]}>
                <circleGeometry args={[0.0115, 16]} />
                <meshBasicMaterial color={dot} toneMapped={false} />
              </mesh>
              <mesh
                position={[0, 0, 0.002]}
                onPointerOver={(e: ThreeEvent<PointerEvent>) => {
                  if (!flags.current.interactive) return;
                  e.stopPropagation();
                  hoverObj.current = e.object;
                  onHover(place);
                  document.body.style.cursor = "pointer";
                }}
                onPointerOut={() => {
                  hoverObj.current = null;
                  onHover(null);
                  document.body.style.cursor = "";
                }}
                onClick={(e: ThreeEvent<MouseEvent>) => {
                  if (!flags.current.interactive) return;
                  if (e.delta > globeConfig.clickSlopPx) return;
                  e.stopPropagation();
                  onSelect(place);
                }}
              >
                <circleGeometry args={[0.04, 12]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              </mesh>
            </group>
          ))}
        </group>
      </group>
    </group>
  );
}

export default function Globe({ places, interactive, glitch, dark, osReduced, onSelect, onRotatedEnough }: GlobeProps) {
  const land = useLand();
  const [hovered, setHovered] = useState<Place | null>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const hoverObj = useRef<THREE.Object3D | null>(null);
  const flags = useRef({ interactive, glitch, osReduced });
  const onRotatedRef = useRef(onRotatedEnough);
  const ctl = useRef<Control>({
    spin: spinForLongitude(globeConfig.startLongitudeDeg),
    tilt: globeConfig.baseTilt,
    vSpin: 0,
    vTilt: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    lastT: 0,
    lastInteract: -1e9,
    accumDeg: 0,
    advanced: false,
  });

  useEffect(() => {
    flags.current = { interactive, glitch, osReduced };
    onRotatedRef.current = onRotatedEnough;
    if (!interactive) {
      ctl.current.dragging = false;
      ctl.current.vSpin = 0;
      ctl.current.vTilt = 0;
      hoverObj.current = null;
    }
  }, [interactive, glitch, osReduced, onRotatedEnough]);

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!flags.current.interactive) return;
    const c = ctl.current;
    c.dragging = true;
    c.lastX = e.clientX;
    c.lastY = e.clientY;
    c.lastT = performance.now();
    c.lastInteract = c.lastT;
    c.vSpin = 0;
    c.vTilt = 0;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Not every browser allows capture here.
    }
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const c = ctl.current;
    if (!c.dragging || !flags.current.interactive) return;
    const now = performance.now();
    const dx = e.clientX - c.lastX;
    const dy = e.clientY - c.lastY;
    const dSpin = dx * globeConfig.dragSensitivity;
    const dTilt = dy * globeConfig.dragSensitivity;
    c.spin += dSpin;
    c.tilt = clampTilt(c.tilt + dTilt, globeConfig.minTilt, globeConfig.maxTilt);
    c.accumDeg += spinDegrees(dSpin) + spinDegrees(dTilt);
    const dt = Math.max(1, now - c.lastT) / 1000;
    c.vSpin = c.vSpin * 0.6 + (dSpin / dt) * 0.4;
    c.vTilt = c.vTilt * 0.6 + (dTilt / dt) * 0.4;
    c.lastX = e.clientX;
    c.lastY = e.clientY;
    c.lastT = now;
    c.lastInteract = now;
  };
  const up = () => {
    const c = ctl.current;
    if (!c.dragging) return;
    c.dragging = false;
    c.lastInteract = performance.now();
    if (performance.now() - c.lastT > 90) {
      c.vSpin = 0;
      c.vTilt = 0;
    }
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!flags.current.interactive) return;
    const step = (10 * Math.PI) / 180;
    const c = ctl.current;
    let handled = true;
    if (e.key === "ArrowLeft") c.spin -= step;
    else if (e.key === "ArrowRight") c.spin += step;
    else if (e.key === "ArrowUp") c.tilt = clampTilt(c.tilt + step, globeConfig.minTilt, globeConfig.maxTilt);
    else if (e.key === "ArrowDown") c.tilt = clampTilt(c.tilt - step, globeConfig.minTilt, globeConfig.maxTilt);
    else handled = false;
    if (handled) {
      e.preventDefault();
      c.accumDeg += 10;
      c.lastInteract = performance.now();
    }
  };

  return (
    <div
      className="globe-surface"
      role="application"
      aria-label="Globe of haunted places. Drag or use the arrow keys to rotate."
      tabIndex={0}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={key}
    >
      <div className="globe-rim" aria-hidden="true" />
      <Canvas
        flat
        dpr={[1, 2]}
        camera={{ position: [0, 0, globeConfig.cameraZ], fov: 30, near: 0.1, far: 20 }}
        gl={{ antialias: true, alpha: true }}
        style={{ position: "absolute", inset: 0 }}
      >
        <Scene
          places={places}
          land={land}
          dark={dark}
          ctl={ctl}
          flags={flags}
          hoverObj={hoverObj}
          labelRef={labelRef}
          onHover={setHovered}
          onSelect={onSelect}
          onRotatedEnough={() => onRotatedRef.current()}
        />
      </Canvas>
      <div ref={labelRef} className="globe-hover" aria-hidden="true" style={{ opacity: 0 }}>
        <span className="globe-hover-ring" />
        <svg className="globe-hover-leader" width="23" height="25" viewBox="0 0 23 25">
          <path d="M0 25 L23 0" fill="none" stroke="currentColor" strokeWidth="0.75" />
        </svg>
        <span className="globe-hover-label">
          {hovered ? `${hovered.name} · ${hovered.country}`.toUpperCase() : ""}
        </span>
      </div>
      <ul className="sr-only">
        {places.map((p) => (
          <li key={p.slug}>
            <button type="button" disabled={!interactive} onClick={() => onSelect(p)}>
              {p.name}, {p.country}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}