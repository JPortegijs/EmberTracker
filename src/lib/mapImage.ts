import { useEffect, useState } from "react";
import { mapDetail, mapTerrain } from "../api/gameData";
import { mapGrid } from "../api/saves";
import { useGameData } from "../state/GameDataContext";
import type { Report } from "../types/report";
import type { MapGap, MapRegion } from "./mapRender";
import type { DetailResult, FogResult, LayerBlobs, TerrainResult, WorkerRequest } from "./mapWorker";

export { BIOME_COLOURS, HIDDEN_SEA, type MapGap, type MapRegion } from "./mapRender";

/** Rendered detail tiles kept for reuse. */
const DETAIL_CACHE = 32;
/** Replaced images stay valid a little longer, so a map still showing them doesn't flash. */
const REVOKE_AFTER_MS = 5000;

/** Image URLs of the same picture as uncovered and as hidden in the fog. */
export type MapLayers = { revealed: string; hidden: string };
/**
 * The map in finer detail: `tiles` × `tiles` images that each cover a square of the map. `tile` renders the one at
 * `column` from the west and `row` from the north, or null when there's none.
 */
export type MapDetail = { tiles: number; tile: (column: number, row: number) => Promise<MapLayers | null> };
/**
 * `layers` is the whole map, one pixel per cell; `fog` is a mask that's opaque where the character has uncovered the
 * map. `terrain`: drawn with relief and water; without it biomes are flat colours. `gapOverlay` tints the land still
 * in the fog, and `gaps` are its connected stretches, largest first.
 */
export type MapImage = {
  size: number;
  terrain: boolean;
  layers: MapLayers;
  fog: string;
  hasFog: boolean;
  gapOverlay: string;
  gaps: MapGap[];
  regions: MapRegion[];
  detail: MapDetail | null;
};

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, { resolve: (value: never) => void; reject: (reason: unknown) => void }>();

function call<T>(request: WorkerRequest): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL("./mapWorker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; result?: never; error?: string }>) => {
      const job = pending.get(e.data.id);
      pending.delete(e.data.id);
      if (e.data.error === undefined) job?.resolve(e.data.result as never);
      else job?.reject(new Error(e.data.error));
    };
  }
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (value: never) => void, reject });
    worker!.postMessage({ id, request });
  });
}

const urls = (blobs: LayerBlobs): MapLayers => ({
  revealed: URL.createObjectURL(blobs.revealed),
  hidden: URL.createObjectURL(blobs.hidden),
});
const revoke = (...list: string[]) => setTimeout(() => list.forEach(u => URL.revokeObjectURL(u)), REVOKE_AFTER_MS);

type Terrain = Omit<MapImage, "fog" | "hasFog" | "gapOverlay" | "gaps"> & { dispose: () => void };

function detailTiles(generation: number, tiles: number): MapDetail & { dispose: () => void } {
  const cache = new Map<string, Promise<MapLayers | null>>();
  const forget = (job: Promise<MapLayers | null>) => job.then(l => l && revoke(l.revealed, l.hidden));
  return {
    tiles,
    tile(column, row) {
      const key = `${column},${row}`;
      const cached = cache.get(key);
      if (cached) {
        cache.delete(key);
        cache.set(key, cached);
        return cached;
      }
      const job = mapDetail(column, tiles - 1 - row)
        .then(bytes => call<DetailResult>({ type: "detail", generation, column, row, bytes }))
        .then(blobs => blobs && urls(blobs))
        .catch(() => null);
      cache.set(key, job);
      if (cache.size > DETAIL_CACHE) {
        const [oldest, evicted] = cache.entries().next().value!;
        cache.delete(oldest);
        forget(evicted);
      }
      return job;
    },
    dispose: () => cache.forEach(forget),
  };
}

/** The terrain of one game data generation: it only changes when a new catalogue and height map are installed. */
let terrainCache: { generation: number; terrain: Promise<Terrain | null> } | null = null;

function loadTerrain(generation: number, detailCount: number, cells: Uint8Array) {
  if (terrainCache?.generation === generation) return terrainCache.terrain;
  terrainCache?.terrain.then(t => t?.dispose());
  const terrain: Promise<Terrain | null> = mapTerrain()
    .catch(() => new Uint16Array())
    .then(heights => call<TerrainResult>({ type: "terrain", generation, cells, heights, detailTiles: detailCount }))
    .then(result => {
      if (!result) return null;
      const layers = urls(result.layers);
      const detail = result.detailTiles ? detailTiles(generation, result.detailTiles) : null;
      return {
        size: result.size,
        terrain: result.terrain,
        layers,
        regions: result.regions,
        detail,
        dispose: () => {
          revoke(layers.revealed, layers.hidden);
          detail?.dispose();
        },
      };
    })
    .catch(() => {
      if (terrainCache?.terrain === terrain) terrainCache = null;
      return null;
    });
  terrainCache = { generation, terrain };
  return terrain;
}

/** The last image, so pages that mount later show it right away. */
let latest: { report: Report; generation: number; image: MapImage | null } | null = null;
/** Numbers each load, so a slow one can't replace the image of a newer one. */
let loads = 0;

async function load(report: Report, generation: number, detailCount: number) {
  const request = ++loads;
  let image: MapImage | null = null;
  try {
    const cells = await mapGrid();
    // The terrain first, so the worker knows where the sea is when it looks for land still in the fog.
    const terrain = await loadTerrain(generation, detailCount, cells);
    const fog = terrain && (await call<FogResult>({ type: "fog", generation, cells }));
    if (terrain && fog && terrain.size * terrain.size === cells.length) {
      const { dispose: _, ...rest } = terrain;
      image = {
        ...rest,
        fog: URL.createObjectURL(fog.mask),
        hasFog: fog.hasFog,
        gapOverlay: URL.createObjectURL(fog.gapOverlay),
        gaps: fog.gaps,
      };
    }
  } catch {
    // No map to draw: shown as such.
  }
  if (request !== loads) {
    if (image) [image.fog, image.gapOverlay].forEach(u => URL.revokeObjectURL(u));
    return latest?.image;
  }
  if (latest?.image && latest.image.fog !== image?.fog) revoke(latest.image.fog, latest.image.gapOverlay);
  latest = { report, generation, image };
  return image;
}

/** The map of the current analysis, row 0 in the north. Undefined while loading, null without a map. */
export function useMapImage(report: Report | null) {
  const { status } = useGameData();
  const generation = status?.generation;
  const detailCount = status?.detailTiles ?? 0;
  const [image, setImage] = useState<MapImage | null | undefined>(() =>
    latest && latest.report === report && latest.generation === generation ? latest.image : undefined,
  );
  useEffect(() => {
    if (!report) return setImage(null);
    if (generation === undefined) return;
    if (latest?.report === report && latest.generation === generation) return setImage(latest.image);
    let live = true;
    load(report, generation, detailCount).then(result => {
      if (live && result !== undefined) setImage(result);
    });
    return () => {
      live = false;
    };
  }, [report, generation, detailCount]);
  return image;
}
