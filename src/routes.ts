import { useLocation } from "react-router";
import { Activity, Boxes, Compass, ListChecks, Map as MapIcon, Mountain, ScrollText, Settings, Trophy, type LucideIcon } from "lucide-react";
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

const journeyIntro = "Your Enshrouded journey, gathered in one place.";

export const OVERVIEW_PATH = "/";
export const SETTINGS_PATH = "/settings";
export const BIOMES_PATH = "/biomes";
export const CHECKLIST_PATH = "/checklist";
export const MAP_PATH = "/map";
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
  { path: OVERVIEW_PATH, label: "Overview", hint: "Dashboard", icon: Activity, title: "The road to 100%", intro: "Only what your saves can prove. Everything else is marked unknown, not missing." },
  { path: MAP_PATH, label: "Map", hint: "Fog of war & places", icon: MapIcon, title: "Map of Embervale", intro: "What this character has uncovered, with every place the game tracks." },
  { path: BIOMES_PATH, label: "Biomes", hint: "Progress per biome", icon: Mountain, title: "Biomes", intro: "Every biome of Embervale, from the Springlands to Cinder's Cradle." },
  { path: "/collections", label: "Collections", hint: "Items & gear", icon: Boxes, title: "Collections", intro: journeyIntro, group: "collections" },
  { path: "/progression", label: "Progression", hint: "Wells, roots & quests", icon: Trophy, title: "Progression", intro: journeyIntro, group: "progression" },
  { path: "/exploration", label: "Exploration", hint: "Map & lore", icon: Compass, title: "Exploration", intro: journeyIntro, group: "exploration" },
  { path: CHECKLIST_PATH, label: "Still to find", hint: "Everything, item by item", icon: ListChecks, title: "Still to find", intro: "Every item, place and note the game tracks, with what you've found and what's left." },
  { path: SETTINGS_PATH, label: "Settings", hint: "Save files & preferences", icon: Settings, title: "Settings", intro: "How EmberTracker finds and reads your saves.", utility: true },
];

/** Entry pages aren't in the sidebar. */
const entrySection: Section = {
  path: ENTRY_PATH, label: "Details", hint: "", icon: ScrollText, title: "Details",
  intro: "What the game files and your saves say about this entry.",
};

export const sectionForGroup = (group: Group) => sections.find(s => s.group === group)!;

export function useCurrentSection() {
  const { pathname } = useLocation();
  if (pathname.startsWith(`${ENTRY_PATH}/`)) return entrySection;
  return sections.find(s => s.path === pathname) ?? sections[0];
}
