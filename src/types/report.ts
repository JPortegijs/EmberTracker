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
};

export type ScanResult = {
  files: SaveFile[];
  searched: { path: string; source: string; exists: boolean }[];
  warnings: string[];
};

export type Measure = "collected" | "discovered" | "completed" | "unknown";
export type Group = "collections" | "progression" | "exploration";

/** `biome` and `group` are empty when an entry has none; `icon` names a file in the extracted icons folder. */
export type Entry = { name: string; biome: string; group: string; done: boolean; icon?: string };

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

export type Biome = { name: string; parts: BiomePart[]; percent: number | null };

export type Report = {
  character: {
    name: string | null;
    level: number | null;
    xp: number | null;
    skillNodes: number | null;
    skillRanks: number | null;
    knowledgeEntries: number | null;
    revision: number;
  };
  world: { revision: number; sectionCount: number; sections: { name: string; count: number }[] } | null;
  categories: Category[];
  biomes: Biome[];
  overall: { percent: number | null; included: string[] };
  warnings: string[];
  catalogue: { source: string; gameData: string; entries: number };
};
