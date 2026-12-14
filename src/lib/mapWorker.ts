import {
  decodeBc4,
  detailRenderer,
  fogGaps,
  fogMask,
  renderTerrain,
  type Layers,
  type MapGap,
  type MapRegion,
  type Pixels,
} from "./mapRender";

/** `generation` is the game data the terrain was drawn from; the fog leaves out its sea when it matches. */
export type WorkerRequest =
  | { type: "terrain"; generation: number; cells: Uint8Array; heights: Uint16Array; detailTiles: number }
  | { type: "fog"; generation: number; cells: Uint8Array }
  | { type: "detail"; generation: number; column: number; row: number; bytes: Uint8Array };

export type LayerBlobs = { revealed: Blob; hidden: Blob };
export type TerrainResult = {
  size: number;
  terrain: boolean;
  layers: LayerBlobs;
  regions: MapRegion[];
  detailTiles: number;
} | null;
export type FogResult = { mask: Blob; hasFog: boolean; gapOverlay: Blob; gaps: MapGap[] } | null;
export type DetailResult = LayerBlobs | null;

/** The worker's own scope; the DOM types describe a window instead. */
const scope = self as unknown as {
  onmessage: (e: MessageEvent<{ id: number; request: WorkerRequest }>) => void;
  postMessage: (message: unknown) => void;
};

/** The detail renderer of the last terrain, and the game data generation it was drawn from. */
let detail: { generation: number; tiles: number; draw: ReturnType<typeof detailRenderer> } | null = null;
/** The cells above the sea in the last terrain, null without a height map. */
let land: { generation: number; cells: Uint8Array | null } | null = null;

function png(pixels: Pixels, side: number) {
  const canvas = new OffscreenCanvas(side, side);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D canvas in the map worker");
  context.putImageData(new ImageData(pixels, side, side), 0, 0);
  return canvas.convertToBlob();
}

async function pngs(layers: Layers, side: number): Promise<LayerBlobs> {
  const [revealed, hidden] = await Promise.all([png(layers.revealed, side), png(layers.hidden, side)]);
  return { revealed, hidden };
}

async function handle(request: WorkerRequest): Promise<TerrainResult | FogResult | DetailResult> {
  switch (request.type) {
    case "terrain": {
      const { generation, cells, heights, detailTiles } = request;
      const drawn = renderTerrain(cells, heights);
      if (!drawn) return null;
      const tiles = drawn.terrain && detailTiles > 0 && drawn.size % detailTiles === 0 ? detailTiles : 0;
      detail = tiles ? { generation, tiles, draw: detailRenderer(cells, heights, drawn.sea, tiles) } : null;
      land = { generation, cells: drawn.terrain ? Uint8Array.from(heights, h => (h > drawn.sea ? 1 : 0)) : null };
      const layers = await pngs(drawn.layers, drawn.size);
      return { size: drawn.size, terrain: drawn.terrain, layers, regions: drawn.regions, detailTiles: tiles };
    }
    case "fog": {
      const side = Math.round(Math.sqrt(request.cells.length));
      if (!side || side * side !== request.cells.length) return null;
      const { mask, hasFog } = fogMask(request.cells);
      const { overlay, gaps } = fogGaps(request.cells, land?.generation === request.generation ? land.cells : null);
      const [maskPng, gapOverlay] = await Promise.all([png(mask, side), png(overlay, side)]);
      return { mask: maskPng, hasFog, gapOverlay, gaps };
    }
    case "detail": {
      if (!detail || detail.generation !== request.generation) return null;
      const decoded = decodeBc4(request.bytes);
      if (!decoded) return null;
      return pngs(detail.draw(request.column, request.row, decoded.side, decoded.values), decoded.side);
    }
  }
}

scope.onmessage = async e => {
  const { id, request } = e.data;
  try {
    scope.postMessage({ id, result: await handle(request) });
  } catch (error) {
    scope.postMessage({ id, error: String(error) });
  }
};
