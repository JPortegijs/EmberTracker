import { useEffect, useState } from "react";
import { gameDataStatus, mapDetail, mapTerrain } from "../api/gameData";
import { mapGrid } from "../api/saves";
import type { Report } from "../types/report";

/** Biome colours, in report biome order (Springlands first). */
export const BIOME_COLOURS = ["#86a94e", "#4f8a55", "#6c5a7c", "#b9a05c", "#d4a35b", "#c9d4de", "#47939a", "#b0553a"];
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
/** Height units per step of a detail height tile, whose values are offsets around 127 from the height map. */
const DETAIL_SCALE = 6;
const DETAIL_ZERO = 127;
/** Rendered detail tiles kept for reuse. */
const DETAIL_CACHE = 32;

/** Where a biome's name goes: `biome` is the report biome index, `x` and `y` are map cells. */
export type MapRegion = { biome: number; x: number; y: number };
/**
 * The map in finer detail: `tiles` × `tiles` images that each cover a square of the map. `tile` renders the one at
 * `column` from the west and `row` from the north as an image URL, or null when there's none.
 */
export type MapDetail = { tiles: number; tile: (column: number, row: number) => Promise<string | null> };
/** `terrain`: drawn with relief and water; without it biomes are flat colours. */
export type MapImage = { url: string; size: number; hasFog: boolean; terrain: boolean; regions: MapRegion[]; detail: MapDetail | null };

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

/** A BC4 texture's values, row by row; null unless it's square. */
function decodeBc4(bytes: Uint8Array) {
  // BC4 keeps 8 bytes per 4 × 4 pixels: two end values, then a 3-bit palette index per pixel.
  const side = Math.round(Math.sqrt(bytes.length * 2));
  if (!side || side % 4 || side * side !== bytes.length * 2) return null;
  const values = new Uint8Array(side * side);
  const palette = new Float32Array(8);
  const blocks = side / 4;
  for (let block = 0, o = 0; o < bytes.length; block++, o += 8) {
    const [a, b] = [bytes[o], bytes[o + 1]];
    palette[0] = a;
    palette[1] = b;
    if (a > b) for (let i = 1; i < 7; i++) palette[i + 1] = ((7 - i) * a + i * b) / 7;
    else {
      for (let i = 1; i < 5; i++) palette[i + 1] = ((5 - i) * a + i * b) / 5;
      palette[6] = 0;
      palette[7] = 255;
    }
    const low = bytes[o + 2] | bytes[o + 3] << 8 | bytes[o + 4] << 16;
    const high = bytes[o + 5] | bytes[o + 6] << 8 | bytes[o + 7] << 16;
    const [x, y] = [(block % blocks) * 4, Math.floor(block / blocks) * 4];
    for (let i = 0; i < 16; i++) {
      const index = i < 8 ? (low >> (3 * i)) & 7 : (high >> (3 * (i - 8))) & 7;
      values[(y + (i >> 2)) * side + x + (i & 3)] = palette[index];
    }
  }
  return { side, values };
}

/**
 * Renders detail tiles like `render` draws the whole map, but with the detail height's fine relief on top and with
 * colours, fog and heights blended between cells. Contour lines follow the height map alone, so they stay smooth.
 */
