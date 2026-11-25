import { useLocation } from "react-router";
import {
  Activity, Boxes, Compass, LandPlot, ListChecks, Map as MapIcon, Mountain, ScrollText, Settings, Trophy, UserRound, Warehouse,
  type LucideIcon,
} from "lucide-react";
import type { Group } from "./types/report";

export type Section = {
  path: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  title: string;
  intro: string;
  group?: Group;
  /** Tools rather than progress: shown at the bottom of the sidebar, apart from the journey. */
  utility?: boolean;
};

export const OVERVIEW_PATH = "/";
export const SETTINGS_PATH = "/settings";
export const BIOMES_PATH = "/biomes";
export const CHECKLIST_PATH = "/checklist";
export const MAP_PATH = "/map";
export const CHARACTER_PATH = "/character";
export const STORAGE_PATH = `${CHARACTER_PATH}/storage`;
export const BUILD_PATH = `${CHARACTER_PATH}/build`;
const ENTRY_PATH = "/entry";

/** Link to one entry's detail page. */
export const entryLink = (category: string, id: number) => `${ENTRY_PATH}/${category}/${id}`;

/** Link to the checklist, optionally filtered to one category and biome. */
export function checklistLink(category?: string, biome?: string) {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  if (biome) params.set("biome", biome);
  const query = params.toString();
  return query ? `${CHECKLIST_PATH}?${query}` : CHECKLIST_PATH;
}

export const sections: Section[] = [
  // The overview first, then from the shortest label to the longest. Each hint is set a little wider than its label
  // (the hint's smaller italic needs more letters for that).
  { path: OVERVIEW_PATH, label: "Overview", hint: "All your progress", icon: Activity, title: "The road to 100%", intro: "Only what your saves can prove. Everything else is marked unknown, not missing." },
  { path: MAP_PATH, label: "Map", hint: "The world", icon: MapIcon, title: "Map of Embervale", intro: "What this character has uncovered, with every place the game tracks." },
  { path: BIOMES_PATH, label: "Biomes", hint: "Eight regions", icon: Mountain, title: "Biomes", intro: "Every biome of Embervale, from the Springlands to Cinder's Cradle." },
  { path: CHECKLIST_PATH, label: "Checklist", hint: "Everything listed", icon: ListChecks, title: "Checklist", intro: "Every item, place and note the game tracks, with what you've found and what's left." },
  { path: "/exploration", label: "Exploration", hint: "Shrines, spires & lore", icon: Compass, title: "Exploration", group: "exploration",
    intro: "The shrines, sanctums, spires and obelisks you've reached, the places you've discovered and the lore you've read." },
  { path: "/progression", label: "Progression", hint: "Wells, roots & quests", icon: Trophy, title: "Progression", group: "progression",
    intro: "Elixir Wells cleared, Shroud Roots destroyed, recipes learned, survivors rescued and quests completed." },
  { path: "/collections", label: "Collections", hint: "Items & journal sets", icon: Boxes, title: "Collections", group: "collections",
    intro: "Every item you've picked up, and how far along each of the journal's collection sets is." },
  { path: SETTINGS_PATH, label: "Settings", hint: "Saves & folders", icon: Settings, title: "Settings", intro: "How EmberTracker finds and reads your saves.", utility: true },
];

/** Entry pages aren't in the sidebar. */
const entrySection: Section = {
  path: ENTRY_PATH, label: "Details", hint: "", icon: ScrollText, title: "Details",
  intro: "What the game files and your saves say about this entry.",
};

/** The character's own pages, opened from the character card rather than the sidebar list. */
export const characterSections: Section[] = [
  { path: CHARACTER_PATH, label: "Character", hint: "", icon: UserRound, title: "Your character",
    intro: "Who you're playing, and the plans you keep for this character." },
  { path: STORAGE_PATH, label: "Storage plan", hint: "Twenty chests", icon: Warehouse, title: "Storage plan",
    intro: "Twenty chests, and which of your items goes into which." },
  { path: BUILD_PATH, label: "Build planner", hint: "Lay out a base", icon: LandPlot, title: "Build planner",
    intro: "Lay out a base from above, on the grid of a Flame Altar's build zone." },
];

export const sectionForGroup = (group: Group) => sections.find(s => s.group === group)!;

export function useCurrentSection() {
  const { pathname } = useLocation();
  if (pathname.startsWith(`${ENTRY_PATH}/`)) return entrySection;
  return [...sections, ...characterSections].find(s => s.path === pathname) ?? sections[0];
}
