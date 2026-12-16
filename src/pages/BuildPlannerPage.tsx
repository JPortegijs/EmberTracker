import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { ChevronLeft, Download, Eraser, Flame, Paintbrush, Redo2, Square, Trash2, Undo2, Upload } from "lucide-react";
import { AltarOverview } from "../components/AltarOverview";
import { useDetailTiles } from "../components/MapView";
import { altarName, altarZone, namedAltars, type NamedAltar } from "../lib/altars";
import { cx } from "../lib/cx";
import { historyReducer, initHistory, type HistoryAction } from "../lib/buildHistory";
import {
  ALTAR_LEVELS,
  altarSize,
  boardPoint,
  CELL_METERS,
  cellKey,
  exportFileName,
  exportPlan,
  FREE_PLAN_KEY,
  halfCells,
  homesInZone,
  importPlan,
  inZone,
  isAltar,
  isEmpty,
  lineCells,
  loadPlan,
  mapTransform,
  parseKey,
  rectCells,
  savePlan,
  tally,
  TILES,
  type AltarLevel,
  type BuildPlan,
  type Cell,
  type Tile,
} from "../lib/buildPlan";
import { useMapImage, type MapImage } from "../lib/mapImage";
import {
  BUILD_MAP_MODES,
  loadBuildBuilt,
  loadBuildMap,
  saveBuildBuilt,
  saveBuildMap,
  type BuildMapMode,
} from "../lib/storage";
import { BUILD_PATH, FREE_PLAN_ID } from "../routes";
import { useGameData } from "../state/GameDataContext";
import { useSaves } from "../state/SavesContext";
import type { BuiltCell, Report } from "../types/report";

type Tool = "brush" | "rectangle";

/** `id` is the survivor's rescue flag, which keys their home in the plan. */
type Survivor = { id: string; name: string; icon: string | null; rescued: boolean };

/** The world's survivors, rescued first. */
function survivorsOf(report: Report | null): Survivor[] {
  const entries = report?.categories.find(c => c.id === "survivors")?.entries ?? [];
  return entries
    .map(e => ({ id: String(e.id), name: e.name, icon: e.icon ?? null, rescued: e.done }))
    .sort((a, b) => Number(b.rescued) - Number(a.rescued) || a.name.localeCompare(b.name));
}

/** A survivor being dragged: where the pointer is on screen, and the cell it would be dropped in (null: none). */
type Drag = { survivor: Survivor; x: number; y: number; cell: Cell | null };

/** The board cell under a point on screen. */
function cellAtPoint(svg: SVGSVGElement | null, clientX: number, clientY: number): Cell | null {
  const m = svg?.getScreenCTM();
  if (!m) return null;
  const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
  return { x: Math.floor(p.x), z: Math.floor(-p.y) };
}

const TOOLS = [
  { id: "brush", label: "Brush", icon: Paintbrush, key: "b" },
  { id: "rectangle", label: "Rectangle", icon: Square, key: "r" },
] as const;

/** Meters from the altar's center to the middle of a cell, as "3 m east". */
function offset(cells: number, positive: string, negative: string) {
  const meters = (cells + 0.5) * CELL_METERS;
  return `${Math.abs(meters)} m ${meters >= 0 ? positive : negative}`;
}

const area = (cells: number) => (cells * CELL_METERS * CELL_METERS).toLocaleString();
const tileLabel = (tile?: Tile) => TILES.find(t => t.id === tile)?.label;

const MAP_OPACITY: Record<BuildMapMode, number> = { off: 0, faint: 0.45, clear: 0.9 };
const MAP_LABELS: Record<BuildMapMode, string> = { off: "Off", faint: "Faint", clear: "Clear" };

/** Shades for the save's buildings, from the lowest top in the zone to the highest. */
const BUILT_SHADES = 4;

/** Meters above or below the altar's center, as "6 m above". */
function heightLabel(meters: number) {
  const m = Math.round(Math.abs(meters));
  return m === 0 ? "level with" : `${m} m ${meters > 0 ? "above" : "below"}`;
}

/**
 * The world's altars on a map, or the plan of one of them (`/character/build/<altar>`). Without altars, and for
 * `FREE_PLAN_ID`, it's the plan that isn't tied to an altar.
 */
