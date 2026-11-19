import { invoke } from "@tauri-apps/api/core";

/** The version of a newer EmberTracker release, or null when this one is the latest (or GitHub can't be reached). */
export const checkForUpdate = () => invoke<string | null>("check_for_update");

export const openReleasesPage = () => invoke<void>("open_releases_page");
