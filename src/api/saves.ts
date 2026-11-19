import { invoke } from "@tauri-apps/api/core";
import type { Detail, Report, ScanResult } from "../types/report";

export const scanSaveFolders = (customPath: string | null) =>
  invoke<ScanResult>("scan_saves", { customPath });

export const analyseSaves = (characterPath: string, worldPath: string | null) =>
  invoke<Report>("analyse_saves", { characterPath, worldPath });

/** Null when the entry isn't in the last analysis. */
export const entryDetail = (category: string, id: number) =>
  invoke<Detail | null>("entry_detail", { category, id });

/**
 * The map of the last analysis, row by row from the north: each byte is a biome number (1-based in report biome
 * order, 0 outside every biome) with 0x80 set when uncovered. Empty when there's no map.
 */
export const mapGrid = async () => new Uint8Array(await invoke<ArrayBuffer>("map_grid"));

export const fileStamps = (paths: string[]) =>
  invoke<(number | null)[]>("file_stamps", { paths });
