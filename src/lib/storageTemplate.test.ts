/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import catalogJson from "../../crates/ember-save/catalog/catalog.json?raw";
import type { Category, Entry } from "../types/report";
import { CHEST_NAME_MAX, fillPlan, type FilledGroup } from "./storagePlan";
import { PLAN_TEMPLATES, TEMPLATE_PLAN } from "./storageTemplate";

const ENORMOUS_SLOTS = 72;
/**
 * Every kind of block is 75 items and every ingredient 79, a few over; the plan keeps them together anyway. Nobody
 * holds one of each of the 95 cooked meals or 102 spell charges at once, so each shares one chest.
 */
const OVER_ON_PURPOSE = ["Building Blocks", "Ingredients", "Cooked Meals", "Spells"];

/** Report id per catalog category, as `ITEM_CATEGORIES` in crates/ember-save/src/progress.rs. */
const SOURCES: Record<string, string> = {
  Collectibles: "collectibles",
  Weapons: "weapons",
  Equipment: "equipment",
  WeaponGem: "gems",
  Tools: "tools",
  Instrument: "instruments",
  FishingRod: "fishing",
  Ammunition: "ammunition",
  Consumables: "consumables",
  Materials: "materials",
  AnimalFood: "animal-food",
  BuildTools: "building",
};

const isLimited = (code: string) => {
  const d = code.toLowerCase();
  return (
    ["twitchdrop", "dlc", "halloween", "christmas", "_debug_", "unused"].some(p => d.includes(p)) ||
    d.startsWith("test_") ||
    d.endsWith("_test")
  );
};

/**
 * Every catalog item as the save report lists it for a character who has found nothing: merged by name, with the
 * first variant's debug name, and limited only when every variant is.
 */
function catalogCategories(): Category[] {
  type Row = [number, string, number, string, string, string, string];
  const rows = (JSON.parse(catalogJson) as { knowledge: Row[] }).knowledge;
  const byCategory = new Map<string, Map<string, Entry>>();
  for (const [id, kind, , category, name, code] of rows) {
    const source = SOURCES[category];
    if (kind !== "i" || !source) continue;
    const named = byCategory.get(source) ?? new Map<string, Entry>();
    byCategory.set(source, named);
    const e = named.get(name) ?? { id, name, code, biome: "", group: "", done: false, limited: true };
    e.limited = e.limited && isLimited(code);
    named.set(name, e);
  }
  return [...byCategory].map(([id, named]) => ({ id, entries: [...named.values()] }) as unknown as Category);
}

const chests = (groups: FilledGroup[]) => groups.flatMap(g => g.chests);
const size = (c: FilledGroup["chests"][number]) => c.sections.reduce((n, s) => n + s.items.length, 0);

describe("ready-made plans", () => {
  const categories = catalogCategories();

  it("offers the ready-made plan", () => {
    expect(PLAN_TEMPLATES.map(t => t.plan)).toEqual([TEMPLATE_PLAN]);
  });

  it("keeps every chest name within the limit", () => {
    const long = PLAN_TEMPLATES.flatMap(t => t.plan.groups.flatMap(g => g.chests))
      .map(c => c.name)
      .filter(n => n.length > CHEST_NAME_MAX);
    expect(long).toEqual([]);
  });

  it("fits every sorted chest in an Enormous Magic Chest", () => {
    const filled = fillPlan(TEMPLATE_PLAN, categories);
    const sorted = filled.groups.filter(g => g.title !== "Gear & Overflow");
    const over = chests(sorted)
      .filter(c => size(c) > ENORMOUS_SLOTS && !OVER_ON_PURPOSE.includes(c.name))
      .map(c => `${c.name}: ${size(c)}`);
    expect(over).toEqual([]);
    expect(chests(sorted).every(c => size(c) > 0)).toBe(true);
  });

  it("keeps food in two chests, spell charges in one, and music sheets with the instruments", () => {
    const where = new Map<string, string>();
    for (const c of chests(fillPlan(TEMPLATE_PLAN, categories).groups))
      for (const s of c.sections) for (const i of s.items) where.set(i.entry.code ?? "", c.name);
    const chestOf = (pattern: RegExp) => [...where].filter(([code]) => pattern.test(code)).map(([, chest]) => chest);

    expect(new Set(chestOf(/^_*Food_(grilled_)?T[1-7]_(dish|fish)_/))).toEqual(new Set(["Cooked Meals"]));
    expect(new Set(chestOf(/_raw_dish_|_processed_(hydration_|grain_Rice)|_(roasted|ground)_CoffeeBeans/))).toEqual(
      new Set(["Ingredients"]),
    );
    expect(new Set(chestOf(/^Ammo_T[0-7][^_]*_Spell_/))).toEqual(new Set(["Spells"]));
    expect(new Set(chestOf(/_bard_song_/))).toEqual(new Set(["Music & Instruments"]));
  });

  it("keeps rings and backpacks apart from the armor", () => {
    const where = new Map<string, string>();
    for (const c of chests(fillPlan(TEMPLATE_PLAN, categories).groups))
      for (const s of c.sections) for (const i of s.items) where.set(i.entry.code ?? "", c.name);
    const chestOf = (pattern: RegExp) => [...where].filter(([code]) => pattern.test(code)).map(([, chest]) => chest);

    expect(new Set(chestOf(/^_*(Ring|Backpack)_/))).toEqual(new Set(["Accessories"]));
    expect(new Set(chestOf(/^_*Armor_/))).toEqual(new Set(["Armor"]));
  });

  it("names only the material when a potted plant or building piece shares its name", () => {
    const where = new Map<string, string>();
    for (const c of chests(fillPlan(TEMPLATE_PLAN, categories).groups))
      for (const s of c.sections) for (const i of s.items) where.set(i.entry.code ?? "", c.name);

    expect(where.get("Material_T2_Indigo_Plant")).toBe("Crops, Soil & Feed");
    expect(where.get("Flower_Pot_Round_Large_Indigo")).toBe("Furniture & Decor");
    expect(where.get("Material_T1_FogTerrain_Mycelium")).toBe("Shroud Materials");
    expect(where.get("Material_T3_Overgrowth_Mycelium")).toBe("Bricks & Terrain");
    expect(where.get("Build_TerrainMaterial_T2_TallTree_Bark")).toBe("Bricks & Terrain");
  });
});
