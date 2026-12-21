import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { cx } from "../lib/cx";
import { Contours } from "./Contours";
import { LOCATION_PX, MAJOR_LANDMARKS, type Landmark } from "../lib/landmarks";
import { loadLabelFont, placeLabels, textWidth } from "../lib/mapLabels";
import { HIDDEN_SEA, type MapDetail, type MapGap, type MapImage, type MapLayers } from "../lib/mapImage";
import { useGameData } from "../state/GameDataContext";
import type { Pos } from "../types/report";

/** `label` is the tooltip; `name`, when given, is written next to the marker once zoomed in. */
export type MapMarker = { key: string; pos: Pos; done: boolean; label: string; name?: string; to?: string };

/** What the player asked for: the center and width of the view, in map cells. */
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
/** Location icons are drawn when the view shows at most this share of the map's area and at most so many are in view. */
const LOCATIONS_FROM_ZOOM = 0.2;
const MAX_LOCATIONS = 200;
/** Location names are written when the view shows at most this share of the map's area and at most so many are in view. */
const LOCATION_NAMES_FROM_ZOOM = 0.06;
const MAX_LOCATION_NAMES = 80;
/** Detail tiles are drawn once a map cell is at least this many pixels wide. */
const DETAIL_FROM_PX = 4;
const ZOOM_STEP = 1.5;
/** Pointer movement, in pixels, after which a press is a drag rather than a click. */
const DRAG_THRESHOLD = 4;
/**
 * While dragging, the drawn map slides along and is redrawn at the new view at most this often: redrawing a map full
 * of markers takes longer than a frame.
 */
const PAN_REDRAW_MS = 100;
/** On-screen sizes, in pixels. */
const MARKER_PX = 4;
const NAME_PX = 14;
const REGION_PX = 20;
/** Smaller on a small map: at most this share of the map's width on screen, down to `REGION_MIN_PX`. */
const REGION_SHARE = 1 / 38;
const REGION_MIN_PX = 12;
/**
 * Biome names as `.map-view__region` draws them, to measure them. Sizes are in em: the height is the capitals' with the
 * outline (0.35em wide, half of it outside the letters), which the room kept between two side by side includes too.
 */
const REGION_FONT = '"Cormorant Garamond", Georgia, serif';
const REGION_SPACING = 0.12;
const REGION_HEIGHT = 1;
const REGION_GAP_X = 0.8;
const REGION_GAP_Y = 0.2;
const LOCATION_NAME_PX = 14;
/** Half the cap height of the body font (Alegreya), in em: the baseline offset that centers a name on its marker. */
const CAP_MIDDLE = 0.637 / 2;
/** Landmark icons grow with the zoom (with the fourth root of the zoomed-in area), up to this many times their size. */
const MAX_ICON_GROWTH = 3;
/** Markers grow with the zoom like landmark icons, but less. */
const MAX_MARKER_GROWTH = 1.5;
/**
 * Rings around unexplored stretches, in pixels: at least this wide, and only around stretches smaller than the largest
 * size on screen, as larger ones are plain to see. At most so many are drawn, the largest first.
 */
const GAP_RING_MIN_PX = 7;
const GAP_RING_MAX_PX = 28;
const MAX_GAP_RINGS = 40;
/** The points of a diamond around `x`, `y`, `d` from its center to each corner. */
export const diamond = (x: number, y: number, d: number) => `${x},${y - d} ${x + d},${y} ${x},${y + d} ${x - d},${y}`;

/** A map control that turns a layer on or off; `label` names the layer in its tooltip. */
export function MapToggle({
  on,
  label,
  onToggle,
  children,
}: {
  on: boolean;
  label: string;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <button
      className={cx("map-view__button", on && "map-view__button--on")}
      onClick={onToggle}
      title={`${on ? "Hide" : "Show"} ${label}`}
      aria-pressed={on}
    >
      {children}
    </button>
  );
}

/** The radius, in map cells, of a circle as large as `gap`. */
const gapRadius = (gap: MapGap) => Math.sqrt(gap.cells / Math.PI);

/** How wide `gap` is in meters, roughly: the width of a circle as large as it. */
const gapAcross = (gap: MapGap, scale: number) => Math.max(10, Math.round((gapRadius(gap) * 2 * scale) / 10) * 10);

