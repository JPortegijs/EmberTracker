export type SaveKind = "character" | "world" | "global" | "legacy" | "unknown";

export type SaveFile = {
  path: string;
  name: string;
  source: string;
  kind: SaveKind;
  size: number;
  modifiedMs: number | null;
  characterName: string | null;
  level: number | null;
  worldName: string | null;
};

export type ScanResult = {
  files: SaveFile[];
  searched: { path: string; source: string; exists: boolean }[];
  warnings: string[];
};

export type Measure = "collected" | "discovered" | "completed" | "unknown";
export type Group = "collections" | "progression" | "exploration";

/** A position in metres: x grows eastwards, z northwards. */
export type Pos = [number, number];

/**
 * `id` is unique within the entry's category. `biome` and `group` are empty when an entry has none; `icon` names
 * a file in the extracted icons folder. `limited` entries (event, DLC and Twitch-drop items) only count toward a
 * total once found.
 */
export type Entry = {
  id: number;
  name: string;
  biome: string;
  group: string;
  done: boolean;
  icon?: string;
  limited?: boolean;
  pos?: Pos;
  /** An item's debug name, which says what kind of item it is (`Armor_T5_Warrior_Tank_Helmet`). */
  code?: string;
};

export type Category = {
  id: string;
  group: Group;
  title: string;
  measure: Measure;
  found: number | null;
  total: number | null;
  percent: number | null;
  exactTotal: boolean;
  countsTowardOverall: boolean;
  note: string;
  entries: Entry[];
};

/** `id` matches the category whose entries this part counts. */
export type BiomePart = { id: string; title: string; found: number | null; total: number };

/** `revealed` is the percentage of the biome's map area the character has uncovered. */
export type Biome = { name: string; parts: BiomePart[]; percent: number | null; revealed: number | null };

/**
 * A base's Flame Altar, at the centre of its build zone. `id` is the base's GUID, which survives renumbered base
 * sections; `size` is the zone's side in metres and `level` is null when that isn't an altar level's size. `name` is
 * the name the player gave it, null when it hasn't been renamed. `built` lists the zone's 2 m cells with building
 * blocks in them.
 */
export type Altar = {
  id: string;
  section: string;
  pos: Pos;
  height: number;
  size: number;
  level: number | null;
  name: string | null;
  built: BuiltCell[];
};

/**
 * A 2 m cell of an altar's zone with building blocks, counted like the build planner's cells. `top` is the highest
 * building block's top in metres above the zone's centre.
 */
export type BuiltCell = { x: number; z: number; top: number };

export type SkillRank = { name: string; description: string; rank: number; max: number };

export type Report = {
  character: {
    name: string | null;
    level: number | null;
    xp: number | null;
    skillNodes: number | null;
    skillRanks: number | null;
    skills: SkillRank[];
    knowledgeEntries: number | null;
    revision: number;
  };
  world: {
    name: string | null;
    bases: number;
    altars: Altar[];
    /** Unix seconds. */
    savedAt: number | null;
    revision: number;
    sectionCount: number;
    sections: { name: string; count: number }[];
  } | null;
  categories: Category[];
  biomes: Biome[];
  overall: { percent: number | null; included: string[] };
  warnings: string[];
  /** `mapScale` is metres per map cell; 0 when there's no map. */
  catalogue: { source: string; gameData: string; entries: number; mapScale: number };
};

/** Another entry; `category` is empty when it has no page of its own. */
export type DetailLink = { category: string; id: number; name: string; done: boolean; icon?: string; note?: string };

export type Detail = {
  category: string;
  categoryTitle: string;
  entry: Entry;
  facts: { label: string; value: string }[];
  texts: { label: string; body: string }[];
  steps: string[];
  places: Pos[];
  variants: { label: string; states: string[] }[];
  recipes: { label: string; station: string; count: number; inputs: DetailLink[]; states: string[] }[];
  sections: { title: string; links: DetailLink[] }[];
};
