/**
 * Flat paper-map texture for the globe, drawn once per palette from the
 * Natural Earth 110m land outline (public/data/land-110m.json, public domain,
 * via the world-atlas package). Equirectangular, so it maps onto a
 * three.js SphereGeometry.
 */
import { feature } from "topojson-client";
import { globeConfig } from "@/config/opening.config";

export interface MapPalette {
  sea: string;
  land: string;
  coast: string;
  grid: string;
}

export const LIGHT_MAP: MapPalette = {
  sea: "#dfd2b0",
  land: "#cdbf98",
  coast: "#a89a72",
  grid: "rgba(150,135,95,0.38)",
};

export const DARK_MAP: MapPalette = {
  sea: "#261b1a",
  land: "#44302e",
  coast: "#6b4a47",
  grid: "rgba(139,97,93,0.38)",
};

type Ring = number[][];
interface Geometry {
  type: string;
  coordinates: unknown;
}
export type LandShapes = Geometry[];

/** Converts the topology into plain polygon geometries. */
export function landFromTopology(topology: unknown): LandShapes {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const t = topology as any;
    const fc = feature(t, t.objects.land) as unknown as {
      type: string;
      features?: { geometry: Geometry }[];
      geometry?: Geometry;
    };
    if (fc.type === "FeatureCollection") return (fc.features ?? []).map((f) => f.geometry);
    return fc.geometry ? [fc.geometry] : [];
  } catch {
    return [];
  }
}

function polygons(g: Geometry): Ring[][] {
  if (g.type === "Polygon") return [g.coordinates as Ring[]];
  if (g.type === "MultiPolygon") return g.coordinates as Ring[][];
  return [];
}

export function drawMap(land: LandShapes, pal: MapPalette): HTMLCanvasElement {
  const { width: W, height: H } = globeConfig.texture;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const x = (lng: number) => ((lng + 180) / 360) * W;
  const y = (lat: number) => ((90 - lat) / 180) * H;

  ctx.fillStyle = pal.sea;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = pal.land;
  ctx.strokeStyle = pal.coast;
  ctx.lineWidth = 1.6;
  ctx.lineJoin = "round";
  for (const g of land) {
    for (const poly of polygons(g)) {
      ctx.beginPath();
      for (const ring of poly) {
        ring.forEach(([lng, lat], i) => (i === 0 ? ctx.moveTo(x(lng), y(lat)) : ctx.lineTo(x(lng), y(lat))));
        ctx.closePath();
      }
      ctx.fill("evenodd");
      ctx.stroke();
    }
  }

  ctx.strokeStyle = pal.grid;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let lng = -180; lng <= 180; lng += 30) {
    ctx.moveTo(x(lng), 0);
    ctx.lineTo(x(lng), H);
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    ctx.moveTo(0, y(lat));
    ctx.lineTo(W, y(lat));
  }
  ctx.stroke();
  return canvas;
}