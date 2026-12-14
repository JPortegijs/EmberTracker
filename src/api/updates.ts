import { invoke } from "@tauri-apps/api/core";

export type AvailableUpdate = { version: string };

/** Null when this is the latest release. */
export const checkUpdate = () => invoke<AvailableUpdate | null>("check_update");

/** Downloads and installs the update found by the last check, then restarts the app; only settles when that fails. */
export const installUpdate = () => invoke<void>("install_update");
