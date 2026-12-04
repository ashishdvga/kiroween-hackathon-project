/** Pure globe geometry. Matches three.js SphereGeometry texture mapping. */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Position on a sphere of radius r for a latitude and longitude in degrees. */
export function latLngToVector(latDeg: number, lngDeg: number, r = 1): Vec3 {
  const phi = ((90 - latDeg) * Math.PI) / 180;
  const theta = ((lngDeg + 180) * Math.PI) / 180;
  return {
    x: -r * Math.sin(phi) * Math.cos(theta),
    y: r * Math.cos(phi),
    z: r * Math.sin(phi) * Math.sin(theta),
  };
}

/** Inverse of latLngToVector for a point on the sphere. */
export function vectorToLatLng(v: Vec3): { lat: number; lng: number } {
  const r = Math.hypot(v.x, v.y, v.z) || 1;
  const lat = 90 - (Math.acos(Math.max(-1, Math.min(1, v.y / r))) * 180) / Math.PI;
  let lng = (Math.atan2(v.z, -v.x) * 180) / Math.PI - 180;
  while (lng < -180) lng += 360;
  while (lng > 180) lng -= 360;
  return { lat, lng };
}

/** Spin (rotation about the polar axis) that brings a longitude in front of the viewer. */
export function spinForLongitude(lngDeg: number): number {
  return (-(lngDeg + 90) * Math.PI) / 180;
}

/** Longitude that faces the viewer for a given spin. */
export function longitudeForSpin(spin: number): number {
  let lng = (-spin * 180) / Math.PI - 90;
  while (lng < -180) lng += 360;
  while (lng > 180) lng -= 360;
  return lng;
}

/** True when a surface normal faces a viewer looking along -z (front side). */
export function isFrontFacing(normalZ: number, threshold = 0.08): boolean {
  return normalZ > threshold;
}

/** Clamp a vertical tilt into [min, max]. */
export function clampTilt(tilt: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, tilt));
}

/** Degrees of rotation for a spin change in radians (always non-negative). */
export function spinDegrees(deltaRad: number): number {
  return Math.abs((deltaRad * 180) / Math.PI);
}

/**
 * Clamp a camera-distance zoom change into [min, max] (REQ-109.4). Mirrors
 * clampTilt's shape exactly: a pure, state-free function of its arguments,
 * with no dependency on React, three.js or any ref.
 */
export function clampZoom(current: number, deltaCameraZ: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, current + deltaCameraZ));
}

/**
 * Picks the Min_Zoom camera distance for a viewport width, matching the same
 * tablet (959px) and mobile (519px) breakpoints app/dashboard.css already
 * uses, so the globe's rest distance and the CSS layout never disagree
 * about which breakpoint is active. Pure function of its arguments; the
 * caller supplies window.innerWidth.
 */
export function cameraZForWidth(
  widthPx: number,
  cameraZ: number,
  cameraZTablet: number,
  cameraZMobile: number,
): number {
  if (widthPx <= 519) return cameraZMobile;
  if (widthPx <= 959) return cameraZTablet;
  return cameraZ;
}
