import { invoke } from "@tauri-apps/api/core";

/** The Windows regional format; null fields fall back to the WebView's own. */
export type TimeFormat = { locale: string | null; hour12: boolean | null };

export const timeFormat = () => invoke<TimeFormat>("time_format");
