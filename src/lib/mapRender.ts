/**
 * The map's pixels, without the DOM, so it runs in the map worker and in tests. Everything is drawn twice, once as
 * uncovered and once as still in the fog; the fog of a save is a mask that blends between the two, so a new save only
 * needs a new mask.
 */

/** Biome colours, in report biome order (Springlands first). */
export const BIOME_COLOURS = ["#86a94e", "#4f8a55", "#6c5a7c", "#b9a05c", "#d4a35b", "#c9d4de", "#47939a", "#b0553a"];
const OUTSIDE = "#1d1813";
const WATER = "#2c4a5c";
const COAST = "#1b2f3b";
/** How bright still-hidden cells are drawn. */
const HIDDEN = 0.3;
export const REVEALED = 0x80;
/** Height units between contour lines (the full range is about 8,400 to 38,700). */
const CONTOUR_STEP = 1200;
/** How strongly slopes are lit or shaded; lower is stronger. */
const RELIEF = 1400;
/** Cells per block when looking for a spot to put each biome's name. */
const LABEL_BLOCK = 16;
/** Height units per step of a detail height tile, whose values are offsets around 127 from the height map. */
const DETAIL_SCALE = 6;
const DETAIL_ZERO = 127;

/** Unexplored land: its tint, and how opaque it's drawn inside and along the edge of the fog. */
const GAP_RGB = [0xff, 0x5a, 0x1f];
const GAP_INSIDE = 0x5c;
const GAP_EDGE = 0xff;
/** Cells from an uncovered cell that still count as the edge of the fog. */
const GAP_EDGE_CELLS = 2;
/** Stretches of unexplored land smaller than this many cells are only tinted, not listed. */
export const MIN_GAP_CELLS = 25;
/** The most stretches listed, largest first. */
const MAX_GAPS = 300;

/** Where a biome's name goes: `biome` is the report biome index, `x` and `y` are map cells. */
export type MapRegion = { biome: number; x: number; y: number };
/**
 * A connected stretch of unexplored land, in map cells: `x`, `y` is the cell furthest inside it, `box` its bounds as
 * [west, north, east, south], and `biome` the report biome index of most of its cells.
 */
export type MapGap = { x: number; y: number; cells: number; biome: number; box: [number, number, number, number] };
/** RGBA pixels of the same picture as uncovered and as hidden in the fog. */
export type Layers = { revealed: Pixels; hidden: Pixels };
export type Pixels = Uint8ClampedArray<ArrayBuffer>;

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const PALETTE = [OUTSIDE, ...BIOME_COLOURS].map(rgb);
const [WATER_RGB, COAST_RGB] = [rgb(WATER), rgb(COAST)];
/** The sea as hidden in the fog, which surrounds the map with terrain. */
export const HIDDEN_SEA = `rgb(${WATER_RGB.map(c => Math.round(c * HIDDEN)).join(" ")})`;

/** The side of a square map of `cells`, or 0 when it isn't square. */
export function mapSize(cells: Uint8Array) {
  const size = Math.round(Math.sqrt(cells.length));
  return size && size * size === cells.length ? size : 0;
}

function layers(pixels: number): Layers {
  return { revealed: new Uint8ClampedArray(pixels * 4), hidden: new Uint8ClampedArray(pixels * 4) };
}

/** Writes pixel `p` in both layers: lit by `k` when uncovered, darker and with less relief in the fog. */
function put({ revealed, hidden }: Layers, p: number, r: number, g: number, b: number, k: number) {
  const dim = HIDDEN + (k - 1) * HIDDEN * 0.6;
  const o = p * 4;
  revealed[o] = r * k;
  revealed[o + 1] = g * k;
  revealed[o + 2] = b * k;
  revealed[o + 3] = 255;
  hidden[o] = r * dim;
  hidden[o + 1] = g * dim;
  hidden[o + 2] = b * dim;
  hidden[o + 3] = 255;
}

/** The most common height: the flat sea, which every lower cell is also part of. */
export function seaLevel(heights: Uint16Array) {
  const counts = new Uint32Array(65536);
  for (const h of heights) counts[h]++;
  let sea = 0;
  for (let h = 1; h < counts.length; h++) if (counts[h] > counts[sea]) sea = h;
  return sea;
}

/**
 * For each biome, the middle of its largest stretch: the block furthest from any other biome or the edge, on a
 * coarse grid so it stays cheap. `biomeAt` is negative where no name should go.
 */
