import { describe, expect, it } from "vitest";
import {
  decodeBc4,
  fogGaps,
  fogMask,
  mapSize,
  MIN_GAP_CELLS,
  regions,
  renderTerrain,
  REVEALED,
  seaLevel,
} from "./mapRender";

/** One BC4 block: end values `a` and `b`, then the same 3-bit palette index for all sixteen pixels. */
function block(a: number, b: number, index: number) {
  const bits = Array.from({ length: 8 }, (_, i) => index << (3 * i)).reduce((s, v) => s | v, 0);
  const third = [bits & 0xff, (bits >> 8) & 0xff, (bits >> 16) & 0xff];
  return [a, b, ...third, ...third];
}

describe("decodeBc4", () => {
  it("places each 4 × 4 block row by row", () => {
    // An 8 × 8 texture: the top right block uses the second end value, the others the first.
    const bytes = new Uint8Array([
      ...block(200, 10, 0),
      ...block(200, 10, 1),
      ...block(200, 10, 0),
      ...block(200, 10, 0),
    ]);
    const decoded = decodeBc4(bytes)!;
    expect(decoded.side).toBe(8);
    expect(decoded.values[0]).toBe(200);
    expect(decoded.values[4]).toBe(10);
    expect(decoded.values[3 * 8 + 7]).toBe(10);
    expect(decoded.values[4 * 8 + 4]).toBe(200);
  });

  it("interpolates between the end values", () => {
    // With a > b there are six steps between them; index 2 is one seventh of the way from a to b.
    const decoded = decodeBc4(new Uint8Array(block(140, 0, 2)))!;
    expect(decoded.values[0]).toBe(120);
  });

  it("uses 0 and 255 as the last palette entries when a <= b", () => {
    expect(decodeBc4(new Uint8Array(block(10, 200, 6)))!.values[0]).toBe(0);
    expect(decodeBc4(new Uint8Array(block(10, 200, 7)))!.values[0]).toBe(255);
  });

  it("rejects textures that aren't square", () => {
    expect(decodeBc4(new Uint8Array(24))).toBeNull();
    expect(decodeBc4(new Uint8Array(0))).toBeNull();
  });
});

describe("mapSize and seaLevel", () => {
  it("only accepts square maps", () => {
    expect(mapSize(new Uint8Array(16))).toBe(4);
    expect(mapSize(new Uint8Array(15))).toBe(0);
  });

  it("finds the sea as the most common height", () => {
    expect(seaLevel(new Uint16Array([5, 9098, 9098, 9098, 20000, 20000]))).toBe(9098);
  });
});

describe("fogMask", () => {
  it("is opaque only where the character uncovered the map", () => {
    const { mask, hasFog } = fogMask(new Uint8Array([1 | REVEALED, 1, 2, 2 | REVEALED]));
    expect(hasFog).toBe(true);
    expect([mask[3], mask[7], mask[11], mask[15]]).toEqual([255, 0, 0, 255]);
    expect(fogMask(new Uint8Array([1, 2, 3, 4])).hasFog).toBe(false);
  });
});

describe("fogGaps", () => {
  /** A `size` square map of biome 1, uncovered except where `hidden` says. */
  const map = (size: number, hidden: (x: number, y: number) => boolean) =>
    Uint8Array.from({ length: size * size }, (_, i) => (hidden(i % size, Math.floor(i / size)) ? 1 : 1 | REVEALED));

  it("finds each stretch of land still in the fog, largest first", () => {
    // A 10 × 10 hole and a 6 × 6 hole, and a hole too small to list.
    const cells = map(
      40,
      (x, y) =>
        (x >= 2 && x < 12 && y >= 2 && y < 12) || (x >= 20 && x < 26 && y >= 30 && y < 36) || (x === 35 && y === 5),
    );
    const { gaps } = fogGaps(cells, null);
    expect(gaps.map(g => g.cells)).toEqual([100, 36]);
    expect(gaps[0].box).toEqual([2, 2, 11, 11]);
    expect(gaps[1].box).toEqual([20, 30, 25, 35]);
    expect(gaps[0].biome).toBe(0);
    // The cell furthest inside sits in the middle.
    expect(gaps[0].x).toBeGreaterThanOrEqual(5);
    expect(gaps[0].x).toBeLessThanOrEqual(8);
  });

  it("is quick enough on a full-size map", () => {
    const cells = map(1280, (x, y) => (x * 7 + y * 13) % 97 < 40);
    const start = performance.now();
    fogGaps(cells, null);
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it("tints the land in the fog, solid along its edge, and leaves out the sea and the outside", () => {
    const size = 20;
    const cells = map(size, x => x >= 5);
    cells[size - 1] = 0;
    const land = Uint8Array.from({ length: size * size }, (_, i) => (i % size === 18 ? 0 : 1));
    const { overlay, gaps } = fogGaps(cells, land);
    const alpha = (x: number, y: number) => overlay[(y * size + x) * 4 + 3];
    expect(alpha(2, 3)).toBe(0);
    expect(alpha(5, 3)).toBe(255);
    expect(alpha(6, 3)).toBe(255);
    expect(alpha(12, 3)).toBeGreaterThan(0);
    expect(alpha(12, 3)).toBeLessThan(255);
    expect(alpha(18, 3)).toBe(0);
    expect(alpha(19, 0)).toBe(0);
    // The sea column cuts off the last column, which is too small to list.
    expect(size - 1).toBeLessThan(MIN_GAP_CELLS);
    expect(gaps.map(g => g.cells)).toEqual([13 * size]);
  });
});

describe("renderTerrain", () => {
  it("draws flat biome colours without a height map, darker in the fog", () => {
    const drawn = renderTerrain(new Uint8Array(16).fill(1), new Uint16Array())!;
    expect(drawn.terrain).toBe(false);
    // Springlands is #86a94e.
    expect([...drawn.layers.revealed.slice(0, 4)]).toEqual([0x86, 0xa9, 0x4e, 255]);
    expect(drawn.layers.hidden[0]).toBe(Math.round(0x86 * 0.3));
  });

  it("draws the same picture whatever the fog", () => {
    const cells = new Uint8Array(64).fill(2);
    const heights = new Uint16Array(64).map((_, i) => 10000 + (i % 8) * 500);
    const fogged = renderTerrain(cells, heights)!;
    const clear = renderTerrain(
      cells.map(c => c | REVEALED),
      heights,
    )!;
    expect(fogged.layers.revealed).toEqual(clear.layers.revealed);
    expect(fogged.layers.hidden).toEqual(clear.layers.hidden);
  });

  it("rejects maps that aren't square", () => {
    expect(renderTerrain(new Uint8Array(10), new Uint16Array())).toBeNull();
  });
});

describe("regions", () => {
  it("puts one name in the middle of each biome", () => {
    const size = 64;
    const placed = regions(x => (x < size / 2 ? 0 : 1), size);
    expect(placed.map(r => r.biome).sort()).toEqual([0, 1]);
    const left = placed.find(r => r.biome === 0)!;
    expect(left.x).toBeLessThan(size / 2);
    expect(placed.find(r => r.biome === 1)!.x).toBeGreaterThanOrEqual(size / 2);
    expect(left.y).toBeGreaterThan(0);
  });

  it("puts no name where the biome is negative", () => {
    expect(regions(() => -1, 64)).toEqual([]);
  });
});
