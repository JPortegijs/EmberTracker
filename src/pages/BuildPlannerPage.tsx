import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Eraser, Flame, Paintbrush, Redo2, Square, Trash2, Undo2 } from "lucide-react";
import { cx } from "../lib/cx";
import { historyReducer, initHistory, type HistoryAction } from "../lib/buildHistory";
import {
  ALTAR_LEVELS,
  altarSize,
  CELL_METRES,
  cellKey,
  countRooms,
  halfCells,
  inZone,
  lineCells,
  parseKey,
  rectCells,
  savePlan,
  tally,
  TILES,
  type BuildPlan,
  type Cell,
  type Tile,
} from "../lib/buildPlan";
import { useSaves } from "../state/SavesContext";

type Tool = "brush" | "rectangle";

const TOOLS = [
  { id: "brush", label: "Brush", icon: Paintbrush, key: "b" },
  { id: "rectangle", label: "Rectangle", icon: Square, key: "r" },
] as const;

/** Metres from the altar's centre to the middle of a cell, as "3 m east". */
function offset(cells: number, positive: string, negative: string) {
  const metres = (cells + 0.5) * CELL_METRES;
  return `${Math.abs(metres)} m ${metres >= 0 ? positive : negative}`;
}

const area = (cells: number) => (cells * CELL_METRES * CELL_METRES).toLocaleString();
const tileLabel = (tile?: Tile) => TILES.find(t => t.id === tile)?.label;

