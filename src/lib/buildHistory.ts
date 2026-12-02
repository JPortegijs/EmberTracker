import {
  isEmpty,
  loadPlan,
  paintCells,
  placeHome,
  type AltarLevel,
  type BuildPlan,
  type Cell,
  type Tile,
} from "./buildPlan";

const UNDO_LIMIT = 100;

/** The plan with its undo and redo steps. `before` is the plan when the current stroke began. */
export type History = { plan: BuildPlan; past: BuildPlan[]; future: BuildPlan[]; before: BuildPlan | null };

export type HistoryAction =
  | { type: "begin" }
  | { type: "paint"; cells: Cell[]; tile: Tile | null }
  | { type: "end" }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "clear" }
  | { type: "level"; level: AltarLevel }
  | { type: "home"; survivor: string; cell: Cell | null }
  | { type: "replace"; plan: BuildPlan };

const commit = (state: History, plan: BuildPlan): History => ({
  ...state,
  plan,
  past: [...state.past, state.plan].slice(-UNDO_LIMIT),
  future: [],
});

/** A stroke runs from "begin" to "end" and is one step to undo, however many cells it paints. */
export function historyReducer(state: History, action: HistoryAction): History {
  const { plan } = state;
  switch (action.type) {
    case "begin":
      return { ...state, before: plan };
    case "paint": {
      const cells = paintCells(plan.cells, action.cells, action.tile, plan.level);
      return cells === plan.cells ? state : { ...state, plan: { ...plan, cells } };
    }
    case "end":
      if (!state.before) return state;
      if (state.before === plan) return { ...state, before: null };
      return { ...state, past: [...state.past, state.before].slice(-UNDO_LIMIT), future: [], before: null };
    case "undo":
      if (state.past.length === 0 || state.before) return state;
      return {
        ...state,
        plan: state.past[state.past.length - 1],
        past: state.past.slice(0, -1),
        future: [plan, ...state.future],
      };
    case "redo":
      if (state.future.length === 0 || state.before) return state;
      return { ...state, plan: state.future[0], past: [...state.past, plan], future: state.future.slice(1) };
    case "clear":
      if (isEmpty(plan)) return state;
      return commit(state, { ...plan, cells: {}, homes: {} });
    case "level":
      return action.level === plan.level ? state : commit(state, { ...plan, level: action.level });
    case "home": {
      if (state.before) return state;
      const homes = placeHome(plan.homes, action.survivor, action.cell, plan.level);
      return homes === plan.homes ? state : commit(state, { ...plan, homes });
    }
    case "replace":
      return state.before ? state : commit(state, action.plan);
  }
}

export const initHistory = (plan: BuildPlan = loadPlan()): History => ({ plan, past: [], future: [], before: null });
