import { useLocation } from "react-router";
import { Activity, Boxes, Compass, Database, Trophy, type LucideIcon } from "lucide-react";
import type { Group } from "./types/report";

export type Section = {
  path: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  title: string;
  intro: string;
  group?: Group;
};

const journeyIntro = "Your Enshrouded journey, gathered in one place.";

export const OVERVIEW_PATH = "/";
export const SAVES_PATH = "/saves";

export const sections: Section[] = [
  { path: OVERVIEW_PATH, label: "Overview", hint: "Dashboard", icon: Activity, title: "The road to 100%", intro: "Only what your saves can prove. Everything else is marked unknown, not missing." },
  { path: "/collections", label: "Collections", hint: "Items & gear", icon: Boxes, title: "Collections", intro: journeyIntro, group: "collections" },
  { path: "/progression", label: "Progression", hint: "Wells, roots & quests", icon: Trophy, title: "Progression", intro: journeyIntro, group: "progression" },
  { path: "/exploration", label: "Exploration", hint: "Map & lore", icon: Compass, title: "Exploration", intro: journeyIntro, group: "exploration" },
  { path: SAVES_PATH, label: "Save manager", hint: "Local save files", icon: Database, title: "Save manager", intro: journeyIntro },
];

export const sectionForGroup = (group: Group) => sections.find(s => s.group === group)!;

export function useCurrentSection() {
  const { pathname } = useLocation();
  return sections.find(s => s.path === pathname) ?? sections[0];
}
