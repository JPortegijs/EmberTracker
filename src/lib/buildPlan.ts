/** Metres per grid cell: the size of the game's 2 m foundations, walls and ceilings. */
export const CELL_METRES = 2;

/** An altar's build zone is a cube this many metres along each side, with the altar at its centre. */
export const ALTAR_LEVELS = [
  { level: 1, size: 40 },
  { level: 2, size: 80 },
  { level: 3, size: 120 },
  { level: 4, size: 160 },
] as const;

export type AltarLevel = (typeof ALTAR_LEVELS)[number]["level"];

/** `id` also names the tile's CSS modifier, which sets its colour. */
export const TILES = [
  { id: "wall", label: "Wall", hint: "Outer and inner walls" },
  { id: "door", label: "Door", hint: "Doorways and gates" },
  { id: "home", label: "Home", hint: "Rooms where survivors live" },
  { id: "path", label: "Path", hint: "Roads and courtyards" },
  { id: "farm", label: "Farmland", hint: "Fields and farm beds" },
  { id: "water", label: "Water", hint: "Ponds, wells and moats" },
  { id: "garden", label: "Garden", hint: "Trees, hedges and lawns" },
] as const;

export type Tile = (typeof TILES)[number]["id"];

/** A cell counted from the altar's centre: x grows eastwards and z northwards, so the cells around it are -1 and 0. */
export type Cell = { x: number; z: number };

/** Painted cells by `x,z`. Cells outside the current zone are kept, so lowering the level doesn't lose them. */
export type Cells = Record<string, Tile>;

/** Each survivor's home cell (`x,z`) by their rescue flag. One survivor lives in a cell; homes outside the zone are kept. */
export type Homes = Record<string, string>;

export type BuildPlan = { level: AltarLevel; cells: Cells; homes: Homes };

/**
 * Moves `survivor` into `cell`, or out of the plan when `cell` is null. Whoever lived in `cell` is taken out. Returns
 * `homes` itself when nothing changes or the cell can't hold a home.
 */
export function placeHome(homes: Homes, survivor: string, cell: Cell | null, level: AltarLevel): Homes {
  if (cell === null) {
    if (!(survivor in homes)) return homes;
    const { [survivor]: _, ...rest } = homes;
    return rest;
  }
  const key = cellKey(cell);
  if (!inZone(cell, level) || isAltar(cell) || homes[survivor] === key) return homes;
  const next = Object.fromEntries(Object.entries(homes).filter(([, k]) => k !== key));
  next[survivor] = key;
  return next;
}

const PLAN_KEY = "embertracker.buildPlan";

export const altarSize = (level: AltarLevel) => ALTAR_LEVELS.find(l => l.level === level)!.size;

/** Cells from the altar's centre to the zone's edge. */
export const halfCells = (level: AltarLevel) => altarSize(level) / CELL_METRES / 2;

export const cellKey = ({ x, z }: Cell) => `${x},${z}`;

export function parseKey(key: string): Cell {
  const [x, z] = key.split(",").map(Number);
  return { x, z };
}

export function inZone({ x, z }: Cell, level: AltarLevel) {
  const h = halfCells(level);
  return x >= -h && x < h && z >= -h && z < h;
}

/** The altar itself takes the four cells around the centre, which can't be painted. */
export const isAltar = ({ x, z }: Cell) => (x === -1 || x === 0) && (z === -1 || z === 0);

/** Every cell of the rectangle with corners `a` and `b`. */
export function rectCells(a: Cell, b: Cell): Cell[] {
  const cells: Cell[] = [];
  for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) {
    for (let z = Math.min(a.z, b.z); z <= Math.max(a.z, b.z); z++) cells.push({ x, z });
  }
  return cells;
}

/** The cells on a straight line from `a` to `b`, so a fast brush stroke leaves no gaps. */
export function lineCells(a: Cell, b: Cell): Cell[] {
  const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.z - a.z));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = steps === 0 ? 0 : i / steps;
    return { x: Math.round(a.x + (b.x - a.x) * t), z: Math.round(a.z + (b.z - a.z) * t) };
  });
}

/**
 * Paints `tile` on the cells inside the zone, or clears them when `tile` is null. Returns `cells` itself when nothing
 * changes, so a stroke that changes nothing leaves no step to undo.
 */
export function paintCells(cells: Cells, list: Cell[], tile: Tile | null, level: AltarLevel): Cells {
  let next = cells;
  for (const c of list) {
    if (!inZone(c, level) || isAltar(c)) continue;
    const key = cellKey(c);
    if ((cells[key] ?? null) === tile) continue;
    if (next === cells) next = { ...cells };
    if (tile) next[key] = tile;
    else delete next[key];
  }
  return next;
}

/** Painted cells per tile inside the zone, and how many lie outside it. */
export function tally(cells: Cells, level: AltarLevel) {
  const counts = Object.fromEntries(TILES.map(t => [t.id, 0])) as Record<Tile, number>;
  let hidden = 0;
  for (const [key, tile] of Object.entries(cells)) {
    if (inZone(parseKey(key), level)) counts[tile]++;
    else hidden++;
  }
  return { counts, hidden };
}