function detailRenderer(cells: Uint8Array, heights: Uint16Array, sea: number, tiles: number): MapDetail {
  const size = Math.round(Math.sqrt(cells.length));
  const palette = [OUTSIDE, ...BIOME_COLOURS].map(rgb);
  const [water, coast] = [rgb(WATER), rgb(COAST)];
  const clamp = (v: number) => Math.min(size - 1, Math.max(0, v));
  // The slope per cell, blended between cells below, so the relief has no steps at cell edges.
  const slopes = new Float32Array(size * size);
  const height = (x: number, y: number) => heights[clamp(y) * size + clamp(x)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    slopes[y * size + x] = (height(x + 1, y) - height(x - 1, y)) - (height(x, y + 1) - height(x, y - 1));
  }

  function draw(column: number, row: number, side: number, detail: Uint8Array) {
    const perCell = side / (size / tiles);
    const [left, top] = [column * (size / tiles), row * (size / tiles)];
    const at = (x: number, y: number) => Math.min(side - 1, Math.max(0, y)) * side + Math.min(side - 1, Math.max(0, x));
    // Where a pixel's centre falls between the centres of the four cells around it.
    const corner = new Int32Array(side * side);
    const weights = new Float32Array(side * side * 2);
    const base = new Float32Array(side * side);
    const fine = new Float32Array(side * side);
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const p = y * side + x;
      const u = Math.min(size - 1.001, Math.max(0, left + (x + 0.5) / perCell - 0.5));
      const v = Math.min(size - 1.001, Math.max(0, top + (y + 0.5) / perCell - 0.5));
      const [cx, cy] = [Math.floor(u), Math.floor(v)];
      const [fx, fy] = [u - cx, v - cy];
      const i = cy * size + cx;
      corner[p] = i;
      weights[p * 2] = fx;
      weights[p * 2 + 1] = fy;
      base[p] = (heights[i] * (1 - fx) + heights[i + 1] * fx) * (1 - fy) + (heights[i + size] * (1 - fx) + heights[i + size + 1] * fx) * fy;
      fine[p] = base[p] + DETAIL_SCALE * (detail[p] - DETAIL_ZERO);
    }

    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = side;
    const context = canvas.getContext("2d");
    if (!context) return null;
    const image = context.createImageData(side, side);
    const reach = Math.max(1, Math.round(perCell / 2));
    const wet = (x: number, y: number) => fine[at(x, y)] <= sea;
    const band = (x: number, y: number) => Math.floor(base[at(x, y)] / CONTOUR_STEP);
    const around = [0, 0, 0, 0];
    const share = [0, 0, 0, 0];
    const data = image.data;
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const p = y * side + x;
      const i = corner[p];
      const [fx, fy] = [weights[p * 2], weights[p * 2 + 1]];
      around[0] = i; around[1] = i + 1; around[2] = i + size; around[3] = i + size + 1;
      share[0] = (1 - fx) * (1 - fy); share[1] = fx * (1 - fy); share[2] = (1 - fx) * fy; share[3] = fx * fy;
      let revealed = 0;
      let [r, g, b] = [0, 0, 0];
      let k = 1;
      for (let j = 0; j < 4; j++) if (cells[around[j]] & REVEALED) revealed += share[j];
      if (wet(x, y)) {
        [r, g, b] = wet(x - reach, y) && wet(x + reach, y) && wet(x, y - reach) && wet(x, y + reach) ? water : coast;
      } else {
        for (let j = 0; j < 4; j++) {
          const biome = palette[cells[around[j]] & ~REVEALED] ?? palette[0];
          r += biome[0] * share[j];
          g += biome[1] * share[j];
          b += biome[2] * share[j];
        }
        const slope = (slopes[i] * (1 - fx) + slopes[i + 1] * fx) * (1 - fy) + (slopes[i + size] * (1 - fx) + slopes[i + size + 1] * fx) * fy
          + DETAIL_SCALE * perCell * ((detail[at(x + 1, y)] - detail[at(x - 1, y)]) - (detail[at(x, y + 1)] - detail[at(x, y - 1)]));
        k = Math.max(0.4, Math.min(1.3, 1 - slope / RELIEF));
        if (band(x - 1, y) !== band(x + 1, y) || band(x, y - 1) !== band(x, y + 1)) k *= 0.82;
      }
      const hidden = HIDDEN + (k - 1) * HIDDEN * 0.6;
      k = hidden + (k - hidden) * revealed;
      data[p * 4] = r * k;
      data[p * 4 + 1] = g * k;
      data[p * 4 + 2] = b * k;
      data[p * 4 + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    return new Promise<string | null>(resolve => canvas.toBlob(blob => resolve(blob && URL.createObjectURL(blob))));
  }

  const cache = new Map<string, Promise<string | null>>();
  // One tile at a time, each in its own task, so drawing several doesn't freeze the page.
  let queue: Promise<unknown> = Promise.resolve();
  return {
    tiles,
    tile(column, row) {
      const key = `${column},${row}`;
      const cached = cache.get(key);
      if (cached) {
        cache.delete(key);
        cache.set(key, cached);
        return cached;
      }
      const job = queue.then(async () => {
        const bytes = await mapDetail(column, tiles - 1 - row);
        await new Promise(resolve => setTimeout(resolve));
        const decoded = decodeBc4(bytes);
        return decoded ? draw(column, row, decoded.side, decoded.values) : null;
      }).catch(() => null);
      queue = job;
      cache.set(key, job);
      if (cache.size > DETAIL_CACHE) {
        const [oldest, url] = cache.entries().next().value!;
        cache.delete(oldest);
        url.then(u => u && URL.revokeObjectURL(u));
      }
      return job;
    },
  };
}

function render(cells: Uint8Array, heights: Uint16Array, detailTiles: number): MapImage | null {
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
  const detail = terrain && detailTiles > 0 && size % detailTiles === 0 ? detailRenderer(cells, heights, sea, detailTiles) : null;
  return { url: canvas.toDataURL(), size, hasFog, terrain, regions: regions(biomeAt, size), detail };
}

let cache: { report: Report; image: MapImage | null } | null = null;

/** The map of the current analysis as an image, row 0 in the north. Undefined while loading, null without a map. */
export function useMapImage(report: Report | null) {
  const [image, setImage] = useState<MapImage | null | undefined>(cache && cache.report === report ? cache.image : undefined);
  useEffect(() => {
    if (!report) return setImage(null);
    if (cache?.report === report) return setImage(cache.image);
    let live = true;
    Promise.all([mapGrid(), mapTerrain().catch(() => new Uint16Array()), gameDataStatus().then(s => s.detailTiles ?? 0, () => 0)])
      .then(([cells, heights, detailTiles]) => render(cells, heights, detailTiles))
      .catch(() => null)
      .then(result => {
        cache = { report, image: result };
        if (live) setImage(result);
      });
    return () => { live = false; };
  }, [report]);
  return image;
}
