import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Category, Entry } from "../types/report";
import {
  exportStoragePlan,
  fillPlan,
  importStoragePlan,
  loadStoragePlan,
  parseStoragePlan,
  placeItem,
  saveStoragePlan,
  type FilledGroup,
  type StoragePlan,
} from "./storagePlan";
import { TEMPLATE_PLAN } from "./storageTemplate";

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

const fillTemplate = (categories: Category[]) => fillPlan(TEMPLATE_PLAN, categories).groups;

describe("fillPlan", () => {
  it("numbers the template's chests in order", () => {
    const chests = fillTemplate([]).flatMap(g => g.chests);
    expect(chests.map(c => c.number)).toEqual(Array.from({ length: chests.length }, (_, i) => i + 1));
  });

  it("puts named items in their chest before any rule can take them", () => {
    const where = placements(fillTemplate([category("materials", [entry("Wood Logs", "Wood_Log")])]));
    expect(where.get("Wood Logs")).toBe("Wood & Plants / Wood");
  });

  it("places items by rule and sorts them by tier", () => {
    const groups = fillTemplate([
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

  it("sends items nothing takes to the catch-all chest", () => {
    const where = placements(fillTemplate([category("materials", [entry("Mystery Goo", "Something_New")])]));
    expect(where.get("Mystery Goo")).toBe("Overflow & Unsorted / Not sorted yet");
  });

  it("keeps items nothing takes apart when no chest is the catch-all", () => {
    const plan: StoragePlan = {
      groups: [{ title: "Row", icon: "package", color: "gold", chests: [{ name: "A", note: "", sections: [] }] }],
    };
    const filled = fillPlan(plan, [category("materials", [entry("Mystery Goo", "Something_New")])]);
    expect(filled.groups[0].chests[0].sections).toEqual([]);
    expect(filled.unsorted.map(i => i.entry.name)).toEqual(["Mystery Goo"]);
  });

  it("ignores rules whose pattern isn't valid", () => {
    const plan: StoragePlan = {
      groups: [
        {
          title: "Row",
          icon: "package",
          color: "gold",
          chests: [{ name: "A", note: "", sections: [{ rules: [{ source: "materials", match: "(" }] }] }],
        },
      ],
    };
    const filled = fillPlan(plan, [category("materials", [entry("Goo", "Goo")])]);
    expect(filled.unsorted).toHaveLength(1);
  });

  it("only shows event items once found, and never stores abilities or cosmetics", () => {
    const where = placements(
      fillTemplate([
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

describe("placeItem", () => {
  it("names an item in one section only, moving it out of any other", () => {
    const plan: StoragePlan = {
      groups: [
        {
          title: "Row",
          icon: "package",
          color: "gold",
          chests: [
            { name: "A", note: "", sections: [{ items: ["Wood Logs", "Stone"] }] },
            { name: "B", note: "", sections: [{}, { items: ["Resin"] }] },
          ],
        },
      ],
    };
    placeItem(plan, "Wood Logs", { gi: 0, ci: 1, si: 1 });
    placeItem(plan, "Stone", { gi: 0, ci: 1, si: 0 });
    expect(plan.groups[0].chests[0].sections).toEqual([{}]);
    expect(plan.groups[0].chests[1].sections).toEqual([{ items: ["Stone"] }, { items: ["Resin", "Wood Logs"] }]);
  });
});

describe("plan files", () => {
  it("brings an exported plan back as it was", () => {
    expect(importStoragePlan(exportStoragePlan(TEMPLATE_PLAN))).toEqual(TEMPLATE_PLAN);
  });

  it("keeps what's valid in a plan and fills in the rest", () => {
    const plan = parseStoragePlan({
      groups: [
        {
          title: "Row",
          icon: "no-such-icon",
          color: "plaid",
          chests: [
            {
              name: "A",
              catchAll: "yes",
              sections: [{ title: 5, items: ["Wood Logs", 3, ""], rules: [{ source: "nowhere", match: "x" }] }],
            },
          ],
        },
        "junk",
      ],
    });
    expect(plan).toEqual({
      groups: [
        {
          title: "Row",
          icon: "package",
          color: "gold",
          chests: [{ name: "A", note: "", sections: [{ items: ["Wood Logs"] }] }],
        },
      ],
    });
  });

  it("reads the British `colour` and `grey` of older plans", () => {
    const plan = parseStoragePlan({ groups: [{ title: "Row", icon: "package", colour: "grey", chests: [] }] });
    expect(plan.groups[0].color).toBe("gray");
  });

  it("refuses files that aren't an exported plan", () => {
    expect(() => importStoragePlan("{}")).toThrow("isn't an exported storage plan");
    expect(() => importStoragePlan("not json")).toThrow("isn't an exported storage plan");
    expect(() => importStoragePlan(JSON.stringify({ kind: "embertracker.buildPlan", plan: {} }))).toThrow();
  });
});

describe("plan storage", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("has no plan until one is set up, and keeps the one saved", () => {
    expect(loadStoragePlan()).toBeNull();
    saveStoragePlan(TEMPLATE_PLAN);
    expect(loadStoragePlan()).toEqual(TEMPLATE_PLAN);
  });
});
