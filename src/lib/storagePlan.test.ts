import { describe, expect, it } from "vitest";
import type { Category, Entry } from "../types/report";
import { fillPlan, type FilledGroup } from "./storagePlan";

let nextId = 1;
const entry = (name: string, code = "", more: Partial<Entry> = {}): Entry => ({
  id: nextId++,
  name,
  code,
  biome: "",
  group: "",
  done: false,
  ...more,
});

const category = (id: string, entries: Entry[]): Category =>
  ({
    id,
    group: "collections",
    title: id,
    measure: "collected",
    found: 0,
    total: entries.length,
    entries,
  }) as unknown as Category;

/** The chest and section an item went into, by item name. */
function placements(groups: FilledGroup[]) {
  const where = new Map<string, string>();
  for (const g of groups)
    for (const c of g.chests)
      for (const s of c.sections) {
        for (const i of s.items) where.set(i.entry.name, `${c.name} / ${s.title ?? ""}`);
      }
  return where;
}

describe("fillPlan", () => {
  it("numbers the twenty chests in order", () => {
    const chests = fillPlan([]).flatMap(g => g.chests);
    expect(chests).toHaveLength(20);
    expect(chests.map(c => c.number)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it("puts named items in their chest before any rule can take them", () => {
    const where = placements(fillPlan([category("materials", [entry("Wood Logs", "Wood_Log")])]));
    expect(where.get("Wood Logs")).toBe("Wood & Plants / Wood");
  });

  it("places items by rule and sorts them by tier", () => {
    const groups = fillPlan([
      category("weapons", [
        entry("Big Sword", "Weapon_T5_2H_GreatSword_A"),
        entry("Small Sword", "Weapon_T1_1H_Sword_A"),
      ]),
    ]);
    const swords = groups
      .flatMap(g => g.chests)
      .flatMap(c => c.sections)
      .find(s => s.title === "Swords")!;
    expect(swords.items.map(i => i.entry.name)).toEqual(["Small Sword", "Big Sword"]);
  });

  it("sends items nothing takes to the overflow chest", () => {
    const where = placements(fillPlan([category("materials", [entry("Mystery Goo", "Something_New")])]));
    expect(where.get("Mystery Goo")).toBe("Overflow & Unsorted / Not sorted yet");
  });

  it("only shows event items once found, and never stores abilities or cosmetics", () => {
    const where = placements(
      fillPlan([
        category("materials", [entry("Dodge Roll"), entry("Event Thing", "Twitch", { limited: true })]),
        category("equipment", [
          entry("Fancy Hat", "Vanity_Hat"),
          entry("Found Event Thing", "Twitch", { limited: true, done: true }),
        ]),
      ]),
    );
    expect(where.has("Dodge Roll")).toBe(false);
    expect(where.has("Fancy Hat")).toBe(false);
    expect(where.has("Event Thing")).toBe(false);
    expect(where.has("Found Event Thing")).toBe(true);
  });
});
