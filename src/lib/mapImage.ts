import { useEffect, useState } from "react";
import { mapTerrain } from "../api/gameData";
import { mapGrid } from "../api/saves";
import type { Report } from "../types/report";

/** Biome colours, in report biome order (Springlands first). */
export const BIOME_COLOURS = ["#86a94e", "#4f8a55", "#b9a05c", "#d4a35b", "#c9d4de", "#6c5a7c", "#47939a", "#b0553a"];
const OUTSIDE = "#1d1813";
const WATER = "#2c4a5c";
const COAST = "#1b2f3b";
/** How bright still-hidden cells are drawn. */
const HIDDEN = 0.3;
const REVEALED = 0x80;
/** Height units between contour lines (the full range is about 8,400 to 38,700). */
const CONTOUR_STEP = 1200;
/** How strongly slopes are lit or shaded; lower is stronger. */
const RELIEF = 1400;
/** Cells per block when looking for a spot to put each biome's name. */
const LABEL_BLOCK = 16;

/** Where a biome's name goes: `biome` is the report biome index, `x` and `y` are map cells. */
export type MapRegion = { biome: number; x: number; y: number };
/** `terrain`: drawn with relief and water; without it biomes are flat colours. */
export type MapImage = { url: string; size: number; hasFog: boolean; terrain: boolean; regions: MapRegion[] };

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

/** The most common height: the flat sea, which every lower cell is also part of. */
function seaLevel(heights: Uint16Array) {
  const counts = new Uint32Array(65536);
  heights.forEach(h => counts[h]++);
  let sea = 0;
  counts.forEach((c, h) => { if (c > counts[sea]) sea = h; });
  return sea;
}

/**
 * For each biome, the middle of its largest stretch: the block furthest from any other biome or the edge, on a
 * coarse grid so it stays cheap.
 */
function regions(biomeAt: (x: number, y: number) => number, size: number): MapRegion[] {
  const n = Math.floor(size / LABEL_BLOCK);
  const half = LABEL_BLOCK >> 1;
  const block = Array.from({ length: n * n }, (_, i) => biomeAt((i % n) * LABEL_BLOCK + half, Math.floor(i / n) * LABEL_BLOCK + half));
  const dist = new Float32Array(n * n).fill(Infinity);
  // Two-pass chamfer distance to the nearest block of another biome (or the map edge).
  const differs = (i: number, x: number, y: number) => x < 0 || y < 0 || x >= n || y >= n || block[y * n + x] !== block[i];
  for (let i = 0; i < n * n; i++) {
    const [x, y] = [i % n, Math.floor(i / n)];
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => differs(i, x + dx, y + dy))) dist[i] = 1;
  }
  const relax = (i: number, j: number, step: number) => { if (block[j] === block[i] && dist[j] + step < dist[i]) dist[i] = dist[j] + step; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    if (x > 0) relax(i, i - 1, 1);
    if (y > 0) relax(i, i - n, 1);
    if (x > 0 && y > 0) relax(i, i - n - 1, Math.SQRT2);
    if (x < n - 1 && y > 0) relax(i, i - n + 1, Math.SQRT2);
  }
  for (let y = n - 1; y >= 0; y--) for (let x = n - 1; x >= 0; x--) {
    const i = y * n + x;
    if (x < n - 1) relax(i, i + 1, 1);
    if (y < n - 1) relax(i, i + n, 1);
    if (x < n - 1 && y < n - 1) relax(i, i + n + 1, Math.SQRT2);
    if (x > 0 && y < n - 1) relax(i, i + n - 1, Math.SQRT2);
  }
  const best = new Map<number, number>();
  block.forEach((b, i) => {
    if (b < 0) return;
    const current = best.get(b);
    if (current === undefined || dist[i] > dist[current]) best.set(b, i);
  });
  return [...best].map(([biome, i]) => ({ biome, x: (i % n) * LABEL_BLOCK + half, y: Math.floor(i / n) * LABEL_BLOCK + half }));
}

function render(cells: Uint8Array, heights: Uint16Array): MapImage | null {
  const size = Math.round(Math.sqrt(cells.length));
  if (!size || size * size !== cells.length) return null;
  const terrain = heights.length === cells.length;
  const sea = terrain ? seaLevel(heights) : 0;
  const height = (x: number, y: number) => heights[Math.min(size - 1, Math.max(0, y)) * size + Math.min(size - 1, Math.max(0, x))];
  const wet = (x: number, y: number) => terrain && height(x, y) <= sea;

  const palette = [OUTSIDE, ...BIOME_COLOURS].map(rgb);
  const [water, coast] = [rgb(WATER), rgb(COAST)];
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const image = context.createImageData(size, size);
  let hasFog = false;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    const c = cells[i];
    const revealed = (c & REVEALED) !== 0;
    hasFog ||= revealed;
    let colour = palette[c & ~REVEALED] ?? palette[0];
    let k = 1;
    if (wet(x, y)) {
      colour = [wet(x - 1, y), wet(x + 1, y), wet(x, y - 1), wet(x, y + 1)].every(Boolean) ? water : coast;
    } else if (terrain) {
      const v = height(x, y);
      const slope = (height(x + 1, y) - height(x - 1, y)) - (height(x, y + 1) - height(x, y - 1));
      k = Math.max(0.4, Math.min(1.3, 1 - slope / RELIEF));
      const band = Math.floor(v / CONTOUR_STEP);
      if (band !== Math.floor(height(x + 1, y) / CONTOUR_STEP) || band !== Math.floor(height(x, y + 1) / CONTOUR_STEP)) k *= 0.82;
    }
    if (!revealed) k = HIDDEN + (k - 1) * HIDDEN * 0.6;
    const [r, g, b] = colour;
    image.data.set([r * k, g * k, b * k, 255], i * 4);
  }
  context.putImageData(image, 0, 0);
  const biomeAt = (x: number, y: number) => wet(x, y) ? -1 : (cells[y * size + x] & ~REVEALED) - 1;
  return { url: canvas.toDataURL(), size, hasFog, terrain, regions: regions(biomeAt, size) };
}

let cache: { report: Report; image: MapImage | null } | null = null;

/** The map of the current analysis as an image, row 0 in the north. Undefined while loading, null without a map. */
export function useMapImage(report: Report | null) {
  const [image, setImage] = useState<MapImage | null | undefined>(cache && cache.report === report ? cache.image : undefined);
  useEffect(() => {
    if (!report) return setImage(null);
    if (cache?.report === report) return setImage(cache.image);
    let live = true;
    Promise.all([mapGrid(), mapTerrain().catch(() => new Uint16Array())])
      .then(([cells, heights]) => render(cells, heights))
      .catch(() => null)
      .then(result => {
        cache = { report, image: result };
        if (live) setImage(result);
      });
    return () => { live = false; };
  }, [report]);
  return image;
}