/** The corners of `gap`'s bounds as places in the world, to focus the map on. */
const gapPlaces = (gap: MapGap, size: number, scale: number): Pos[] => {
  const [west, north, east, south] = gap.box;
  return [
    [west * scale, (size - north) * scale],
    [(east + 1) * scale, (size - south - 1) * scale],
  ];
};

/** The view around `places`, with some room around them; the whole map without places. */
function fit(places: Pos[], size: number, scale: number, ratio: number): Wanted {
  if (places.length === 0) return { cx: size / 2, cy: size / 2, w: size * Math.max(1, 1 / ratio) };
  const xs = places.map(p => p[0] / scale);
  const ys = places.map(p => size - p[1] / scale);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = Math.max(size / 8, (maxX - minX) * 1.4, ((maxY - minY) * 1.4) / ratio);
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w };
}

/** Along one axis: the start of a `length` long view centered on `center`, kept on the map or centering the map. */
const startOf = (center: number, length: number, size: number) =>
  length >= size ? (size - length) / 2 : Math.min(size - length, Math.max(0, center - length / 2));

/** The visible rectangle for `wanted`, zoomed out no further than the whole map and kept over it. */
function show(wanted: Wanted, size: number, ratio: number): View {
  const w = Math.min(size * Math.max(1, 1 / ratio), Math.max(MIN_ZOOM_CELLS, wanted.w));
  const h = w * ratio;
  return { x: startOf(wanted.cx, w, size), y: startOf(wanted.cy, h, size), w, h };
}

const centerOf = (v: View): Wanted => ({ cx: v.x + v.w / 2, cy: v.y + v.h / 2, w: v.w });

/** The detail tiles over `view` as "column,row" keys, or none when cells are drawn smaller than `DETAIL_FROM_PX`. */
function detailKeys(detail: MapDetail | null, view: View, size: number, perPixel: number) {
  if (!detail || perPixel > 1 / DETAIL_FROM_PX) return [];
  const cells = size / detail.tiles;
  const span = (start: number, length: number) => [
    Math.max(0, Math.floor(start / cells)),
    Math.min(detail.tiles - 1, Math.floor((start + length) / cells)),
  ];
  const [[c0, c1], [r0, r1]] = [span(view.x, view.w), span(view.y, view.h)];
  const keys: string[] = [];
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) keys.push(`${c},${r}`);
  return keys;
}

/** The images of the detail tiles of `keys` that are ready, by key. */
export function useDetailTiles(detail: MapDetail | null, keys: string[]) {
  const [ready, setReady] = useState<{ detail: MapDetail | null; tiles: Record<string, MapLayers> }>({
    detail,
    tiles: {},
  });
  const wanted = keys.join(" ");
  useEffect(() => {
    if (!detail || !wanted) return;
    let live = true;
    for (const key of wanted.split(" ")) {
      const [column, row] = key.split(",").map(Number);
      detail.tile(column, row).then(layers => {
        if (!live || !layers) return;
        setReady(r =>
          r.detail === detail && r.tiles[key] === layers
            ? r
            : { detail, tiles: { ...(r.detail === detail ? r.tiles : {}), [key]: layers } },
        );
      });
    }
    return () => {
      live = false;
    };
  }, [detail, wanted]);
  return ready.detail === detail ? keys.filter(k => ready.tiles[k]).map(k => ({ key: k, layers: ready.tiles[k] })) : [];
}

/**
 * The map image with markers, zoomed by changing the SVG's viewBox. The view is in map cells: `scale` meters each,
 * row 0 in the north. `biomes` names the image's regions, in report biome order. `landmarks` are drawn under the
 * markers to find your way by. `gaps` tints the land still in the fog and rings the stretches of it too small to see.
 * `fill` makes it fill its container. `controls`, such as `MapToggle`s, go under the zoom buttons.
 */
