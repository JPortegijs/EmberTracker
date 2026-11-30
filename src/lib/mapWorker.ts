import {
  decodeBc4,
  detailRenderer,
  fogMask,
  renderTerrain,
  type Layers,
  type MapRegion,
  type Pixels,
} from "./mapRender";

export type WorkerRequest =
  | { type: "terrain"; generation: number; cells: Uint8Array; heights: Uint16Array; detailTiles: number }
  | { type: "fog"; cells: Uint8Array }
  | { type: "detail"; generation: number; column: number; row: number; bytes: Uint8Array };

export type LayerBlobs = { revealed: Blob; hidden: Blob };
export type TerrainResult = {
  size: number;
  terrain: boolean;
  layers: LayerBlobs;
  regions: MapRegion[];
  detailTiles: number;
} | null;
export type FogResult = { mask: Blob; hasFog: boolean } | null;
export type DetailResult = LayerBlobs | null;

/** The worker's own scope; the DOM types describe a window instead. */
const scope = self as unknown as {
  onmessage: (e: MessageEvent<{ id: number; request: WorkerRequest }>) => void;
  postMessage: (message: unknown) => void;
};

/** The detail renderer of the last terrain, and the game data generation it was drawn from. */
let detail: { generation: number; tiles: number; draw: ReturnType<typeof detailRenderer> } | null = null;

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
      const layers = await pngs(drawn.layers, drawn.size);
      return { size: drawn.size, terrain: drawn.terrain, layers, regions: drawn.regions, detailTiles: tiles };
    }
    case "fog": {
      const side = Math.round(Math.sqrt(request.cells.length));
      if (!side || side * side !== request.cells.length) return null;
      const { mask, hasFog } = fogMask(request.cells);
      return { mask: await png(mask, side), hasFog };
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
