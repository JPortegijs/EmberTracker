import { describe, expect, it } from "vitest";
import { decodeBc4, fogMask, mapSize, regions, renderTerrain, REVEALED, seaLevel } from "./mapRender";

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