export function MapView({
  image,
  scale,
  markers,
  biomes,
  landmarks = [],
  gaps,
  focus,
  compact,
  fill,
  controls,
}: {
  image: MapImage;
  scale: number;
  markers: MapMarker[];
  biomes?: string[];
  landmarks?: Landmark[];
  gaps?: boolean;
  focus?: Pos[];
  compact?: boolean;
  fill?: boolean;
  controls?: ReactNode;
}) {
  const navigate = useNavigate();
  const { iconUrl } = useGameData();
  const { size } = image;
  const frame = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [box, setBox] = useState<Box>({ width: 1, height: 1 });
  // Null follows `focus`, so the fitted view adapts when the element is resized.
  const [wanted, setWanted] = useState<Wanted | null>(null);
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  /** Where the drag has moved the view, which may be ahead of the view drawn; null when not dragging. */
  const pan = useRef<View | null>(null);
  const redrawnAt = useRef(0);
  /** Biome names are placed by their measured widths, so they're placed again once their font is in. */
  const [, setLabelFont] = useState(false);
  useEffect(() => {
    let live = true;
    loadLabelFont(REGION_FONT).then(
      () => live && setLabelFont(true),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  const fogId = `map-fog-${useId().replace(/:/g, "")}`;

  const focusKey = JSON.stringify(focus ?? []);
  useEffect(() => setWanted(null), [focusKey, size, scale]);

  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => {
      const { width, height } = el.getBoundingClientRect();
      if (width > 0 && height > 0) setBox(b => (b.width === width && b.height === height ? b : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const ratio = box.height / box.width;
  const view = show(wanted ?? fit(JSON.parse(focusKey) as Pos[], size, scale, ratio), size, ratio);
  const perPixel = view.w / box.width;
  const detailTiles = useDetailTiles(image.detail, detailKeys(image.detail, view, size, perPixel));
  const tileCells = image.detail ? size / image.detail.tiles : 0;

  const toMap = (clientX: number, clientY: number) => {
    const rect = frame.current!.getBoundingClientRect();
    return { x: view.x + (clientX - rect.left) * perPixel, y: view.y + (clientY - rect.top) * perPixel };
  };
  const zoom = (factor: number, at?: { x: number; y: number }) => {
    const center = at ?? { x: view.x + view.w / 2, y: view.y + view.h / 2 };
    const next = show({ ...centerOf(view), w: view.w * factor }, size, ratio);
    const k = next.w / view.w;
    setWanted({
      cx: center.x - (center.x - view.x) * k + next.w / 2,
      cy: center.y - (center.y - view.y) * k + next.h / 2,
      w: next.w,
    });
  };

  // React's wheel listener is passive, so it can't stop the page from scrolling. The listener stays for the element's
  // life and reads the current view through this ref.
  const onWheel = useRef<(e: WheelEvent) => void>(() => undefined);
  onWheel.current = (e: WheelEvent) => {
    if (!pan.current) zoom(e.deltaY > 0 ? ZOOM_STEP : 1 / ZOOM_STEP, toMap(e.clientX, e.clientY));
  };
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const listener = (e: WheelEvent) => {
      e.preventDefault();
      onWheel.current(e);
    };
    el.addEventListener("wheel", listener, { passive: false });
    return () => el.removeEventListener("wheel", listener);
  }, []);

  /** Slides the drawn map from the view it was drawn at to where the drag has got to, ahead of the next redraw. */
  const slide = () => {
    const p = pan.current;
    svg.current!.style.transform = p ? `translate(${(view.x - p.x) / perPixel}px, ${(view.y - p.y) / perPixel}px)` : "";
  };
  useLayoutEffect(slide);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    pan.current = null;
    drag.current = { x: e.clientX, y: e.clientY, view, moved: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    // The button can come up without a pointerup reaching the map, e.g. when the window loses focus mid-drag.
    if (!(e.buttons & 1)) return onPointerUp();
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
    if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    if (!d.moved) {
      frame.current!.setPointerCapture(e.pointerId);
      setDragging(true);
    }
    d.moved = true;
    const start = centerOf(d.view);
    pan.current = show({ ...start, cx: start.cx - dx * perPixel, cy: start.cy - dy * perPixel }, size, ratio);
    const now = performance.now();
    if (now - redrawnAt.current < PAN_REDRAW_MS) return slide();
    redrawnAt.current = now;
    setWanted(centerOf(pan.current));
  };
  const onPointerUp = () => {
    if (pan.current) setWanted(centerOf(pan.current));
    pan.current = null;
    setDragging(false);
    // Clear after the click event that follows, so a drag doesn't open a marker.
    setTimeout(() => {
      drag.current = null;
    });
  };
  const open = (m: { to?: string }) => {
    if (m.to && !drag.current?.moved) navigate(m.to);
  };
  const goTo = (gap: MapGap) => {
    if (!drag.current?.moved) setWanted(fit(gapPlaces(gap, size, scale), size, scale, ratio));
  };

  const shown = (Math.min(view.w, size) * Math.min(view.h, size)) / (size * size);
  const growth = Math.min(MAX_ICON_GROWTH, Math.max(1, shown ** -0.25));
  const r = MARKER_PX * perPixel * Math.min(MAX_MARKER_GROWTH, growth);
  /** Half the marker diamond's diagonal, so it covers about as much as a circle of radius `r`. */
  const d = r * 1.25;
  const at = (m: { pos: Pos }) => ({ x: m.pos[0] / scale, y: size - m.pos[1] / scale });
  const inView = ({ x, y }: { x: number; y: number }) =>
    x >= view.x && x <= view.x + view.w && y >= view.y && y <= view.y + view.h;
  const named = shown <= NAMES_FROM_ZOOM ? markers.filter(m => m.name && inView(at(m))) : [];
  const showNames = named.length > 0 && named.length <= MAX_NAMED_MARKERS;
  const namedKeys = new Set(showNames ? named.map(m => m.key) : []);
  // Named markers last, so other markers don't cover their names.
  const ordered = namedKeys.size ? [...markers.filter(m => !namedKeys.has(m.key)), ...named] : markers;
  const namedRegions = biomes && shown >= REGIONS_FROM_ZOOM ? image.regions.filter(g => biomes[g.biome]) : [];
  const regionPx = Math.min(REGION_PX, Math.max(REGION_MIN_PX, (size / perPixel) * REGION_SHARE));
  const regionPlaces = placeLabels(
    namedRegions.map(g => ({
      x: g.x / perPixel,
      y: g.y / perPixel,
      width: textWidth(biomes![g.biome], regionPx, REGION_FONT, REGION_SPACING),
      height: regionPx * REGION_HEIGHT,
    })),
    regionPx * REGION_GAP_X,
    regionPx * REGION_GAP_Y,
  );
  const inViewLocations =
    shown <= LOCATIONS_FROM_ZOOM ? landmarks.filter(l => l.kind === "location" && inView(at(l))) : [];
  const locations = inViewLocations.length <= MAX_LOCATIONS ? inViewLocations : [];
  const locationNames = shown <= LOCATION_NAMES_FROM_ZOOM && locations.length <= MAX_LOCATION_NAMES;
  const major = MAJOR_LANDMARKS.flatMap(s => landmarks.filter(l => l.kind === s.kind).map(l => ({ ...l, symbol: s })));
  const locationPx = LOCATION_PX * growth;
  /** A landmark's game icon, or `fallback` until the game data has been extracted. */
  const icon = (l: Landmark, px: number, fallback: ReactNode) => {
    const url = l.icon && iconUrl(l.icon);
    return url ? (
      <image href={url} x={-px / 2} y={-px / 2} width={px} height={px} className="map-view__landmark-icon" />
    ) : (
      fallback
    );
  };
  const placeAt = (l: Landmark) => `translate(${at(l).x} ${at(l).y}) scale(${perPixel})`;
  const rings = gaps
    ? image.gaps
        .filter(g => gapRadius(g) / perPixel < GAP_RING_MAX_PX && inView(g))
        .slice(0, MAX_GAP_RINGS)
        .reverse()
    : [];
  const mapClass = cx("map-view__image", image.terrain && "map-view__image--smooth");
  /** The map with its detail tiles, as uncovered or as hidden in the fog. */
  const layer = (which: keyof MapLayers) => (
    <>
      <image
        href={image.layers[which]}
        x={0}
        y={0}
        width={size}
        height={size}
        preserveAspectRatio="none"
        className={mapClass}
      />
      {detailTiles.map(({ key, layers }) => {
        const [column, row] = key.split(",").map(Number);
        return (
          <image
            key={key}
            href={layers[which]}
            x={column * tileCells}
            y={row * tileCells}
            width={tileCells}
            height={tileCells}
            preserveAspectRatio="none"
            className="map-view__image map-view__image--smooth"
          />
        );
      })}
    </>
  );
  return (
    <div className={cx("map-view", compact && "map-view--compact", fill && "map-view--fill")}>
      <Contours mirrored />
      <div
        ref={frame}
        className={cx("map-view__frame", dragging && "map-view__frame--dragging")}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onLostPointerCapture={onPointerUp}
      >
        <svg ref={svg} className="map-view__canvas" viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}>
          <defs>
            <mask
              id={fogId}
              className="map-view__fog"
              maskUnits="userSpaceOnUse"
              x={0}
              y={0}
              width={size}
              height={size}
            >
              <image
                href={image.fog}
                x={0}
                y={0}
                width={size}
                height={size}
                preserveAspectRatio="none"
                className={mapClass}
              />
            </mask>
          </defs>
          {image.terrain && <rect x={view.x} y={view.y} width={view.w} height={view.h} fill={HIDDEN_SEA} />}
          {layer("hidden")}
          <g mask={`url(#${fogId})`}>{layer("revealed")}</g>
          {gaps && (
            <image
              href={image.gapOverlay}
              x={0}
              y={0}
              width={size}
              height={size}
              preserveAspectRatio="none"
              className={cx(mapClass, "map-view__gaps")}
            />
          )}
          {rings.map(g => (
            <g
              key={`${g.x},${g.y}`}
              className="map-view__gap"
              transform={`translate(${g.x + 0.5} ${g.y + 0.5}) scale(${perPixel})`}
              onClick={() => goTo(g)}
              data-tip={`Unexplored${biomes?.[g.biome] ? ` ${biomes[g.biome]}` : ""}, about ${gapAcross(g, scale)} m across`}
            >
              <circle r={Math.max(GAP_RING_MIN_PX, gapRadius(g) / perPixel + 3)} className="map-view__gap-ring" />
            </g>
          ))}
          {locations.map(l => (
            <g
              key={l.key}
              className="map-view__location"
              transform={placeAt(l)}
              onClick={() => open(l)}
              data-tip={l.name}
            >
              {icon(l, locationPx, <circle r={2.5} className="map-view__location-dot" />)}
              {locationNames && (
                <text
                  x={(l.icon && iconUrl(l.icon) ? locationPx : 5) / 2 + 3}
                  fontSize={LOCATION_NAME_PX}
                  className="map-view__location-name"
                >
                  {l.name}
                </text>
              )}
            </g>
          ))}
          {major.map(l => (
            <g
              key={l.key}
              className="map-view__landmark"
              transform={placeAt(l)}
              onClick={() => open(l)}
              data-tip={l.name}
            >
              {icon(
                l,
                l.symbol.px * growth,
                <path
                  d={l.symbol.path}
                  transform={`scale(${growth})`}
                  className={`map-view__symbol map-view__symbol--${l.kind}`}
                />,
              )}
            </g>
          ))}
          {ordered.map(m => {
            const { x, y } = at(m);
            return (
              <g
                key={m.key}
                className={cx("map-view__marker", m.done && "map-view__marker--done", m.to && "map-view__marker--link")}
                onClick={() => open(m)}
                data-tip={m.label}
              >
                <polygon points={diamond(x, y, d + r * 0.3)} className="map-view__marker-rim" />
                <polygon points={diamond(x, y, d)} strokeWidth={r / 5} className="map-view__marker-shape" />
                {namedKeys.has(m.key) && (
                  <text
                    x={x + d + r}
                    y={y + NAME_PX * perPixel * CAP_MIDDLE}
                    fontSize={NAME_PX * perPixel}
                    strokeWidth={(NAME_PX * perPixel) / 4}
                    className="map-view__name"
                  >
                    {m.name}
                  </text>
                )}
              </g>
            );
          })}
          {namedRegions.map((g, i) => {
            const place = regionPlaces[i];
            return (
              place && (
                <text
                  key={g.biome}
                  x={g.x}
                  y={g.y + place.dy * perPixel}
                  fontSize={regionPx * place.scale * perPixel}
                  className="map-view__region"
                >
                  {biomes![g.biome]}
                </text>
              )
            );
          })}
        </svg>
      </div>
      <div className="map-view__controls">
        <button className="map-view__button" onClick={() => zoom(1 / ZOOM_STEP)} title="Zoom in">
          <Plus size={16} />
        </button>
        <button className="map-view__button" onClick={() => zoom(ZOOM_STEP)} title="Zoom out">
          <Minus size={16} />
        </button>
        <button className="map-view__button" onClick={() => setWanted(null)} title="Reset view">
          <RotateCcw size={15} />
        </button>
        {controls && <div className="map-view__controls-group">{controls}</div>}
      </div>
    </div>
  );
}
