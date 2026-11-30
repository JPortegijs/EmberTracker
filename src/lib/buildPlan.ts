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
  { id: "floor", label: "Floor", hint: "Rooms and foundations" },
  { id: "wall", label: "Wall", hint: "Outer and inner walls" },
  { id: "door", label: "Door", hint: "Doorways and gates" },
  { id: "home", label: "Home", hint: "A sheltered bed for one survivor" },
  { id: "workspace", label: "Workspace", hint: "A survivor's crafting station" },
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

export type BuildPlan = { level: AltarLevel; cells: Cells };

/** How many separate rooms of `tile` lie inside the zone: cells that touch along an edge are one room. */
export function countRooms(cells: Cells, tile: Tile, level: AltarLevel) {
  const seen = new Set<string>();
  let rooms = 0;
  for (const [key, t] of Object.entries(cells)) {
    if (t !== tile || seen.has(key) || !inZone(parseKey(key), level)) continue;
    rooms++;
    const stack = [key];
    seen.add(key);
    while (stack.length > 0) {
      const { x, z } = parseKey(stack.pop()!);
      for (const n of [
        { x: x + 1, z },
        { x: x - 1, z },
        { x, z: z + 1 },
        { x, z: z - 1 },
      ]) {
        const k = cellKey(n);
        if (cells[k] === tile && !seen.has(k) && inZone(n, level)) {
          seen.add(k);
          stack.push(k);
        }
      }
    }
  }
  return rooms;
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

export function loadPlan(): BuildPlan {
  try {
    const raw = JSON.parse(localStorage.getItem(PLAN_KEY) ?? "{}");
    const level = ALTAR_LEVELS.some(l => l.level === raw.level) ? (raw.level as AltarLevel) : 1;
    const cells = Object.fromEntries(
      Object.entries(raw.cells ?? {}).filter(([key, tile]) => /^-?\d+,-?\d+$/.test(key) && isTile(tile)),
    ) as Cells;
    return { level, cells };
  } catch {
    return { level: 1, cells: {} };
  }
}

export const savePlan = (plan: BuildPlan) => localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
