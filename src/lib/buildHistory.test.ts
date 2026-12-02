import { describe, expect, it } from "vitest";
import { historyReducer, initHistory, type History, type HistoryAction } from "./buildHistory";

const run = (state: History, ...actions: HistoryAction[]) => actions.reduce(historyReducer, state);
const empty = () => initHistory({ level: 1, cells: {}, homes: {} });
const stroke = (...xs: number[]): HistoryAction[] => [
  { type: "begin" },
  ...xs.map((x): HistoryAction => ({ type: "paint", cells: [{ x, z: 3 }], tile: "home" })),
  { type: "end" },
];

describe("historyReducer", () => {
  it("makes a whole stroke one step to undo and redo", () => {
    const painted = run(empty(), ...stroke(2, 3, 4));
    expect(Object.keys(painted.plan.cells)).toHaveLength(3);
    expect(painted.past).toHaveLength(1);

    const undone = run(painted, { type: "undo" });
    expect(undone.plan.cells).toEqual({});
    expect(run(undone, { type: "redo" }).plan).toBe(painted.plan);
  });

  it("leaves no step for a stroke that changes nothing", () => {
    const painted = run(empty(), ...stroke(2));
    expect(run(painted, ...stroke(2)).past).toHaveLength(1);
  });

  it("doesn't undo in the middle of a stroke", () => {
    const painted = run(empty(), ...stroke(2));
    const drawing = run(painted, { type: "begin" }, { type: "paint", cells: [{ x: 5, z: 5 }], tile: "garden" });
    expect(run(drawing, { type: "undo" })).toBe(drawing);
  });

  it("drops the redo steps after a new change", () => {
    const state = run(empty(), ...stroke(2), ...stroke(3), { type: "undo" }, ...stroke(4));
    expect(state.future).toHaveLength(0);
    expect(Object.keys(state.plan.cells).sort()).toEqual(["2,3", "4,3"]);
  });

  it("undoes clearing and changing the level", () => {
    const painted = run(empty(), ...stroke(2), { type: "home", survivor: "7", cell: { x: 4, z: 4 } });
    const cleared = run(painted, { type: "clear" }, { type: "level", level: 3 });
    expect(cleared.plan).toEqual({ level: 3, cells: {}, homes: {} });
    expect(run(cleared, { type: "undo" }, { type: "undo" }).plan).toBe(painted.plan);
    expect(run(cleared, { type: "level", level: 3 })).toBe(cleared);
  });

  it("makes each survivor move one step, and none for a move that changes nothing", () => {
    const placed = run(empty(), { type: "home", survivor: "7", cell: { x: 4, z: 4 } });
    expect(placed.plan.homes).toEqual({ "7": "4,4" });
    expect(run(placed, { type: "home", survivor: "7", cell: { x: 4, z: 4 } })).toBe(placed);
    const moved = run(placed, { type: "home", survivor: "7", cell: null });
    expect(moved.plan.homes).toEqual({});
    expect(run(moved, { type: "undo" }).plan).toBe(placed.plan);
  });

  it("undoes an imported plan", () => {
    const painted = run(empty(), ...stroke(2));
    const plan = { level: 4 as const, cells: { "9,9": "farm" as const }, homes: {} };
    const imported = run(painted, { type: "replace", plan });
    expect(imported.plan).toEqual(plan);
    expect(run(imported, { type: "undo" }).plan).toBe(painted.plan);
  });

  it("keeps at most a hundred undo steps", () => {
    const erase: HistoryAction[] = [
      { type: "begin" },
      { type: "paint", cells: [{ x: 2, z: 3 }], tile: null },
      { type: "end" },
    ];
    const steps = Array.from({ length: 60 }, () => [...stroke(2), ...erase]).flat();
    expect(run(empty(), ...steps).past).toHaveLength(100);
  });
});
