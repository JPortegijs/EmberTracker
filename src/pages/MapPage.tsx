import { useMemo } from "react";
import { Link, useSearchParams } from "react-router";
import { Eye, EyeOff, LoaderCircle, Map as MapIcon, Search } from "lucide-react";
import { EmptyState } from "../components/EmptyState";
import { diamond, MapView, type MapMarker } from "../components/MapView";
import { Select } from "../components/Select";
import { cx } from "../lib/cx";
import { pct } from "../lib/format";
import { iconsByKind, landmarks, MAJOR_LANDMARKS, type LandmarkKind } from "../lib/landmarks";
import { BIOME_COLOURS, useMapImage } from "../lib/mapImage";
import { BIOMES_PATH, entryLink } from "../routes";
import { useGameData } from "../state/GameDataContext";
import { useSaves } from "../state/SavesContext";
import type { Report } from "../types/report";

const STATUSES = [
  { id: "missing", label: "Missing" },
  { id: "found", label: "Found" },
  { id: "all", label: "All" },
] as const;
type Status = (typeof STATUSES)[number]["id"];
const LEGEND_RIM = diamond(0.5, 0.5, 0.5);
const LEGEND_DIAMOND = diamond(0.5, 0.5, 0.4);

export function MapPage() {
  const { report } = useSaves();
  if (!report) {
    return (
      <EmptyState icon={<MapIcon />} title="Map">
        Select a character save in Settings to see what this character has uncovered.
      </EmptyState>
    );
  }
  return <MapExplorer report={report} />;
}

