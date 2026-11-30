import { describe, expect, it } from "vitest";
import {
  cellKey,
  countRooms,
  halfCells,
  inZone,
  lineCells,
  paintCells,
  rectCells,
  tally,
  type Cells,
} from "./buildPlan";

describe("lineCells", () => {
  it("leaves no gaps between the ends of a fast stroke", () => {
    const line = lineCells({ x: 0, z: 0 }, { x: 5, z: 2 });
    expect(line).toHaveLength(6);
    expect(line[0]).toEqual({ x: 0, z: 0 });
    expect(line[5]).toEqual({ x: 5, z: 2 });
    for (let i = 1; i < line.length; i++) {
      expect(Math.abs(line[i].x - line[i - 1].x)).toBeLessThanOrEqual(1);
      expect(Math.abs(line[i].z - line[i - 1].z)).toBeLessThanOrEqual(1);
    }
  });

  it("is a single cell when both ends are the same", () => {
    expect(lineCells({ x: 3, z: -2 }, { x: 3, z: -2 })).toEqual([{ x: 3, z: -2 }]);
  });
});

describe("rectCells", () => {
  it("covers the rectangle whichever corner it starts from", () => {
    expect(rectCells({ x: 2, z: 1 }, { x: 0, z: 0 })).toHaveLength(6);
    expect(rectCells({ x: 0, z: 0 }, { x: 2, z: 1 })).toHaveLength(6);
  });
});

describe("zones", () => {
  it("grows the zone with the altar level", () => {
    expect(halfCells(1)).toBe(10);
    expect(halfCells(4)).toBe(40);
    expect(inZone({ x: -10, z: 9 }, 1)).toBe(true);
    expect(inZone({ x: 10, z: 0 }, 1)).toBe(false);
  });
});

describe("paintCells", () => {
  it("returns the same object when nothing changes, so an empty stroke leaves no undo step", () => {
    const cells: Cells = { "3,3": "floor" };
    expect(paintCells(cells, [{ x: 3, z: 3 }], "floor", 1)).toBe(cells);
    expect(paintCells(cells, [{ x: 5, z: 5 }], null, 1)).toBe(cells);
  });

  it("skips the altar and cells outside the zone", () => {
    const next = paintCells(
      {},
      [
        { x: 0, z: 0 },
        { x: -1, z: -1 },
        { x: 50, z: 0 },
        { x: 2, z: 2 },
      ],
      "wall",
      1,
    );
    expect(next).toEqual({ "2,2": "wall" });
  });

  it("erases with a null tile", () => {
    expect(paintCells({ "2,2": "wall", "3,3": "floor" }, [{ x: 2, z: 2 }], null, 1)).toEqual({ "3,3": "floor" });
  });
});

describe("countRooms", () => {
  it("counts cells touching along an edge as one room, but not diagonally", () => {
    const cells: Cells = {
      [cellKey({ x: 2, z: 2 })]: "home",
      [cellKey({ x: 3, z: 2 })]: "home",
      [cellKey({ x: 4, z: 3 })]: "home",
      [cellKey({ x: 6, z: 6 })]: "workspace",
    };
    expect(countRooms(cells, "home", 1)).toBe(2);
    expect(countRooms(cells, "workspace", 1)).toBe(1);
  });

  it("ignores rooms outside a lowered zone", () => {
    expect(countRooms({ "15,15": "home" }, "home", 1)).toBe(0);
    expect(countRooms({ "15,15": "home" }, "home", 2)).toBe(1);
  });
});

describe("tally", () => {
  it("counts painted cells per tile and those outside the zone", () => {
    const { counts, hidden } = tally({ "1,1": "floor", "2,2": "floor", "3,3": "wall", "30,30": "path" }, 1);
    expect(counts.floor).toBe(2);
    expect(counts.wall).toBe(1);
    expect(counts.path).toBe(0);
    expect(hidden).toBe(1);
  });
});
