import { useMemo } from "react";
import { Link } from "react-router";
import { ChevronRight, LoaderCircle } from "lucide-react";
import { diamond, MapView, type MapMarker } from "./MapView";
import { altarName, altarZone, type NamedAltar } from "../lib/altars";
import { CELL_METRES, loadPlan, paintedCells } from "../lib/buildPlan";
import { cx } from "../lib/cx";
import { useMapImage } from "../lib/mapImage";
import { buildLink, FREE_PLAN_ID } from "../routes";
import type { Report } from "../types/report";

const LEGEND_RIM = diamond(0.5, 0.5, 0.5);
const LEGEND_DIAMOND = diamond(0.5, 0.5, 0.4);

const area = (cells: number) => `${(cells * CELL_METRES * CELL_METRES).toLocaleString()} m²`;

/** An altar's map marker, drawn in the list and the legend. */
function MarkerSwatch({ planned }: { planned: boolean }) {
  return (
    <svg className="map-legend__swatch" viewBox="0 0 1 1">
      <g className={cx("map-view__marker", planned && "map-view__marker--done")}>
        <polygon points={LEGEND_RIM} className="map-view__marker-rim" />
        <polygon points={LEGEND_DIAMOND} strokeWidth={0.065} className="map-view__marker-shape" />
      </g>
    </svg>
  );
}

/** The world's Flame Altars on the map, and nothing else; each opens its own build plan. */
export function AltarOverview({ report, altars }: { report: Report; altars: NamedAltar[] }) {
  const image = useMapImage(report);
  const painted = useMemo(
    () => new Map(altars.map(a => [a.id, paintedCells(loadPlan(a.planKey, a.planLevel))])),
    [altars],
  );
  const free = useMemo(() => paintedCells(loadPlan()), []);
  const markers = useMemo<MapMarker[]>(
    () =>
      altars.map(a => ({
        key: a.id,
        pos: a.pos,
        done: (painted.get(a.id) ?? 0) > 0,
        label: `${altarName(a)} · ${altarZone(a)}`,
        name: altarName(a),
        to: buildLink(a.id),
      })),
    [altars, painted],
  );
  const focus = useMemo(() => altars.map(a => a.pos), [altars]);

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
          <p className="notice notice--info">The game data has no biome map, so the altars can't be shown on it.</p>
        )}
        {image && <MapView fill image={image} scale={report.catalogue.mapScale} markers={markers} focus={focus} />}
      </div>
      <aside className="panel map-page__side">
        <div className="map-page__side-body">
          <div className="map-legend">
            <div className="eyebrow">
              {altars.length} {altars.length === 1 ? "altar" : "altars"} in {report.world?.name ?? "this world"}
            </div>
            {altars.map(a => {
              const cells = painted.get(a.id) ?? 0;
              return (
                <Link key={a.id} className="map-legend__row build-altar" to={buildLink(a.id)}>
                  <MarkerSwatch planned={cells > 0} />
                  <span className="build-altar__text">
                    <span className="map-legend__name">{altarName(a)}</span>
                    <span className="build-altar__hint">{altarZone(a)}</span>
                  </span>
                  <span className="build-altar__value">{cells > 0 ? area(cells) : ""}</span>
                  <ChevronRight className="build-altar__open" size={15} />
                </Link>
              );
            })}
            <Link className="map-legend__row build-altar" to={buildLink(FREE_PLAN_ID)}>
              <span className="map-legend__swatch" />
              <span className="build-altar__text">
                <span className="map-legend__name">Free plan</span>
                <span className="build-altar__hint">Not tied to an altar</span>
              </span>
              <span className="build-altar__value">{free > 0 ? area(free) : ""}</span>
              <ChevronRight className="build-altar__open" size={15} />
            </Link>
          </div>
          <div className="map-legend">
            <div className="map-legend__row">
              <MarkerSwatch planned />
              <span className="map-legend__name">Planned</span>
            </div>
            <div className="map-legend__row">
              <MarkerSwatch planned={false} />
              <span className="map-legend__name">No plan yet</span>
            </div>
          </div>
          <p className="copy copy--fine">
            Altars and their levels come from the world save. Select one to plan its base over the terrain around it;
            each altar keeps its own plan on this PC.
          </p>
        </div>
      </aside>
    </div>
  );
}