function MapExplorer({ report }: { report: Report }) {
  const image = useMapImage(report);
  const [params, setParams] = useSearchParams();
  const category = params.get("category") ?? "";
  const status = (STATUSES.some(s => s.id === params.get("status")) ? params.get("status") : "missing") as Status;
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const query = params.get("q") ?? "";
  const placed = useMemo(() => report.categories.filter(c => c.entries.some(e => e.pos)), [report]);
  const markers = useMemo<MapMarker[]>(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return placed
      .filter(c => !category || c.id === category)
      .flatMap(c =>
        c.entries
          .filter(e => e.pos && (status === "all" || e.done === (status === "found")))
          .filter(e => words.every(w => `${e.name} ${c.title}`.toLowerCase().includes(w)))
          .map(e => ({
            key: `${c.id}:${e.id}`,
            pos: e.pos!,
            done: e.done,
            label: `${e.name} · ${c.title}`,
            name: e.name,
            to: entryLink(c.id, e.id),
          })),
      );
  }, [placed, category, status, query]);
  const focus = useMemo(() => (query && markers.length > 0 ? markers.map(m => m.pos) : undefined), [query, markers]);
  const biomes = useMemo(() => report.biomes.map(b => b.name), [report]);
  const showLandmarks = params.get("landmarks") !== "off";
  const { iconUrl } = useGameData();
  const legendIcons = useMemo(() => iconsByKind(landmarks(report)), [report]);
  const legendIcon = (kind: LandmarkKind) => {
    const key = legendIcons.get(kind);
    const url = key && iconUrl(key);
    return url ? <img className="map-legend__icon" src={url} alt="" /> : null;
  };

  return (
    <div className="map-page">
      <div className="map-page__map">
        {image === undefined && (
          <div className="panel loading-panel">
            <LoaderCircle className="loading-panel__spinner u-spin" size={26} />
            <span>Drawing the map…</span>
          </div>
        )}
        {image === null && (
          <p className="notice notice--info">The game data has no biome map, so there's nothing to draw.</p>
        )}
        {image && (
          <MapView
            fill
            image={image}
            scale={report.catalogue.mapScale}
            markers={markers}
            biomes={biomes}
            focus={focus}
            landmarks={showLandmarks ? landmarks(report) : undefined}
          />
        )}
      </div>
      <aside className="panel map-page__side">
        <div className="map-page__side-body">
          <label className="search-field">
            <Search className="search-field__icon" size={16} />
            <input
              className="search-field__input"
              value={query}
              placeholder="Find a place"
              onChange={e => set("q", e.target.value)}
            />
          </label>
          <Select
            label="Show"
            value={category}
            onChange={v => set("category", v)}
            options={[{ value: "", label: "Everything" }, ...placed.map(c => ({ value: c.id, label: c.title }))]}
          />
          <div className="segmented">
            {STATUSES.map(s => (
              <button
                key={s.id}
                className={cx("segmented__option", s.id === status && "segmented__option--active")}
                onClick={() => set("status", s.id === "missing" ? "" : s.id)}
              >
                <span className="segmented__label">{s.label}</span>
              </button>
            ))}
          </div>
          <p className="copy copy--fine">
            {markers.length.toLocaleString()} shown. Scroll to zoom, drag to move, and select a marker for its details.
            Names appear once you zoom in.
          </p>
          {image && !image.hasFog && (
            <p className="notice notice--info">This save has no fog-of-war map, so nothing is shown as uncovered.</p>
          )}
          <div className="map-legend">
            <div className="eyebrow">Map uncovered per biome</div>
            {report.biomes.map((b, i) => (
              <Link key={b.name} className="map-legend__row" to={BIOMES_PATH}>
                <svg className="map-legend__swatch" viewBox="0 0 1 1">
                  <rect width={1} height={1} fill={BIOME_COLOURS[i]} />
                </svg>
                <span className="map-legend__name">{b.name}</span>
                <b className="map-legend__value">{pct(b.revealed)}</b>
              </Link>
            ))}
            <div className="map-legend__row">
              <svg className="map-legend__swatch" viewBox="0 0 1 1">
                <g className="map-view__marker">
                  <polygon points={LEGEND_RIM} className="map-view__marker-rim" />
                  <polygon points={LEGEND_DIAMOND} strokeWidth={0.065} className="map-view__marker-shape" />
                </g>
              </svg>
              <span className="map-legend__name">Missing</span>
            </div>
            <div className="map-legend__row">
              <svg className="map-legend__swatch" viewBox="0 0 1 1">
                <g className="map-view__marker map-view__marker--done">
                  <polygon points={LEGEND_RIM} className="map-view__marker-rim" />
                  <polygon points={LEGEND_DIAMOND} strokeWidth={0.065} className="map-view__marker-shape" />
                </g>
              </svg>
              <span className="map-legend__name">Found</span>
            </div>
          </div>
          <div className="map-legend">
            <div className="map-legend__head">
              <span className="eyebrow">Landmarks</span>
              <button className="button button--text" onClick={() => set("landmarks", showLandmarks ? "off" : "")}>
                {showLandmarks ? (
                  <>
                    <EyeOff size={14} /> Hide
                  </>
                ) : (
                  <>
                    <Eye size={14} /> Show
                  </>
                )}
              </button>
            </div>
            {[...MAJOR_LANDMARKS].reverse().map(s => (
              <div key={s.kind} className="map-legend__row">
                {legendIcon(s.kind) ?? (
                  <svg className="map-legend__swatch" viewBox="-8 -13 16 20">
                    <path d={s.path} className={`map-view__symbol map-view__symbol--${s.kind}`} />
                  </svg>
                )}
                <span className="map-legend__name">{s.label}</span>
              </div>
            ))}
            <div className="map-legend__row">
              {legendIcon("location") ?? (
                <svg className="map-legend__swatch" viewBox="-4 -4 8 8">
                  <circle r={2.5} className="map-view__location-dot" />
                </svg>
              )}
              <span className="map-legend__name">Named places, shown when zoomed in</span>
            </div>
          </div>
          <p className="copy copy--fine">
            Bright areas are uncovered; dark areas are still in the fog. Places come from the game files, so markers
            show where things are even before you've been there.
          </p>
        </div>
      </aside>
    </div>
  );
}
