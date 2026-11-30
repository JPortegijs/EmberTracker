import { invoke } from "@tauri-apps/api/core";

export type GameDataStep = "downloadingTools" | "readingGameFiles" | "exportingIcons" | "buildingCatalogue" | "saving";

export type GameDataState =
  | { state: "checking" | "noGame" | "waitingForGame" | "ready" }
  | { state: "working"; step: GameDataStep }
  | { state: "failed"; message: string };

export type GameDataStatus = GameDataState & {
  /** Where the item icons are; null until the game data has been extracted once. */
  iconDir: string | null;
  /** The Steam build the catalogue in use was extracted from. */
  catalogBuild: string;
  /** Goes up whenever a new catalogue is installed. */
  generation: number;
  /** Whether the game data includes the map's height map. */
  hasTerrain: boolean;
  /** The map's detail height tiles per side; 0 without them. */
  detailTiles: number;
};

export const gameDataStatus = () => invoke<GameDataStatus>("game_data_status");

/** The map's height map, one value per map cell row by row from the north; empty when there's none. */
export const mapTerrain = async () => {
  const bytes = await invoke<ArrayBuffer>("map_terrain");
  return new Uint16Array(bytes, 0, bytes.byteLength >> 1);
};

/** A detail height tile as raw BC4, `x` from the west and `y` from the south; empty when there's none. */
export const mapDetail = async (x: number, y: number) =>
  new Uint8Array(await invoke<ArrayBuffer>("map_detail", { x, y }));

export const retryGameData = () => invoke<void>("retry_game_data");