export function regions(biomeAt: (x: number, y: number) => number, size: number): MapRegion[] {
  const n = Math.floor(size / LABEL_BLOCK);
  const half = LABEL_BLOCK >> 1;
  const block = Array.from({ length: n * n }, (_, i) =>
    biomeAt((i % n) * LABEL_BLOCK + half, Math.floor(i / n) * LABEL_BLOCK + half),
  );
  const dist = new Float32Array(n * n).fill(Infinity);
  // Two-pass chamfer distance to the nearest block of another biome (or the map edge).
  const differs = (i: number, x: number, y: number) =>
    x < 0 || y < 0 || x >= n || y >= n || block[y * n + x] !== block[i];
  for (let i = 0; i < n * n; i++) {
    const [x, y] = [i % n, Math.floor(i / n)];
    if (differs(i, x + 1, y) || differs(i, x - 1, y) || differs(i, x, y + 1) || differs(i, x, y - 1)) dist[i] = 1;
  }
  const relax = (i: number, j: number, step: number) => {
    if (block[j] === block[i] && dist[j] + step < dist[i]) dist[i] = dist[j] + step;
  };
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      if (x > 0) relax(i, i - 1, 1);
      if (y > 0) relax(i, i - n, 1);
      if (x > 0 && y > 0) relax(i, i - n - 1, Math.SQRT2);
      if (x < n - 1 && y > 0) relax(i, i - n + 1, Math.SQRT2);
    }
  for (let y = n - 1; y >= 0; y--)
    for (let x = n - 1; x >= 0; x--) {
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
  return [...best].map(([biome, i]) => ({
    biome,
    x: (i % n) * LABEL_BLOCK + half,
    y: Math.floor(i / n) * LABEL_BLOCK + half,
  }));
}

/** A BC4 texture's values, row by row; null unless it's square. */
export function decodeBc4(bytes: Uint8Array) {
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
    const low = bytes[o + 2] | (bytes[o + 3] << 8) | (bytes[o + 4] << 16);
    const high = bytes[o + 5] | (bytes[o + 6] << 8) | (bytes[o + 7] << 16);
    const [x, y] = [(block % blocks) * 4, Math.floor(block / blocks) * 4];
    for (let i = 0; i < 16; i++) {
      const index = i < 8 ? (low >> (3 * i)) & 7 : (high >> (3 * (i - 8))) & 7;
      values[(y + (i >> 2)) * side + x + (i & 3)] = palette[index];
    }
  }
  return { side, values };
}

/** The fog of a save as a white mask, opaque where uncovered; `hasFog` is false when nothing is uncovered. */
export function fogMask(cells: Uint8Array) {
  const mask: Pixels = new Uint8ClampedArray(cells.length * 4).fill(255);
  let hasFog = false;
  for (let i = 0; i < cells.length; i++) {
    const revealed = (cells[i] & REVEALED) !== 0;
    hasFog ||= revealed;
    mask[i * 4 + 3] = revealed ? 255 : 0;
  }
  return { mask, hasFog };
}

/**
 * The land still in the fog: an overlay tinting it, opaque along the edge of the fog, and its connected stretches,
 * largest first. `land` marks the cells above the sea; without it every cell in a biome counts, as in the percentages.
 */
