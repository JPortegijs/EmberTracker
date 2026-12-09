/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import catalogJson from "../../crates/ember-save/catalog/catalog.json?raw";
import type { Category, Entry } from "../types/report";
import { fillPlan, type FilledGroup } from "./storagePlan";
import { PLAN_TEMPLATES, TEMPLATE_PLAN } from "./storageTemplate";

const ENORMOUS_SLOTS = 72;
/** Every kind of block is 75 items, a few over; the plan keeps them together anyway. */
const OVER_ON_PURPOSE = ["Building Blocks"];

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

  it("fits every sorted chest in an Enormous Magic Chest", () => {
    const filled = fillPlan(TEMPLATE_PLAN, categories);
    const sorted = filled.groups.filter(g => g.title !== "Spill-over");
    const over = chests(sorted)
      .filter(c => size(c) > ENORMOUS_SLOTS && !OVER_ON_PURPOSE.includes(c.name))
      .map(c => `${c.name}: ${size(c)}`);
    expect(over).toEqual([]);
    expect(chests(sorted).every(c => size(c) > 0)).toBe(true);
  });

  it("splits meals and spell charges by tier, and keeps music sheets with the instruments", () => {
    const where = new Map<string, string>();
    for (const c of chests(fillPlan(TEMPLATE_PLAN, categories).groups))
      for (const s of c.sections) for (const i of s.items) where.set(i.entry.code ?? "", c.name);
    const chestOf = (pattern: RegExp) => [...where].filter(([code]) => pattern.test(code)).map(([, chest]) => chest);

    expect(new Set(chestOf(/^_*Food_T[1-4]_dish_/))).toEqual(new Set(["Meals, tiers 1–4"]));
    expect(new Set(chestOf(/^_*Food_T[5-7]_dish_/))).toEqual(new Set(["Meals, tiers 5–7"]));
    expect(new Set(chestOf(/^Ammo_T[0-5]_Spell_/))).toEqual(new Set(["Spells, tiers 0–5"]));
    expect(new Set(chestOf(/^Ammo_T[67]_Spell_/))).toEqual(new Set(["Spells, tiers 6–7"]));
    expect(new Set(chestOf(/_bard_song_/))).toEqual(new Set(["Music & Instruments"]));
  });
});
