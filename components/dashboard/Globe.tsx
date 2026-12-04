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
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import { globeConfig } from "@/config/opening.config";
import { cameraZForWidth, clampTilt, clampZoom, latLngToVector, spinDegrees, spinForLongitude } from "@/lib/globeMath";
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

/**
 * Imperative zoom controls (REQ-109.3), exposed via ref so the Zoom_In/Zoom_Out
 * buttons in the Hud can reach into the globe without owning its internal
 * Control ref. zoomIn/zoomOut are no-ops while not interactive, same as every
 * other input path.
 */
export interface GlobeHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  /** Current zoom (camera distance). Read once per render tick by the caller; not reactive. */
  getZoom: () => number;
  /** Current Min_Zoom bound (desktop/tablet/mobile responsive rest distance). Read once per render tick; not reactive. */
  getRestCameraZ: () => number;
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
  /** Camera distance (REQ-109): clamped to [globeConfig.minCameraZ, globeConfig.cameraZ]. */
  zoom: number;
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
  /** Responsive Min_Zoom (tablet/mobile sit further back than desktop); see Globe's restCameraZRef. */
  restCameraZRef: React.MutableRefObject<number>;
  onHover: (p: Place | null) => void;
  onSelect: (p: Place) => void;
  onRotatedEnough: () => void;
}

