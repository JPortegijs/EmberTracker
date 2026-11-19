import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { useNavigate } from "react-router";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { cx } from "../lib/cx";
import type { MapImage } from "../lib/mapImage";
import type { Pos } from "../types/report";

/** `label` is the tooltip; `name`, when given, is written next to the marker once zoomed in. */
export type MapMarker = { key: string; pos: Pos; done: boolean; label: string; name?: string; to?: string };

/** What the player asked for: the centre and width of the view, in map cells. */
type Wanted = { cx: number; cy: number; w: number };
/** What is shown: the visible rectangle, in map cells. */
type View = { x: number; y: number; w: number; h: number };
/** The element's size in pixels. */
type Box = { width: number; height: number };

const MIN_ZOOM_CELLS = 40;
/** Marker names are written when at most this many markers are in view... */
const MAX_NAMED_MARKERS = 60;
/** ...and the view shows at most this share of the map's area. */
const NAMES_FROM_ZOOM = 0.25;
/** Biome names are written while the view shows at least this share of the map's area. */
const REGIONS_FROM_ZOOM = 0.09;
const ZOOM_STEP = 1.5;
/** Pointer movement, in pixels, after which a press is a drag rather than a click. */
const DRAG_THRESHOLD = 4;
/** On-screen sizes, in pixels. */
const MARKER_PX = 5;
const NAME_PX = 14;
const REGION_PX = 20;

/** The view around `places`, with some room around them; the whole map without places. */
function fit(places: Pos[], size: number, scale: number, ratio: number): Wanted {
  if (places.length === 0) return { cx: size / 2, cy: size / 2, w: size * Math.max(1, 1 / ratio) };
  const xs = places.map(p => p[0] / scale);
  const ys = places.map(p => size - p[1] / scale);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = Math.max(size / 8, (maxX - minX) * 1.4, ((maxY - minY) * 1.4) / ratio);
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w };
}

/** Along one axis: the start of a `length` long view centred on `centre`, kept on the map or centring the map. */
const place = (centre: number, length: number, size: number) =>
  length >= size ? (size - length) / 2 : Math.min(size - length, Math.max(0, centre - length / 2));

/** The visible rectangle for `wanted`, zoomed out no further than the whole map and kept over it. */
function show(wanted: Wanted, size: number, ratio: number): View {
  const w = Math.min(size * Math.max(1, 1 / ratio), Math.max(MIN_ZOOM_CELLS, wanted.w));
  const h = w * ratio;
  return { x: place(wanted.cx, w, size), y: place(wanted.cy, h, size), w, h };
}

const centreOf = (v: View): Wanted => ({ cx: v.x + v.w / 2, cy: v.y + v.h / 2, w: v.w });

/**
 * The map image with markers, zoomed by changing the SVG's viewBox. The view is in map cells: `scale` metres each,
 * row 0 in the north. `biomes` names the image's regions, in report biome order. `fill` makes it fill its container.
 */
