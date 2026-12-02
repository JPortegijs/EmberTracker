import { useLocation } from "react-router";
import {
  Activity,
  Boxes,
  LandPlot,
  Map as MapIcon,
  Mountain,
  ScrollText,
  Settings,
  UserRound,
  Warehouse,
  type LucideIcon,
} from "lucide-react";

export type Section = {
  path: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  title: string;
  intro: string;
  /** Tools rather than progress: shown at the bottom of the sidebar, apart from the journey. */
  utility?: boolean;
};

export const OVERVIEW_PATH = "/";
export const SETTINGS_PATH = "/settings";
export const BIOMES_PATH = "/biomes";
export const COLLECTIONS_PATH = "/collections";
export const MAP_PATH = "/map";
export const CHARACTER_PATH = "/character";
export const STORAGE_PATH = `${CHARACTER_PATH}/storage`;
export const BUILD_PATH = `${CHARACTER_PATH}/build`;
const ENTRY_PATH = "/entry";

/** The build planner's id for the plan that isn't tied to an altar. */
export const FREE_PLAN_ID = "free";
/** Link to the build plan of one altar, by its base's GUID, or to the free plan. */
export const buildLink = (altar: string) => `${BUILD_PATH}/${altar}`;

/** Link to one entry's detail page. */
export const entryLink = (category: string, id: number) => `${ENTRY_PATH}/${category}/${id}`;

/** Link to the collections, optionally filtered to one category and biome. */
export function collectionsLink(category?: string, biome?: string) {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  if (biome) params.set("biome", biome);
  const query = params.toString();
  return query ? `${COLLECTIONS_PATH}?${query}` : COLLECTIONS_PATH;
}

export const sections: Section[] = [
  // The overview first, then from the shortest label to the longest. Each hint is set a little wider than its label
  // (the hint's smaller italic needs more letters for that).
  {
    path: OVERVIEW_PATH,
    label: "Overview",
    hint: "All your progress",
    icon: Activity,
    title: "The road to 100%",
    intro: "Only what your saves can prove. Everything else is marked unknown, not missing.",
  },
  {
    path: MAP_PATH,
    label: "Map",
    hint: "The world",
    icon: MapIcon,
    title: "Map of Embervale",
    intro: "What this character has uncovered, with every place the game tracks.",
  },
  {
    path: BIOMES_PATH,
    label: "Biomes",
    hint: "Eight regions",
    icon: Mountain,
    title: "Biomes",
    intro: "Every biome of Embervale, from the Springlands to Cinder's Cradle.",
  },
  {
    path: COLLECTIONS_PATH,
    label: "Collections",
    hint: "Items, places & lore",
    icon: Boxes,
    title: "Collections",
    intro: "Every item, place and note the game tracks, with what you've found and what's left.",
  },
  {
    path: SETTINGS_PATH,
    label: "Settings",
    hint: "",
    icon: Settings,
    title: "Settings",
    intro: "How EmberTracker finds and reads your saves.",
    utility: true,
  },
];

/** Entry pages aren't in the sidebar. */
const entrySection: Section = {
  path: ENTRY_PATH,
  label: "Details",
  hint: "",
  icon: ScrollText,
  title: "Details",
  intro: "What the game files and your saves say about this entry.",
};

/** The character's own pages, opened from the character card rather than the sidebar list. */
export const characterSections: Section[] = [
  {
    path: CHARACTER_PATH,
    label: "Character",
    hint: "",
    icon: UserRound,
    title: "Your character",
    intro: "Who you're playing, and the plans you keep for this character.",
  },
  {
    path: STORAGE_PATH,
    label: "Storage plan",
    hint: "Twenty chests",
    icon: Warehouse,
    title: "Storage plan",
    intro: "Twenty chests, and which of your items goes into which.",
  },
  {
    path: BUILD_PATH,
    label: "Build planner",
    hint: "Lay out a base",
    icon: LandPlot,
    title: "Build planner",
    intro: "Lay out a base from above, on the grid of a Flame Altar's build zone.",
  },
];

export function useCurrentSection() {
  const { pathname } = useLocation();
  if (pathname.startsWith(`${ENTRY_PATH}/`)) return entrySection;
  const path = pathname.startsWith(`${BUILD_PATH}/`) ? BUILD_PATH : pathname;
  return [...sections, ...characterSections].find(s => s.path === path) ?? sections[0];
}