function Scene({ places, land, dark, ctl, flags, hoverObj, labelRef, restCameraZRef, onHover, onSelect, onRotatedEnough }: SceneProps) {
  const tiltRef = useRef<THREE.Group>(null);
  const spinRef = useRef<THREE.Group>(null);
  const jitterRef = useRef<THREE.Group>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const jitterAt = useRef(0);
  // REQ-109: dot groups scale inversely with zoom so a closer camera does not
  // make each dot cover more of the screen - the opposite of what zooming in is
  // for (separating a dense cluster). Keyed by slug, set via each group's ref callback.
  const pointGroups = useRef<Map<string, THREE.Group>>(new Map());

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
    // REQ-109: camera distance follows zoom directly, no easing (reduced motion
    // needs no special case here, same as tilt/spin themselves have none).
    if (camera.position.z !== c.zoom) camera.position.z = c.zoom;

    // REQ-109: dots shrink as the camera gets closer, so zooming in actually
    // separates a dense cluster instead of each dot simply covering more of the
    // screen. Scale is 1 at the default distance (the responsive restCameraZ,
    // not the desktop-only globeConfig.cameraZ) and falls linearly to
    // minCameraZ/restCameraZ at the closest zoom, matching the camera-distance ratio.
    const dotScale = c.zoom / restCameraZRef.current;
    for (const group of pointGroups.current.values()) group.scale.setScalar(dotScale);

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
            <group
              key={place.slug}
              position={position}
              quaternion={quaternion}
              ref={(obj) => {
                if (obj) pointGroups.current.set(place.slug, obj);
                else pointGroups.current.delete(place.slug);
              }}
            >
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

const Globe = forwardRef<GlobeHandle, GlobeProps>(function Globe({ places, interactive, glitch, dark, osReduced, onSelect, onRotatedEnough }, ref) {
  const land = useLand();
  const [hovered, setHovered] = useState<Place | null>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const hoverObj = useRef<THREE.Object3D | null>(null);
  const flags = useRef({ interactive, glitch, osReduced });
  const onRotatedRef = useRef(onRotatedEnough);
  // REQ-109 / tablet+mobile sizing: Min_Zoom (the camera's rest distance,
  // also the zoomed-out bound) is further back on the tablet (959px) and
  // mobile (519px) breakpoints than on desktop, so the globe sits a bit
  // smaller on a narrower screen - matching app/dashboard.css's own
  // breakpoints via cameraZForWidth() rather than a second, independent
  // set of widths. A ref (not React state): read once for the initial
  // camera/zoom value and kept current on resize for restCameraZ() to use
  // as the clamp's max bound, since Control itself is already an
  // imperative, per-frame-driven ref, not React state.
  const restCameraZRef = useRef(
    typeof window === "undefined"
      ? globeConfig.cameraZ
      : cameraZForWidth(window.innerWidth, globeConfig.cameraZ, globeConfig.cameraZTablet, globeConfig.cameraZMobile),
  );
  useEffect(() => {
    const onResize = () => {
      restCameraZRef.current = cameraZForWidth(
        window.innerWidth,
        globeConfig.cameraZ,
        globeConfig.cameraZTablet,
        globeConfig.cameraZMobile,
      );
    };
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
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
    zoom: restCameraZRef.current,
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

  const dragHandlers = useRef<{ move: (e: PointerEvent) => void; end: (e: PointerEvent) => void } | null>(null);
  // REQ-109.2: tracks up to two active pointers (by pointerId) for pinch-to-zoom,
  // alongside the existing single-pointer drag. Drag keeps using lastX/lastY on
  // Control; this map only exists to compute the inter-pointer distance for pinch.
  const activePointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchLastDist = useRef<number | null>(null);

  const detachDragListeners = () => {
    if (!dragHandlers.current) return;
    window.removeEventListener("pointermove", dragHandlers.current.move);
    window.removeEventListener("pointerup", dragHandlers.current.end);
    window.removeEventListener("pointercancel", dragHandlers.current.end);
    dragHandlers.current = null;
    activePointers.current.clear();
    pinchLastDist.current = null;
  };

  // Unmount safety net: drop any still-attached window listeners so a drag in progress
  // cannot keep calling into an unmounted component's refs.
  useEffect(() => {
    return () => detachDragListeners();
  }, []);

  const zoomBy = (delta: number) => {
    if (!flags.current.interactive) return;
    const c = ctl.current;
    c.zoom = clampZoom(c.zoom, delta, globeConfig.minCameraZ, restCameraZRef.current);
    c.lastInteract = performance.now();
  };

  useImperativeHandle(
    ref,
    () => ({
      zoomIn: () => zoomBy(-globeConfig.zoomButtonStep),
      zoomOut: () => zoomBy(globeConfig.zoomButtonStep),
      getZoom: () => ctl.current.zoom,
      getRestCameraZ: () => restCameraZRef.current,
    }),
    [],
  );

  const wheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (!flags.current.interactive) return;
    // Page never scrolls from a wheel-over-globe gesture (REQ-109.1).
    e.preventDefault();
    const direction = e.deltaY > 0 ? 1 : e.deltaY < 0 ? -1 : 0;
    if (direction === 0) return;
    zoomBy(direction * globeConfig.zoomWheelStep);
  };

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!flags.current.interactive) return;
    const c = ctl.current;
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    c.dragging = true;
    c.lastX = e.clientX;
    c.lastY = e.clientY;
    c.lastT = performance.now();
    c.lastInteract = c.lastT;
    c.vSpin = 0;
    c.vTilt = 0;

    const move = (ev: PointerEvent) => {
      if (!flags.current.interactive) return;
      const pointers = activePointers.current;
      if (pointers.has(ev.pointerId)) pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

      // REQ-109.2: two active pointers pinching is zoom, not drag.
      if (pointers.size >= 2) {
        const [p1, p2] = Array.from(pointers.values());
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        if (pinchLastDist.current !== null) {
          // Spreading fingers apart (dist increasing) zooms in, i.e. camera
          // distance decreases - the opposite sign from the raw distance
          // delta - matching the wheel convention above and standard
          // pinch-to-zoom semantics on mobile/tablet (REQ-109.2).
          zoomBy(-(dist - pinchLastDist.current) * globeConfig.zoomPinchSensitivity);
        }
        pinchLastDist.current = dist;
        return;
      }
      pinchLastDist.current = null;

      if (!c.dragging) return;
      const now = performance.now();
      const dx = ev.clientX - c.lastX;
      const dy = ev.clientY - c.lastY;
      const dSpin = dx * globeConfig.dragSensitivity;
      const dTilt = dy * globeConfig.dragSensitivity;
      c.spin += dSpin;
      c.tilt = clampTilt(c.tilt + dTilt, globeConfig.minTilt, globeConfig.maxTilt);
      c.accumDeg += spinDegrees(dSpin) + spinDegrees(dTilt);
      const dt = Math.max(1, now - c.lastT) / 1000;
      c.vSpin = c.vSpin * 0.6 + (dSpin / dt) * 0.4;
      c.vTilt = c.vTilt * 0.6 + (dTilt / dt) * 0.4;
      c.lastX = ev.clientX;
      c.lastY = ev.clientY;
      c.lastT = now;
      c.lastInteract = now;
    };
    const end = (ev: PointerEvent) => {
      activePointers.current.delete(ev.pointerId);
      if (activePointers.current.size < 2) pinchLastDist.current = null;
      // A second pointer lifting mid-pinch falls back to ordinary one-finger drag
      // using whichever pointer remains, rather than ending the gesture outright.
      if (activePointers.current.size >= 1) {
        const remaining = Array.from(activePointers.current.values())[0];
        c.lastX = remaining.x;
        c.lastY = remaining.y;
        c.lastT = performance.now();
        return;
      }
      if (!c.dragging) return;
      c.dragging = false;
      c.lastInteract = performance.now();
      if (performance.now() - c.lastT > 90) {
        c.vSpin = 0;
        c.vTilt = 0;
      }
      detachDragListeners();
    };

    // No setPointerCapture on this div: capturing would steal every subsequent pointer
    // event (including the native click) away from the <canvas> underneath, so the
    // three.js dot mesh would never receive onClick. Window listeners give the same
    // "keep dragging outside the element" behaviour without that side effect.
    if (!dragHandlers.current) {
      dragHandlers.current = { move, end };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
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
      onWheel={wheel}
      onKeyDown={key}
    >
      <Canvas
        flat
        dpr={[1, 2]}
        camera={{ position: [0, 0, restCameraZRef.current], fov: 30, near: 0.1, far: 20 }}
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
          restCameraZRef={restCameraZRef}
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
});

export default Globe;
