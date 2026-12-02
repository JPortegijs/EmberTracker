import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  altarLevel,
  altarPlanKey,
  boardPoint,
  cellKey,
  countRooms,
  exportFileName,
  exportPlan,
  FREE_PLAN_KEY,
  importPlan,
  halfCells,
  inZone,
  lineCells,
  loadPlan,
  mapTransform,
  paintCells,
  paintedCells,
  rectCells,
  savePlan,
  tally,
  type Cells,
} from "./buildPlan";

describe("plan export", () => {
  it("brings an exported plan back as it was", () => {
    const plan = { level: 3 as const, cells: { "1,-2": "wall" as const, "4,4": "home" as const } };
    const file = exportPlan(plan, { name: "New Hope" });
    expect(importPlan(file)).toEqual({ plan, source: { name: "New Hope" } });
    expect(exportFileName({ name: "New Hope!" })).toBe("embertracker-build-new-hope.json");
    expect(exportFileName({ name: null })).toBe("embertracker-build-free-plan.json");
  });

  it("drops invalid cells and rejects other files", () => {
    const file = JSON.stringify({
      kind: "embertracker.buildPlan",
      plan: { level: 9, cells: { "1,1": "lava", "2,2": "door" } },
    });
    expect(importPlan(file)).toEqual({ plan: { level: 1, cells: { "2,2": "door" } }, source: { name: null } });
    expect(() => importPlan("{}")).toThrow("isn't an exported build plan");
    expect(() => importPlan("not json")).toThrow("isn't an exported build plan");
  });
});

describe("plan storage", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps each altar's plan apart from the free plan", () => {
    const key = altarPlanKey("Embervale", "ab12");
    savePlan({ level: 2, cells: { "1,1": "floor" } });
    savePlan({ level: 4, cells: { "3,3": "wall" } }, key);
    expect(loadPlan()).toEqual({ level: 2, cells: { "1,1": "floor" } });
    expect(loadPlan(FREE_PLAN_KEY)).toEqual(loadPlan());
    expect(loadPlan(key)).toEqual({ level: 4, cells: { "3,3": "wall" } });
    expect(altarPlanKey("Embervale", "ab12")).not.toBe(altarPlanKey("Other world", "ab12"));
  });

  it("starts a new plan at the altar's level, but keeps the level it was saved with", () => {
    const key = altarPlanKey("Embervale", "cd34");
    expect(loadPlan(key, 3)).toEqual({ level: 3, cells: {} });
    savePlan({ level: 1, cells: {} }, key);
    expect(loadPlan(key, 3).level).toBe(1);
  });

  it("counts painted cells inside the zone", () => {
    expect(paintedCells({ level: 1, cells: { "1,1": "floor", "30,30": "wall" } })).toBe(1);
  });
});

describe("altarLevel", () => {
  it("takes the save's level, or the fallback when there's none", () => {
    expect(altarLevel(4)).toBe(4);
    expect(altarLevel(null)).toBe(1);
    expect(altarLevel(7, 2)).toBe(2);
  });
});

describe("placing the map", () => {
  it("puts the altar's position at the board's centre", () => {
    // A 1280-cell map at 8 m a cell, with an altar 3718.5 m east and 4608 m north.
    const pos: [number, number] = [3718.5, 4608];
    const t = mapTransform(pos, 8, 1280);
    expect(t.unit).toBe(4);
    // The map cell under the altar, row 0 in the north, lands on board (0, 0).
    const [cx, cy] = [pos[0] / 8, 1280 - pos[1] / 8];
    expect(t.x + cx * t.unit).toBeCloseTo(0);
    expect(t.y + cy * t.unit).toBeCloseTo(0);
  });

  it("draws other altars east as +x and north as -y", () => {
    expect(boardPoint([110, 220], [100, 200])).toEqual({ x: 5, y: -10 });
  });
});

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