export function BuildPlannerPage() {
  const { report } = useSaves();
  const { altar: param } = useParams();
  const altars = useMemo(() => (report ? namedAltars(report) : []), [report]);
  if (param === undefined && report && altars.length > 0) return <AltarOverview report={report} altars={altars} />;
  if (param === undefined || param === FREE_PLAN_ID) {
    return <Planner key={FREE_PLAN_KEY} storageKey={FREE_PLAN_KEY} report={report} altars={altars} />;
  }
  const altar = altars.find(a => a.id === param);
  if (!altar) return <Navigate to={BUILD_PATH} replace />;
  return (
    <Planner
      key={altar.planKey}
      storageKey={altar.planKey}
      seedLevel={altar.planLevel}
      report={report}
      altar={altar}
      altars={altars}
    />
  );
}

function Planner({
  storageKey,
  seedLevel = 1,
  report,
  altar,
  altars,
}: {
  storageKey: string;
  seedLevel?: AltarLevel;
  report: Report | null;
  altar?: NamedAltar;
  altars: NamedAltar[];
}) {
  const [state, dispatch] = useReducer(historyReducer, undefined, () => initHistory(loadPlan(storageKey, seedLevel)));
  const { past, future, before } = state;
  const [tool, setTool] = useState<Tool>("brush");
  /** The tile the left button paints; null is the eraser. */
  const [paint, setPaint] = useState<Tile | null>("home");
  const [hover, setHover] = useState<Cell | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [mapMode, setMapMode] = useState(loadBuildMap);
  const [showBuilt, setShowBuilt] = useState(loadBuildBuilt);
  const image = useMapImage(altar ? report : null);
  const { plan } = state;
  const { level, cells } = plan;
  const built = useMemo(() => altar?.built ?? [], [altar]);
  const builtAt = useMemo(() => new Map(built.map(c => [cellKey(c), c])), [built]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [transfer, setTransfer] = useState<{ ok: boolean; text: string } | null>(null);
  const planName = altar ? altarName(altar) : null;
  const svg = useRef<SVGSVGElement>(null);
  const survivors = useMemo(() => survivorsOf(report), [report]);
  const survivorById = useMemo(() => new Map(survivors.map(s => [s.id, s])), [survivors]);
  /** Where the world's other altars have survivors living, by survivor. */
  const elsewhere = useMemo(() => {
    const at = new Map<string, string>();
    for (const a of altars) {
      if (a.id === altar?.id) continue;
      for (const h of homesInZone(loadPlan(a.planKey, a.planLevel))) at.set(h.survivor, altarName(a));
    }
    return at;
  }, [altars, altar]);
  const housed = useMemo(() => new Map(homesInZone(plan).map(h => [h.survivor, h.cell])), [plan]);
  const residentAt = useMemo(() => new Map([...housed].map(([id, c]) => [cellKey(c), id])), [housed]);

  const [drag, setDrag] = useState<Drag | null>(null);
  const dragged = drag?.survivor;
  useEffect(() => {
    if (!dragged) return;
    const target = (e: PointerEvent) => {
      const c = cellAtPoint(svg.current, e.clientX, e.clientY);
      return c && inZone(c, level) && !isAltar(c) ? c : null;
    };
    const onMove = (e: PointerEvent) => setDrag(d => d && { ...d, x: e.clientX, y: e.clientY, cell: target(e) });
    const onUp = (e: PointerEvent) => {
      setDrag(null);
      const cell = target(e);
      // Dropped off the grid: a survivor dragged from it moves out, one dragged from the list stays out.
      if (cell || housed.has(dragged.id)) dispatch({ type: "home", survivor: dragged.id, cell });
    };
    const onCancel = () => setDrag(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrag(null);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
    };
  }, [dragged, level, housed]);
  const startDrag = (survivor: Survivor, e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setDrag({ survivor, x: e.clientX, y: e.clientY, cell: null });
  };

  const onExport = () => {
    const source = { name: planName };
    const url = URL.createObjectURL(new Blob([exportPlan(plan, source)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = exportFileName(source);
    link.click();
    // Revoking straight away can cancel the download before the webview has read the file.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setTransfer({ ok: true, text: `Saved as ${link.download} in your downloads.` });
  };

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const { plan: imported, source } = importPlan(await file.text());
      dispatch({ type: "replace", plan: imported });
      const from = source.name ? `the plan for ${source.name}` : "the free plan";
      setTransfer({ ok: true, text: `Imported ${from}. Undo brings back what was here.` });
    } catch (e) {
      setTransfer({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  };

  useEffect(() => {
    if (!before) savePlan(state.plan, storageKey);
  }, [state.plan, before, storageKey]);
  useEffect(() => saveBuildMap(mapMode), [mapMode]);
  useEffect(() => saveBuildBuilt(showBuilt), [showBuilt]);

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
  const hoverBuilt = hover && showBuilt ? builtAt.get(cellKey(hover)) : undefined;
  const hoverResident = hover && survivorById.get(residentAt.get(cellKey(hover)) ?? "");
  const residents = [...housed].map(([id, cell]) => ({
    cell,
    survivor: survivorById.get(id) ?? { id, name: "A survivor from another world", icon: null, rescued: false },
  }));
  const builtTop = built.length > 0 ? Math.max(...built.map(c => c.top)) : 0;

  return (
    <div className="build-page">
      <Board
        svg={svg}
        plan={plan}
        dispatch={dispatch}
        residents={residents}
        drag={drag}
        startDrag={startDrag}
        tool={tool}
        paint={paint}
        hover={hover}
        setHover={setHover}
        rect={rect}
        setRect={setRect}
        site={
          altar && {
            altar,
            altars,
            image: image && report && mapMode !== "off" ? image : null,
            scale: report?.catalog.mapScale ?? 0,
            opacity: MAP_OPACITY[mapMode],
            built: showBuilt ? built : [],
          }
        }
      />
      <aside className="panel build-page__side">
        <div className="build-page__side-body">
          {altars.length > 0 && (
            <div className="build-group">
              <Link className="button button--text build-back" to={BUILD_PATH}>
                <ChevronLeft size={14} /> All altars
              </Link>
              {altar ? (
                <>
                  <div className="build-altar__title">{altarName(altar)}</div>
                  <p className="copy copy--fine">
                    In the save: {altarZone(altar).toLowerCase()}.
                    {altar.level !== null && altar.level !== level && ` This plan is set to level ${level}.`}
                  </p>
                </>
              ) : (
                <>
                  <div className="build-altar__title">Free plan</div>
                  <p className="copy copy--fine">Not tied to an altar, so there's no map behind it.</p>
                </>
              )}
            </div>
          )}

          {altar && (
            <div className="build-group">
              <div className="build-group__head">
                <span className="eyebrow">Terrain</span>
                {image === undefined && <span className="build-group__note">Drawing…</span>}
                {image === null && <span className="build-group__note">No map in the game data</span>}
              </div>
              <div className="segmented">
                {BUILD_MAP_MODES.map(m => (
                  <button
                    key={m}
                    className={cx("segmented__option", m === mapMode && "segmented__option--active")}
                    onClick={() => setMapMode(m)}
                  >
                    <span className="segmented__label">{MAP_LABELS[m]}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {altar && (
            <div className="build-group">
              <div className="build-group__head">
                <span className="eyebrow">Built in the save</span>
                {built.length > 0 && <span className="build-group__note">{area(built.length)} m²</span>}
              </div>
              {built.length > 0 ? (
                <>
                  <div className="segmented">
                    {[false, true].map(show => (
                      <button
                        key={String(show)}
                        className={cx("segmented__option", show === showBuilt && "segmented__option--active")}
                        onClick={() => setShowBuilt(show)}
                      >
                        <span className="segmented__label">{show ? "Show" : "Hide"}</span>
                      </button>
                    ))}
                  </div>
                  <p className="copy copy--fine">
                    {built.length.toLocaleString()} {built.length === 1 ? "cell holds" : "cells hold"} building blocks,
                    reaching {heightLabel(builtTop)} the altar. The lighter a cell, the higher it's built.
                  </p>
                </>
              ) : (
                <p className="copy copy--fine">No building blocks in this zone yet.</p>
              )}
            </div>
          )}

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
              A {size} × {size} m build zone: {2 * half} × {2 * half} cells of {CELL_METERS} m, with the altar in the
              middle.
            </p>
          </div>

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

          <div className="build-group">
            <div className="build-group__head">
              <span className="eyebrow">Homes</span>
              {survivors.length > 0 && (
                <span className="build-group__note">
                  {housed.size} of {survivors.length} housed
                </span>
              )}
            </div>
            {survivors.length > 0 ? (
              <>
                <div className="build-survivors">
                  {survivors.map(s => {
                    const away = !housed.has(s.id) ? elsewhere.get(s.id) : undefined;
                    return (
                      <button
                        key={s.id}
                        className={cx(
                          "build-survivor",
                          housed.has(s.id) && "build-survivor--housed",
                          !s.rescued && "build-survivor--missing",
                          drag?.survivor.id === s.id && "build-survivor--dragging",
                        )}
                        title={[
                          s.name,
                          !s.rescued && "not rescued yet",
                          housed.has(s.id) ? "has a home here" : away && `lives at ${away}`,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                        onPointerDown={e => startDrag(s, e)}
                      >
                        <Avatar survivor={s} />
                        <span className="build-survivor__name">{s.name}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="copy copy--fine">
                  Drag a survivor onto a cell to make it their home, and again to move them. Drag them off the grid or
                  right-click them to take them out. Faded survivors aren't rescued yet.
                </p>
              </>
            ) : (
              <p className="copy copy--fine">Pick a save to place your survivors' homes.</p>
            )}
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
              disabled={isEmpty(plan)}
              title="Clear the whole plan; Undo brings it back"
              onClick={() => dispatch({ type: "clear" })}
            >
              <Trash2 size={14} /> Clear
            </button>
          </div>

          <div className="build-actions">
            <button
              className="button button--secondary build-actions__button"
              title="Save this plan as a file, to import on another PC"
              onClick={onExport}
            >
              <Download size={14} /> Export
            </button>
            <button
              className="button button--secondary build-actions__button"
              title="Replace this plan with an exported one; Undo brings it back"
              onClick={() => fileInput.current?.click()}
            >
              <Upload size={14} /> Import
            </button>
            <input
              ref={fileInput}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={e => {
                void onImport(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
          {transfer && <p className={cx("notice", transfer.ok ? "notice--info" : "notice--error")}>{transfer.text}</p>}

          <p className="build-readout">
            {rect ? (
              <>{rectSize(rect.from, rect.to)}</>
            ) : hover ? (
              <>
                {(hoverTile || hoverResident) && (
                  <b className="build-readout__name">
                    {[hoverTile, hoverResident && `${hoverResident.name}'s home`].filter(Boolean).join(" · ")}
                  </b>
                )}
                {offset(hover.x, "east", "west")}, {offset(hover.z, "north", "south")} of the altar
                {hoverBuilt && <>, built up to {heightLabel(hoverBuilt.top)} it</>}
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
            North is up. Thin lines mark every {CELL_METERS} m, the brighter ones every {5 * CELL_METERS} m. Drag to
            paint, and use 1–{TILES.length} to pick a tile, E for the eraser, B and R for the tools.
            {survivors.length > 0 && " Drag a survivor onto the grid to give them a home."}
            {altar && " Dashed squares are the zones of your other altars nearby."} The plan is kept on this PC; Export
            and Import take it to another.
          </p>
        </div>
      </aside>
      {drag && (
        <div className="build-drag" style={{ left: drag.x, top: drag.y }}>
          <Avatar survivor={drag.survivor} />
        </div>
      )}
    </div>
  );
}

/** A survivor's portrait in a circle, or their initial without one. */
function Avatar({ survivor }: { survivor: Survivor }) {
  const { iconUrl } = useGameData();
  const [broken, setBroken] = useState(false);
  const src = survivor.icon && !broken ? iconUrl(survivor.icon) : null;
  return (
    <span className="build-avatar">
      {src ? (
        <img src={src} alt="" draggable={false} onError={() => setBroken(true)} />
      ) : (
        <span className="build-avatar__initial">{survivor.name[0]}</span>
      )}
    </span>
  );
}

function rectSize(a: Cell, b: Cell) {
  const w = (Math.abs(a.x - b.x) + 1) * CELL_METERS;
  const d = (Math.abs(a.z - b.z) + 1) * CELL_METERS;
  return `${w} × ${d} m, ${(w * d).toLocaleString()} m²`;
}

type Rect = { from: Cell; to: Cell; tile: Tile | null };

/**
 * The altar a plan is for, with the world's other altars, the map to draw behind it (null when hidden) and the
 * buildings to draw from the save (none when hidden).
 */
type Site = {
  altar: NamedAltar;
  altars: NamedAltar[];
  image: MapImage | null;
  scale: number;
  opacity: number;
  built: BuiltCell[];
};

/** The save's buildings as cells shaded by how high they reach, lighter for higher. */
function Built({ cells }: { cells: BuiltCell[] }) {
  const paths = useMemo(() => {
    const tops = cells.map(c => c.top);
    const low = Math.min(...tops);
    const span = Math.max(...tops) - low;
    const d = Array.from({ length: BUILT_SHADES }, () => "");
    for (const c of cells) {
      const shade = span > 0 ? Math.min(BUILT_SHADES - 1, Math.floor(((c.top - low) / span) * BUILT_SHADES)) : 0;
      d[shade] += `M${c.x} ${-c.z - 1}h1v1h-1z`;
    }
    return d;
  }, [cells]);
  return (
    <g className="build-board__built">
      {paths.map((d, i) => d && <path key={i} d={d} fillOpacity={0.3 + (0.55 * i) / (BUILT_SHADES - 1)} />)}
    </g>
  );
}

/** The map around the altar, in map cells, with its detail tiles over the board when the game data has them. */
function Terrain({
  image,
  scale,
  altar,
  reach,
}: {
  image: MapImage;
  scale: number;
  altar: NamedAltar;
  /** Half the visible width and height, in cells. */
  reach: { x: number; y: number };
}) {
  const { size, detail } = image;
  const t = mapTransform(altar.pos, scale, size);
  const tileCells = detail ? size / detail.tiles : 0;
  const keys = useMemo(() => {
    if (!detail) return [];
    const span = (offset: number, reach: number) => [
      Math.max(0, Math.floor((-reach - offset) / t.unit / tileCells)),
      Math.min(detail.tiles - 1, Math.floor((reach - offset) / t.unit / tileCells)),
    ];
    const [[c0, c1], [r0, r1]] = [span(t.x, reach.x), span(t.y, reach.y)];
    const list: string[] = [];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) list.push(`${c},${r}`);
    return list;
  }, [detail, reach.x, reach.y, t.x, t.y, t.unit, tileCells]);
  const tiles = useDetailTiles(detail, keys);
  return (
    <g transform={`translate(${t.x} ${t.y}) scale(${t.unit})`}>
      <image
        href={image.layers.revealed}
        width={size}
        height={size}
        preserveAspectRatio="none"
        className={cx("map-view__image", image.terrain && "map-view__image--smooth")}
      />
      {tiles.map(({ key, layers }) => {
        const [column, row] = key.split(",").map(Number);
        return (
          <image
            key={key}
            href={layers.revealed}
            x={column * tileCells}
            y={row * tileCells}
            width={tileCells}
            height={tileCells}
            preserveAspectRatio="none"
            className="map-view__image map-view__image--smooth"
          />
        );
      })}
    </g>
  );
}

/** Survivors living on the board, drawn as portraits that can be dragged to another cell. */
function Residents({
  residents,
  drag,
  startDrag,
  dispatch,
}: {
  residents: { cell: Cell; survivor: Survivor }[];
  drag: Drag | null;
  startDrag: (s: Survivor, e: React.PointerEvent) => void;
  dispatch: React.Dispatch<HistoryAction>;
}) {
  const { iconUrl } = useGameData();
  return (
    <g className="build-board__residents">
      <clipPath id="build-resident-clip">
        <circle r={0.42} />
      </clipPath>
      {residents.map(({ cell, survivor }) => {
        const src = survivor.icon && iconUrl(survivor.icon);
        return (
          <g
            key={survivor.id}
            className={cx(
              "build-board__resident",
              drag?.survivor.id === survivor.id && "build-board__resident--dragging",
            )}
            transform={`translate(${cell.x + 0.5} ${-cell.z - 0.5})`}
            onPointerDown={e => {
              if (e.button === 2) {
                e.stopPropagation();
                dispatch({ type: "home", survivor: survivor.id, cell: null });
              } else startDrag(survivor, e);
            }}
            data-tip={survivor.name}
          >
            <circle className="build-board__resident-back" r={0.46} />
            {src ? (
              <image
                href={src}
                x={-0.42}
                y={-0.42}
                width={0.84}
                height={0.84}
                preserveAspectRatio="xMidYMin slice"
                clipPath="url(#build-resident-clip)"
              />
            ) : (
              <text
                className="build-board__resident-initial"
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={0.5}
              >
                {survivor.name[0]}
              </text>
            )}
            <circle className="build-board__resident-ring" r={0.44} vectorEffect="non-scaling-stroke" />
          </g>
        );
      })}
    </g>
  );
}

function Board({
  svg,
  plan,
  dispatch,
  residents,
  drag,
  startDrag,
  tool,
  paint,
  hover,
  setHover,
  rect,
  setRect,
  site,
}: {
  svg: React.RefObject<SVGSVGElement>;
  plan: BuildPlan;
  dispatch: React.Dispatch<HistoryAction>;
  residents: { cell: Cell; survivor: Survivor }[];
  drag: Drag | null;
  startDrag: (s: Survivor, e: React.PointerEvent) => void;
  tool: Tool;
  paint: Tile | null;
  hover: Cell | null;
  setHover: (c: Cell | null) => void;
  rect: Rect | null;
  setRect: (r: Rect | null) => void;
  site?: Site;
}) {
  const { level, cells } = plan;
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
  const cellAt = (e: React.PointerEvent) => cellAtPoint(svg.current, e.clientX, e.clientY);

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
    const over = inZone(c, level) ? c : null;
    // Most moves stay within a cell; a new object each time would re-render the whole planner.
    if (over?.x !== hover?.x || over?.z !== hover?.z) setHover(over);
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
  const extent = half + margin;
  // The square viewBox is centered in the element, so a wide or tall board shows more on two sides.
  const [aspect, setAspect] = useState(1);
  useLayoutEffect(() => {
    const el = svg.current;
    if (!el) return;
    const measure = () => {
      const { width, height } = el.getBoundingClientRect();
      if (width > 0 && height > 0) setAspect(width / height);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [svg]);
  /** Half the visible width and height, in cells, with a little to spare for rounding. */
  const reach = { x: extent * Math.max(1, aspect) + 1, y: extent * Math.max(1, 1 / aspect) + 1 };
  const neighbours = site
    ? site.altars
        .filter(a => a.id !== site.altar.id)
        .map(a => ({ altar: a, ...boardPoint(a.pos, site.altar.pos), half: a.size / 2 / CELL_METERS }))
        .filter(n => Math.abs(n.x) - n.half < reach.x && Math.abs(n.y) - n.half < reach.y)
    : [];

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
        {site?.image && site.scale > 0 && (
          <g className="build-board__map" opacity={site.opacity}>
            <Terrain image={site.image} scale={site.scale} altar={site.altar} reach={reach} />
            <path
              className="build-board__outside"
              fillRule="evenodd"
              d={`M${-reach.x} ${-reach.y}h${2 * reach.x}v${2 * reach.y}h${-2 * reach.x}z M${-half} ${-half}v${2 * half}h${2 * half}v${-2 * half}z`}
            />
          </g>
        )}
        {neighbours.map(n => (
          <g key={n.altar.id} className="build-board__neighbour">
            <rect
              x={n.x - n.half}
              y={n.y - n.half}
              width={2 * n.half}
              height={2 * n.half}
              vectorEffect="non-scaling-stroke"
            />
            <rect x={n.x - 1} y={n.y - 1} width={2} height={2} vectorEffect="non-scaling-stroke" />
          </g>
        ))}
        {site && site.built.length > 0 && <Built cells={site.built} />}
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
        <Residents residents={residents} drag={drag} startDrag={startDrag} dispatch={dispatch} />
        {drag?.cell && (
          <rect
            className="build-board__drop"
            x={drag.cell.x}
            y={-drag.cell.z - 1}
            width={1}
            height={1}
            vectorEffect="non-scaling-stroke"
          />
        )}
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
        {hover && !rect && !drag && (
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