export function fogGaps(cells: Uint8Array, land: Uint8Array | null) {
  const size = mapSize(cells);
  const n = size * size;
  const open = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    open[i] = cells[i] & ~REVEALED && !(cells[i] & REVEALED) && (!land || land[i]) ? 1 : 0;
  }

  // Uncovered cells within GAP_EDGE_CELLS, along the rows and then along the columns.
  const row = new Uint8Array(n);
  const near = new Uint8Array(n);
  const e = GAP_EDGE_CELLS;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      for (let d = Math.max(0, x - e); d <= Math.min(size - 1, x + e); d++)
        if (cells[y * size + d] & REVEALED) {
          row[y * size + x] = 1;
          break;
        }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      for (let d = Math.max(0, y - e); d <= Math.min(size - 1, y + e); d++)
        if (row[d * size + x]) {
          near[y * size + x] = 1;
          break;
        }
  const overlay: Pixels = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    if (!open[i]) continue;
    overlay.set(GAP_RGB, i * 4);
    overlay[i * 4 + 3] = near[i] ? GAP_EDGE : GAP_INSIDE;
  }

  // Two-pass chamfer distance to the nearest cell that isn't unexplored land, to find the middle of each stretch.
  const dist = new Float32Array(n);
  for (let i = 0; i < n; i++) dist[i] = open[i] ? Infinity : 0;
  const relax = (i: number, x: number, y: number, step: number) => {
    const d = x < 0 || y < 0 || x >= size || y >= size ? step : dist[y * size + x] + step;
    if (d < dist[i]) dist[i] = d;
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (!open[i]) continue;
      relax(i, x - 1, y, 1);
      relax(i, x, y - 1, 1);
      relax(i, x - 1, y - 1, Math.SQRT2);
      relax(i, x + 1, y - 1, Math.SQRT2);
    }
  for (let y = size - 1; y >= 0; y--)
    for (let x = size - 1; x >= 0; x--) {
      const i = y * size + x;
      if (!open[i]) continue;
      relax(i, x + 1, y, 1);
      relax(i, x, y + 1, 1);
      relax(i, x + 1, y + 1, Math.SQRT2);
      relax(i, x - 1, y + 1, Math.SQRT2);
    }

  const gaps: MapGap[] = [];
  const stack = new Int32Array(n);
  const biomes = new Uint32Array(PALETTE.length);
  for (let start = 0; start < n; start++) {
    if (open[start] !== 1) continue;
    // Flood fill, marking cells as 2 once they're on the stack.
    open[start] = 2;
    stack[0] = start;
    let top = 1;
    let count = 0;
    let deepest = start;
    let [west, north, east, south] = [size, size, 0, 0];
    biomes.fill(0);
    while (top > 0) {
      const i = stack[--top];
      const x = i % size;
      const y = (i - x) / size;
      count++;
      biomes[cells[i] & ~REVEALED]++;
      if (dist[i] > dist[deepest]) deepest = i;
      if (x < west) west = x;
      if (x > east) east = x;
      if (y < north) north = y;
      if (y > south) south = y;
      for (const j of [x > 0 ? i - 1 : -1, x < size - 1 ? i + 1 : -1, i - size, i + size]) {
        if (j >= 0 && j < n && open[j] === 1) {
          open[j] = 2;
          stack[top++] = j;
        }
      }
    }
    if (count < MIN_GAP_CELLS) continue;
    let biome = 1;
    for (let b = 2; b < biomes.length; b++) if (biomes[b] > biomes[biome]) biome = b;
    gaps.push({
      x: deepest % size,
      y: Math.floor(deepest / size),
      cells: count,
      biome: biome - 1,
      box: [west, north, east, south],
    });
  }
  gaps.sort((a, b) => b.cells - a.cells);
  return { overlay, gaps: gaps.slice(0, MAX_GAPS) };
}

/**
 * The whole map, one pixel per cell. With `heights` of the same size, it's drawn with hill shading, contour lines and
 * the sea; without, biomes are flat colours. Null when `cells` isn't square.
 */
export function renderTerrain(cells: Uint8Array, heights: Uint16Array) {
  const size = mapSize(cells);
  if (!size) return null;
  const terrain = heights.length === cells.length;
  const sea = terrain ? seaLevel(heights) : 0;
  const clamp = (v: number) => Math.min(size - 1, Math.max(0, v));
  const height = (x: number, y: number) => heights[clamp(y) * size + clamp(x)];
  const wet = (x: number, y: number) => terrain && height(x, y) <= sea;

  const out = layers(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      let colour = PALETTE[cells[i] & ~REVEALED] ?? PALETTE[0];
      let k = 1;
      if (wet(x, y)) {
        colour = wet(x - 1, y) && wet(x + 1, y) && wet(x, y - 1) && wet(x, y + 1) ? WATER_RGB : COAST_RGB;
      } else if (terrain) {
        const v = height(x, y);
        const slope = height(x + 1, y) - height(x - 1, y) - (height(x, y + 1) - height(x, y - 1));
        k = Math.max(0.4, Math.min(1.3, 1 - slope / RELIEF));
        const band = Math.floor(v / CONTOUR_STEP);
        if (
          band !== Math.floor(height(x + 1, y) / CONTOUR_STEP) ||
          band !== Math.floor(height(x, y + 1) / CONTOUR_STEP)
        )
          k *= 0.82;
      }
      put(out, i, colour[0], colour[1], colour[2], k);
    }
  const biomeAt = (x: number, y: number) => (wet(x, y) ? -1 : (cells[y * size + x] & ~REVEALED) - 1);
  return { size, terrain, sea, layers: out, regions: regions(biomeAt, size) };
}

