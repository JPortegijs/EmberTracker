import { invoke } from "@tauri-apps/api/core";
import type { Report, ScanResult } from "../types/report";

export const scanSaveFolders = (customPath: string | null) =>
  invoke<ScanResult>("scan_saves", { customPath });

export const analyseSaves = (characterPath: string, worldPath: string | null) =>
  invoke<Report>("analyse_saves", { characterPath, worldPath });

export const fileStamps = (paths: string[]) =>
  invoke<(number | null)[]>("file_stamps", { paths });