const isTile = (v: unknown): v is Tile => TILES.some(t => t.id === v);
const isLevel = (v: unknown): v is AltarLevel => ALTAR_LEVELS.some(l => l.level === v);

/** Where the plan without an altar is kept. */
export const FREE_PLAN_KEY = PLAN_KEY;

/** Where an altar's plan is kept: by world and the base's GUID, which stays when base sections are renumbered. */
export const altarPlanKey = (world: string, altarId: string) => `${PLAN_KEY}.${encodeURIComponent(world)}.${altarId}`;

/** An altar's level as the save has it, or `fallback` when its zone isn't one of an altar level's size. */
export const altarLevel = (level: number | null, fallback: AltarLevel = 1): AltarLevel =>
  isLevel(level) ? level : fallback;

/** Tiles that plans once had, and the tile they've become. */
const RETIRED_TILES: Record<string, Tile> = { floor: "home", workspace: "home" };

const isCellKey = (key: string) => /^-?\d+,-?\d+$/.test(key);
const entriesOf = (v: unknown) => Object.entries(typeof v === "object" && v ? v : {});

/** A plan from parsed JSON, keeping only valid cells and homes; `level` when it has none. */
function parsePlan(raw: unknown, level: AltarLevel): BuildPlan {
  const r = (raw ?? {}) as { level?: unknown; cells?: unknown; homes?: unknown };
  const cells: Cells = {};
  for (const [key, value] of entriesOf(r.cells)) {
    const tile = typeof value === "string" ? (RETIRED_TILES[value] ?? value) : value;
    if (isCellKey(key) && isTile(tile)) cells[key] = tile;
  }
  const homes: Homes = {};
  const taken = new Set<string>();
  for (const [survivor, key] of entriesOf(r.homes)) {
    if (!/^\d+$/.test(survivor) || typeof key !== "string" || !isCellKey(key) || taken.has(key)) continue;
    homes[survivor] = key;
    taken.add(key);
  }
  return { level: isLevel(r.level) ? r.level : level, cells, homes };
}

/** The plan kept under `key`; a new one at `level` when there's none. */
export function loadPlan(key = FREE_PLAN_KEY, level: AltarLevel = 1): BuildPlan {
  try {
    const stored = localStorage.getItem(key);
    return stored === null ? { level, cells: {}, homes: {} } : parsePlan(JSON.parse(stored), level);
  } catch {
    return { level, cells: {}, homes: {} };
  }
}

/** The survivors with a home inside the zone, and their cells. */
export const homesInZone = ({ homes, level }: BuildPlan) =>
  Object.entries(homes)
    .map(([survivor, key]) => ({ survivor, cell: parseKey(key) }))
    .filter(h => inZone(h.cell, level));

const EXPORT_KIND = "embertracker.buildPlan";

/** What an exported plan was made for: an altar's name, or null for the free plan. */
export type PlanSource = { name: string | null };

/** A plan as a file to copy to another PC. */
export const exportPlan = (plan: BuildPlan, source: PlanSource) =>
  JSON.stringify({ kind: EXPORT_KIND, version: 1, source, plan }, null, 2);

/** A file name for an exported plan, from the altar's name. */
export function exportFileName(source: PlanSource) {
  const slug = (source.name ?? "free plan")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `embertracker-build-${slug || "plan"}.json`;
}

/** A plan from an exported file; throws with a message to show when it isn't one. */
export function importPlan(text: string): { plan: BuildPlan; source: PlanSource } {
  let raw: { kind?: unknown; source?: { name?: unknown }; plan?: unknown };
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("This file isn't an exported build plan.");
  }
  if (raw?.kind !== EXPORT_KIND || !raw.plan) throw new Error("This file isn't an exported build plan.");
  const name = typeof raw.source?.name === "string" ? raw.source.name : null;
  return { plan: parsePlan(raw.plan, 1), source: { name } };
}

export const savePlan = (plan: BuildPlan, key = FREE_PLAN_KEY) => localStorage.setItem(key, JSON.stringify(plan));

/** Whether the plan has nothing painted or placed, inside the zone or out. */
export const isEmpty = ({ cells, homes }: BuildPlan) =>
  Object.keys(cells).length === 0 && Object.keys(homes).length === 0;

/** Painted cells inside the zone. */
export const paintedCells = ({ cells, level }: BuildPlan) =>
  Object.values(tally(cells, level).counts).reduce((n, c) => n + c, 0);

/**
 * The SVG transform that draws the map, in map cells (`scale` metres each, `size` a side, row 0 in the north), on the
 * board around an altar at `pos`. The board counts cells of `CELL_METRES` from the altar, with y growing southwards.
 */
export function mapTransform(pos: [number, number], scale: number, size: number) {
  const unit = scale / CELL_METRES;
  return { x: -pos[0] / CELL_METRES, y: (pos[1] - size * scale) / CELL_METRES, unit };
}

/** A point in metres on the board around an altar at `origin`. */
export const boardPoint = (pos: [number, number], origin: [number, number]) => ({
  x: (pos[0] - origin[0]) / CELL_METRES,
  y: -(pos[1] - origin[1]) / CELL_METRES,
});