/**
 * Draws detail tiles like `renderTerrain` draws the whole map, but with the detail height's fine relief on top and
 * with colours and heights blended between cells. Contour lines follow the height map alone, so they stay smooth.
 * `draw` takes the tile at `column` from the west and `row` from the north and its decoded BC4 values.
 */
export function detailRenderer(cells: Uint8Array, heights: Uint16Array, sea: number, tiles: number) {
  const size = mapSize(cells);
  const clamp = (v: number) => Math.min(size - 1, Math.max(0, v));
  // The slope per cell, blended between cells below, so the relief has no steps at cell edges.
  const slopes = new Float32Array(size * size);
  const height = (x: number, y: number) => heights[clamp(y) * size + clamp(x)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      slopes[y * size + x] = height(x + 1, y) - height(x - 1, y) - (height(x, y + 1) - height(x, y - 1));
    }

  return function draw(column: number, row: number, side: number, detail: Uint8Array): Layers {
    const perCell = side / (size / tiles);
    const [left, top] = [column * (size / tiles), row * (size / tiles)];
    const at = (x: number, y: number) => Math.min(side - 1, Math.max(0, y)) * side + Math.min(side - 1, Math.max(0, x));
    // Where a pixel's centre falls between the centres of the four cells around it.
    const corner = new Int32Array(side * side);
    const weights = new Float32Array(side * side * 2);
    const base = new Float32Array(side * side);
    const fine = new Float32Array(side * side);
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        const p = y * side + x;
        const u = Math.min(size - 1.001, Math.max(0, left + (x + 0.5) / perCell - 0.5));
        const v = Math.min(size - 1.001, Math.max(0, top + (y + 0.5) / perCell - 0.5));
        const [cx, cy] = [Math.floor(u), Math.floor(v)];
        const [fx, fy] = [u - cx, v - cy];
        const i = cy * size + cx;
        corner[p] = i;
        weights[p * 2] = fx;
        weights[p * 2 + 1] = fy;
        base[p] =
          (heights[i] * (1 - fx) + heights[i + 1] * fx) * (1 - fy) +
          (heights[i + size] * (1 - fx) + heights[i + size + 1] * fx) * fy;
        fine[p] = base[p] + DETAIL_SCALE * (detail[p] - DETAIL_ZERO);
      }

    const out = layers(side * side);
    const reach = Math.max(1, Math.round(perCell / 2));
    const wet = (x: number, y: number) => fine[at(x, y)] <= sea;
    const band = (x: number, y: number) => Math.floor(base[at(x, y)] / CONTOUR_STEP);
    const around = [0, 0, 0, 0];
    const share = [0, 0, 0, 0];
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        const p = y * side + x;
        const i = corner[p];
        const [fx, fy] = [weights[p * 2], weights[p * 2 + 1]];
        let [r, g, b] = [0, 0, 0];
        let k = 1;
        if (wet(x, y)) {
          [r, g, b] =
            wet(x - reach, y) && wet(x + reach, y) && wet(x, y - reach) && wet(x, y + reach) ? WATER_RGB : COAST_RGB;
        } else {
          around[0] = i;
          around[1] = i + 1;
          around[2] = i + size;
          around[3] = i + size + 1;
          share[0] = (1 - fx) * (1 - fy);
          share[1] = fx * (1 - fy);
          share[2] = (1 - fx) * fy;
          share[3] = fx * fy;
          for (let j = 0; j < 4; j++) {
            const biome = PALETTE[cells[around[j]] & ~REVEALED] ?? PALETTE[0];
            r += biome[0] * share[j];
            g += biome[1] * share[j];
            b += biome[2] * share[j];
          }
          const slope =
            (slopes[i] * (1 - fx) + slopes[i + 1] * fx) * (1 - fy) +
            (slopes[i + size] * (1 - fx) + slopes[i + size + 1] * fx) * fy +
            DETAIL_SCALE *
              perCell *
              (detail[at(x + 1, y)] - detail[at(x - 1, y)] - (detail[at(x, y + 1)] - detail[at(x, y - 1)]));
          k = Math.max(0.4, Math.min(1.3, 1 - slope / RELIEF));
          if (band(x - 1, y) !== band(x + 1, y) || band(x, y - 1) !== band(x, y + 1)) k *= 0.82;
        }
        put(out, p, r, g, b, k);
      }
    return out;
  };
}