export function BuildPlannerPage() {
  const [state, dispatch] = useReducer(historyReducer, undefined, () => initHistory());
  const { past, future, before } = state;
  const [tool, setTool] = useState<Tool>("brush");
  /** The tile the left button paints; null is the eraser. */
  const [paint, setPaint] = useState<Tile | null>("floor");
  const [hover, setHover] = useState<Cell | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const { plan } = state;
  const { level, cells } = plan;

  useEffect(() => {
    if (!before) savePlan(state.plan);
  }, [state.plan, before]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && (key === "y" || (key === "z" && e.shiftKey))) dispatch({ type: "redo" });
      else if (mod && key === "z") dispatch({ type: "undo" });
      else if (mod || e.altKey) return;
      else if (key === "e") setPaint(null);
      else if (/^[1-9]$/.test(key) && TILES[Number(key) - 1]) setPaint(TILES[Number(key) - 1].id);
      else {
        const t = TOOLS.find(t => t.key === key);
        if (!t) return;
        setTool(t.id);
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const { counts, hidden } = useMemo(() => tally(cells, level), [cells, level]);
  const painted = TILES.reduce((n, t) => n + counts[t.id], 0);
  const half = halfCells(level);
  const zoneCells = (2 * half) ** 2 - 4;
  const size = altarSize(level);
  const hoverTile = hover && tileLabel(cells[cellKey(hover)]);

  return (
    <div className="build-page">
      <Board
        plan={plan}
        dispatch={dispatch}
        tool={tool}
        paint={paint}
        hover={hover}
        setHover={setHover}
        rect={rect}
        setRect={setRect}
      />
      <aside className="panel build-page__side">
        <div className="build-page__side-body">
          <div className="build-group">
            <div className="eyebrow">Altar level</div>
            <div className="segmented">
              {ALTAR_LEVELS.map(l => (
                <button
                  key={l.level}
                  title={`${l.size} × ${l.size} m`}
                  className={cx("segmented__option", l.level === level && "segmented__option--active")}
                  onClick={() => dispatch({ type: "level", level: l.level })}
                >
                  <span className="segmented__label">{l.level}</span>
                </button>
              ))}
            </div>
            <p className="copy copy--fine">
              A {size} × {size} m build zone: {2 * half} × {2 * half} cells of {CELL_METRES} m, with the altar in the
              middle.
            </p>
          </div>

          <Survivors plan={plan} />

          <div className="build-group">
            <div className="eyebrow">Tool</div>
            <div className="segmented">
              {TOOLS.map(t => (
                <button
                  key={t.id}
                  title={`${t.label} (${t.key.toUpperCase()})`}
                  className={cx("segmented__option", "build-tool", t.id === tool && "segmented__option--active")}
                  onClick={() => setTool(t.id)}
                >
                  <t.icon size={14} />
                  <span className="segmented__label">{t.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="build-group">
            <div className="build-group__head">
              <span className="eyebrow">Tiles</span>
              <span className="build-group__note">
                {area(painted)} of {area(zoneCells)} m²
              </span>
            </div>
            <div className="build-palette">
              {TILES.map((t, i) => (
                <button
                  key={t.id}
                  title={`${t.label} (${i + 1})`}
                  className={cx(
                    "build-palette__item",
                    `build-tile--${t.id}`,
                    paint === t.id && "build-palette__item--active",
                  )}
                  onClick={() => setPaint(t.id)}
                >
                  <span className="build-palette__swatch" />
                  <span className="build-palette__text">
                    <span className="build-palette__name">{t.label}</span>
                    <span className="build-palette__hint">{t.hint}</span>
                  </span>
                  <span className="build-palette__value">{counts[t.id] > 0 ? `${area(counts[t.id])} m²` : ""}</span>
                </button>
              ))}
              <button
                title="Eraser (E)"
                className={cx("build-palette__item", paint === null && "build-palette__item--active")}
                onClick={() => setPaint(null)}
              >
                <Eraser className="build-palette__swatch build-palette__swatch--icon" size={16} />
                <span className="build-palette__text">
                  <span className="build-palette__name">Eraser</span>
                  <span className="build-palette__hint">Or drag with the right button</span>
                </span>
              </button>
            </div>
          </div>

          <div className="build-actions">
            <button
              className="button button--secondary build-actions__button"
              disabled={past.length === 0}
              title="Undo (Ctrl+Z)"
              onClick={() => dispatch({ type: "undo" })}
            >
              <Undo2 size={14} /> Undo
            </button>
            <button
              className="button button--secondary build-actions__button"
              disabled={future.length === 0}
              title="Redo (Ctrl+Y)"
              onClick={() => dispatch({ type: "redo" })}
            >
              <Redo2 size={14} /> Redo
            </button>
            <button
              className="button button--secondary build-actions__button"
              disabled={Object.keys(cells).length === 0}
              title="Clear the whole plan; Undo brings it back"
              onClick={() => dispatch({ type: "clear" })}
            >
              <Trash2 size={14} /> Clear
            </button>
          </div>

          <p className="build-readout">
            {rect ? (
              <>{rectSize(rect.from, rect.to)}</>
            ) : hover ? (
              <>
                {hoverTile && <b className="build-readout__name">{hoverTile}</b>}
                {offset(hover.x, "east", "west")}, {offset(hover.z, "north", "south")} of the altar
              </>
            ) : (
              <>Point at the grid to see where you are.</>
            )}
          </p>
          {hidden > 0 && (
            <p className="notice notice--info">
              {hidden.toLocaleString()} painted {hidden === 1 ? "cell lies" : "cells lie"} outside a level {level}{" "}
              altar's zone. They're kept, and come back when you raise the level.
            </p>
          )}
          <p className="copy copy--fine">
            North is up. Thin lines mark every {CELL_METRES} m, the brighter ones every {5 * CELL_METRES} m. Drag to
            paint, and use 1–{TILES.length} to pick a tile, E for the eraser, B and R for the tools. The plan is kept on
            this PC.
          </p>
        </div>
      </aside>
    </div>
  );
}

/** Homes and workspaces in the plan, against the survivors of the selected world. */
function Survivors({ plan }: { plan: BuildPlan }) {
  const { report } = useSaves();
  const homes = useMemo(() => countRooms(plan.cells, "home", plan.level), [plan]);
  const workspaces = useMemo(() => countRooms(plan.cells, "workspace", plan.level), [plan]);
  const survivors = report?.categories.find(c => c.id === "survivors");
  const total = survivors?.total ?? null;

  return (
    <div className="build-group">
      <div className="eyebrow">Survivors</div>
      <div className="build-facts">
        <span>
          <b>{homes}</b> {homes === 1 ? "home" : "homes"}
        </span>
        <span>
          <b>{workspaces}</b> {workspaces === 1 ? "workspace" : "workspaces"}
        </span>
      </div>
      <p className={cx("copy copy--fine", total !== null && homes >= total && "build-facts__ok")}>
        {total === null
          ? "Select a world save to compare the homes with its survivors."
          : homes >= total
            ? `A home for each of the ${total} survivors in the game, ${survivors!.found ?? 0} of them rescued in this world.`
            : `${total - homes} more ${total - homes === 1 ? "home" : "homes"} for all ${total} survivors in the game; ${survivors!.found ?? 0} are rescued in this world.`}
      </p>
    </div>
  );
}

function rectSize(a: Cell, b: Cell) {
  const w = (Math.abs(a.x - b.x) + 1) * CELL_METRES;
  const d = (Math.abs(a.z - b.z) + 1) * CELL_METRES;
  return `${w} × ${d} m, ${(w * d).toLocaleString()} m²`;
}

type Rect = { from: Cell; to: Cell; tile: Tile | null };

function Board({
  plan,
  dispatch,
  tool,
  paint,
  hover,
  setHover,
  rect,
  setRect,
}: {
  plan: BuildPlan;
  dispatch: React.Dispatch<HistoryAction>;
  tool: Tool;
  paint: Tile | null;
  hover: Cell | null;
  setHover: (c: Cell | null) => void;
  rect: Rect | null;
  setRect: (r: Rect | null) => void;
}) {
  const { level, cells } = plan;
  const svg = useRef<SVGSVGElement>(null);
  /** The brush's last cell, so the next one is joined to it by a line. */
  const last = useRef<Cell | null>(null);
  const strokeTile = useRef<Tile | null>(null);
  /** Pointer events can come faster than renders, so the handlers read the rectangle from here rather than `rect`. */
  const liveRect = useRef(rect);
  const updateRect = (r: Rect | null) => {
    liveRect.current = r;
    setRect(r);
  };
  const half = halfCells(level);

  // Cell (x, z) covers x to x + 1 eastwards and z to z + 1 northwards; SVG's y grows downwards, so it's drawn at -z - 1.
  const cellAt = (e: React.PointerEvent): Cell | null => {
    const m = svg.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: Math.floor(p.x), z: Math.floor(-p.y) };
  };

  const paths = useMemo(() => {
    const d = Object.fromEntries(TILES.map(t => [t.id, ""])) as Record<Tile, string>;
    for (const [key, tile] of Object.entries(cells)) {
      const c = parseKey(key);
      if (inZone(c, level)) d[tile] += `M${c.x} ${-c.z - 1}h1v1h-1z`;
    }
    return d;
  }, [cells, level]);

  const lines = useMemo(() => Array.from({ length: 2 * half + 1 }, (_, i) => i - half), [half]);

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.button !== 2) return;
    const c = cellAt(e);
    if (!c || !inZone(c, level)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const tile = e.button === 2 ? null : paint;
    strokeTile.current = tile;
    dispatch({ type: "begin" });
    if (tool === "brush") {
      last.current = c;
      dispatch({ type: "paint", cells: [c], tile });
    } else {
      updateRect({ from: c, to: c, tile });
    }
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const c = cellAt(e);
    if (!c) return;
    setHover(inZone(c, level) ? c : null);
    if (last.current && (c.x !== last.current.x || c.z !== last.current.z)) {
      dispatch({ type: "paint", cells: lineCells(last.current, c), tile: strokeTile.current });
      last.current = c;
    }
    const r = liveRect.current;
    const to = clamp(c, half);
    if (r && (to.x !== r.to.x || to.z !== r.to.z)) updateRect({ ...r, to });
  };

  const onPointerUp = () => {
    const r = liveRect.current;
    if (r) dispatch({ type: "paint", cells: rectCells(r.from, r.to), tile: r.tile });
    if (last.current || r) dispatch({ type: "end" });
    last.current = null;
    updateRect(null);
  };

  // A rectangle is only painted on release, so Escape can drop it.
  const drawingRect = rect !== null;
  useEffect(() => {
    if (!drawingRect) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      liveRect.current = null;
      setRect(null);
      dispatch({ type: "end" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawingRect, setRect, dispatch]);

  const preview = rect && {
    x: Math.min(rect.from.x, rect.to.x),
    y: -Math.max(rect.from.z, rect.to.z) - 1,
    w: Math.abs(rect.from.x - rect.to.x) + 1,
    h: Math.abs(rect.from.z - rect.to.z) + 1,
  };
  const margin = half / 10;

  return (
    <div className="build-board">
      <svg
        ref={svg}
        className="build-board__canvas"
        viewBox={`${-half - margin} ${-half - margin} ${2 * (half + margin)} ${2 * (half + margin)}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => setHover(null)}
        onContextMenu={e => e.preventDefault()}
      >
        <rect className="build-board__zone" x={-half} y={-half} width={2 * half} height={2 * half} />
        {TILES.map(
          t =>
            paths[t.id] && (
              <path key={t.id} className={cx("build-board__tiles", `build-tile--${t.id}`)} d={paths[t.id]} />
            ),
        )}
        <g className="build-board__grid">
          {lines.map(i => (
            <g key={i} className={cx(i % 5 === 0 && "build-board__line--major", i === 0 && "build-board__line--axis")}>
              <line x1={i} y1={-half} x2={i} y2={half} vectorEffect="non-scaling-stroke" />
              <line x1={-half} y1={i} x2={half} y2={i} vectorEffect="non-scaling-stroke" />
            </g>
          ))}
        </g>
        <rect
          className="build-board__edge"
          x={-half}
          y={-half}
          width={2 * half}
          height={2 * half}
          vectorEffect="non-scaling-stroke"
        />
        <g className="build-board__altar">
          <rect x={-1} y={-1} width={2} height={2} vectorEffect="non-scaling-stroke" />
          <Flame x={-0.7} y={-0.7} width={1.4} height={1.4} strokeWidth={2.2} />
        </g>
        {rect && preview && (
          <rect
            className={cx(
              "build-board__preview",
              rect.tile ? `build-tile--${rect.tile}` : "build-board__preview--erase",
            )}
            x={preview.x}
            y={preview.y}
            width={preview.w}
            height={preview.h}
            vectorEffect="non-scaling-stroke"
          />
        )}
        {hover && !rect && (
          <rect
            className="build-board__hover"
            x={hover.x}
            y={-hover.z - 1}
            width={1}
            height={1}
            vectorEffect="non-scaling-stroke"
          />
        )}
        <text
          className="build-board__north"
          x={0}
          y={-half - margin / 2}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={margin * 0.6}
        >
          N
        </text>
      </svg>
    </div>
  );
}

const clamp = ({ x, z }: Cell, half: number): Cell => ({
  x: Math.max(-half, Math.min(half - 1, x)),
  z: Math.max(-half, Math.min(half - 1, z)),
});