export function MapView({ image, scale, markers, biomes, focus, compact, fill }: {
  image: MapImage; scale: number; markers: MapMarker[]; biomes?: string[]; focus?: Pos[]; compact?: boolean; fill?: boolean;
}) {
  const navigate = useNavigate();
  const { size } = image;
  const svg = useRef<SVGSVGElement>(null);
  const [box, setBox] = useState<Box>({ width: 1, height: 1 });
  // Null follows `focus`, so the fitted view adapts when the element is resized.
  const [wanted, setWanted] = useState<Wanted | null>(null);
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean } | null>(null);

  const focusKey = JSON.stringify(focus ?? []);
  useEffect(() => setWanted(null), [focusKey, size, scale]);

  useLayoutEffect(() => {
    const el = svg.current;
    if (!el) return;
    const measure = () => {
      const { width, height } = el.getBoundingClientRect();
      if (width > 0 && height > 0) setBox(b => b.width === width && b.height === height ? b : { width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const ratio = box.height / box.width;
  const view = show(wanted ?? fit(JSON.parse(focusKey) as Pos[], size, scale, ratio), size, ratio);
  const perPixel = view.w / box.width;

  const toMap = (clientX: number, clientY: number) => {
    const rect = svg.current!.getBoundingClientRect();
    return { x: view.x + (clientX - rect.left) * perPixel, y: view.y + (clientY - rect.top) * perPixel };
  };
  const zoom = (factor: number, at?: { x: number; y: number }) => {
    const centre = at ?? { x: view.x + view.w / 2, y: view.y + view.h / 2 };
    const next = show({ ...centreOf(view), w: view.w * factor }, size, ratio);
    const k = next.w / view.w;
    setWanted({ cx: centre.x - (centre.x - view.x) * k + next.w / 2, cy: centre.y - (centre.y - view.y) * k + next.h / 2, w: next.w });
  };

  // React's wheel listener is passive, so it can't stop the page from scrolling.
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom(e.deltaY > 0 ? ZOOM_STEP : 1 / ZOOM_STEP, toMap(e.clientX, e.clientY));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    drag.current = { x: e.clientX, y: e.clientY, view, moved: false };
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
    if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    if (!d.moved) svg.current!.setPointerCapture(e.pointerId);
    d.moved = true;
    const start = centreOf(d.view);
    setWanted({ ...start, cx: start.cx - dx * perPixel, cy: start.cy - dy * perPixel });
  };
  const onPointerUp = () => {
    // Clear after the click event that follows, so a drag doesn't open a marker.
    setTimeout(() => { drag.current = null; });
  };
  const open = (m: MapMarker) => {
    if (m.to && !drag.current?.moved) navigate(m.to);
  };

  const r = Math.max(MARKER_PX * perPixel, 1.2);
  const at = (m: MapMarker) => ({ x: m.pos[0] / scale, y: size - m.pos[1] / scale });
  const inView = ({ x, y }: { x: number; y: number }) => x >= view.x && x <= view.x + view.w && y >= view.y && y <= view.y + view.h;
  const shown = (Math.min(view.w, size) * Math.min(view.h, size)) / (size * size);
  const named = shown <= NAMES_FROM_ZOOM ? markers.filter(m => m.name && inView(at(m))) : [];
  const showNames = named.length > 0 && named.length <= MAX_NAMED_MARKERS;
  const showRegions = biomes && shown >= REGIONS_FROM_ZOOM;
  return <div className={cx("map-view", compact && "map-view--compact", fill && "map-view--fill")}>
    <svg ref={svg} className={cx("map-view__canvas", drag.current?.moved && "map-view__canvas--dragging")}
      viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
      <image href={image.url} x={0} y={0} width={size} height={size} preserveAspectRatio="none"
        className={cx("map-view__image", image.terrain && "map-view__image--smooth")} />
      {showRegions && image.regions.map(g => biomes[g.biome] && <text key={g.biome} x={g.x} y={g.y} fontSize={REGION_PX * perPixel}
        className="map-view__region">{biomes[g.biome]}</text>)}
      {markers.map(m => <circle key={m.key} cx={at(m).x} cy={at(m).y} r={r} strokeWidth={r / 3}
        className={cx("map-view__marker", m.done && "map-view__marker--done", m.to && "map-view__marker--link")}
        onClick={() => open(m)}>
        <title>{m.label}</title>
      </circle>)}
      {showNames && named.map(m => <text key={m.key} x={at(m).x + r * 1.8} y={at(m).y} fontSize={NAME_PX * perPixel}
        strokeWidth={NAME_PX * perPixel / 4} className="map-view__name">{m.name}</text>)}
    </svg>
    <div className="map-view__controls">
      <button className="map-view__button" onClick={() => zoom(1 / ZOOM_STEP)} title="Zoom in"><Plus size={16} /></button>
      <button className="map-view__button" onClick={() => zoom(ZOOM_STEP)} title="Zoom out"><Minus size={16} /></button>
      <button className="map-view__button" onClick={() => setWanted(null)} title="Reset view"><RotateCcw size={15} /></button>
    </div>
  </div>;
}
