const SELECTION_KEY = "embertracker.selection";
const CUSTOM_PATH_KEY = "embertracker.customPath";

export type Selection = { character?: string; world?: string };

export const loadSelection = (): Selection => JSON.parse(localStorage.getItem(SELECTION_KEY) ?? "{}");
export const saveSelection = (selection: Selection) => localStorage.setItem(SELECTION_KEY, JSON.stringify(selection));

export const loadCustomPath = () => localStorage.getItem(CUSTOM_PATH_KEY) ?? "";
export const saveCustomPath = (path: string) => localStorage.setItem(CUSTOM_PATH_KEY, path);
