const SELECTION_KEY = "embertracker.selection";
const CUSTOM_PATH_KEY = "embertracker.customPath";
const SIDEBAR_KEY = "embertracker.sidebarCollapsed";

export type Selection = { character?: string; world?: string };

export function loadSelection(): Selection {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SELECTION_KEY) ?? "{}");
    return parsed && typeof parsed === "object" ? (parsed as Selection) : {};
  } catch {
    return {};
  }
}
export const saveSelection = (selection: Selection) => localStorage.setItem(SELECTION_KEY, JSON.stringify(selection));

export const loadCustomPath = () => localStorage.getItem(CUSTOM_PATH_KEY) ?? "";
export const saveCustomPath = (path: string) => localStorage.setItem(CUSTOM_PATH_KEY, path);

/** Until the sidebar is toggled once, it starts collapsed on narrow windows. */
export function loadSidebarCollapsed() {
  const stored = localStorage.getItem(SIDEBAR_KEY);
  return stored === null ? window.innerWidth <= 1100 : stored === "true";
}
export const saveSidebarCollapsed = (collapsed: boolean) => localStorage.setItem(SIDEBAR_KEY, String(collapsed));
