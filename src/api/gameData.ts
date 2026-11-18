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
};

export const gameDataStatus = () => invoke<GameDataStatus>("game_data_status");

export const retryGameData = () => invoke<void>("retry_game_data");
