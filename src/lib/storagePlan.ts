import {
  Archive,
  Axe,
  BookOpen,
  Crown,
  Fish,
  Flame,
  FlaskConical,
  Gem,
  Hammer,
  Inbox,
  Key,
  Landmark,
  Leaf,
  Mountain,
  Package,
  PawPrint,
  Pickaxe,
  Shield,
  Shirt,
  Sprout,
  Swords,
  TreePine,
  Wheat,
  type LucideIcon,
} from "lucide-react";
import type { Category, Entry } from "../types/report";

/** The icons a row of chests can show, by the name a plan keeps. */
export const GROUP_ICONS: Record<string, { label: string; icon: LucideIcon }> = {
  mountain: { label: "Mountain", icon: Mountain },
  pickaxe: { label: "Pickaxe", icon: Pickaxe },
  tree: { label: "Tree", icon: TreePine },
  leaf: { label: "Leaf", icon: Leaf },
  sprout: { label: "Sprout", icon: Sprout },
  wheat: { label: "Wheat", icon: Wheat },
  fish: { label: "Fish", icon: Fish },
  paw: { label: "Paw", icon: PawPrint },
  shirt: { label: "Shirt", icon: Shirt },
  gem: { label: "Gem", icon: Gem },
  flask: { label: "Flask", icon: FlaskConical },
  flame: { label: "Flame", icon: Flame },
  hammer: { label: "Hammer", icon: Hammer },
  axe: { label: "Axe", icon: Axe },
  swords: { label: "Swords", icon: Swords },
  shield: { label: "Shield", icon: Shield },
  key: { label: "Key", icon: Key },
  book: { label: "Book", icon: BookOpen },
  crown: { label: "Crown", icon: Crown },
  landmark: { label: "Landmark", icon: Landmark },
  package: { label: "Package", icon: Package },
  archive: { label: "Archive", icon: Archive },
  inbox: { label: "Inbox", icon: Inbox },
};

/** Accent colors for a row of chests; each names a CSS modifier (`storage--stone`). */
export const GROUP_COLORS = [
  { id: "stone", label: "Stone" },
  { id: "violet", label: "Violet" },
  { id: "blood", label: "Blood" },
  { id: "green", label: "Green" },
  { id: "teal", label: "Teal" },
  { id: "blue", label: "Blue" },
  { id: "copper", label: "Copper" },
  { id: "ember", label: "Ember" },
  { id: "gold", label: "Gold" },
  { id: "gray", label: "Gray" },
] as const;

export type GroupColor = (typeof GROUP_COLORS)[number]["id"];

/** Items of report category `source` whose debug name matches `match`, a regular expression that ignores case. */
export type Rule = { source: string; match: string };

/** A part of a chest: items by the name the game shows (in every stored category), then items taken by rules. */
export type Section = { title?: string; items?: string[]; rules?: Rule[] };

/** `catchAll` takes the items no chest names or has a rule for, so items added by a game update still show up. */
export type Chest = { name: string; note: string; sections: Section[]; catchAll?: boolean };

/** A row of chests on the page. `icon` is a key of `GROUP_ICONS`. */
export type ChestGroup = { title: string; icon: string; color: GroupColor; chests: Chest[] };

export type StoragePlan = { groups: ChestGroup[] };

/** The longest chest name, so names stay short enough to read at a glance on a chest card. */
export const CHEST_NAME_MAX = 20;

/** The report categories whose items a plan stores. */
export const STORED_SOURCES = [
  "materials",
  "weapons",
  "equipment",
  "ammunition",
  "consumables",
  "building",
  "instruments",
  "collectibles",
  "gems",
  "tools",
  "fishing",
  "animal-food",
];

/** Names of items that aren't kept in a chest: abilities, fishing junk and retired items listed under "Materials". */
export const NOT_STORED = new Set([
  "Dodge Roll",
  "Dodge Roll Attack",
  "Special Ability",
  "Jump Attack",
  "Whirlwind Crescendo",
  "Blink",
  "Splash Dash",
  "Wet Boot",
  "Pearls",
  "Poison Gland",
]);

/**
 * Debug names of items that aren't kept in a chest: cosmetics and appearance options, survivors and animals, store
 * deliveries, building tools, projectiles, and enemy-only, test and retired items.
 */
const NOT_STORED_CODE = new RegExp(
  [
    /^_*(Vanity|NO_Vanity|Icon_|NPC_|NpcSummoner|Animal_(Farming|Baby)|Animal_Pet_(Dog|Cat)|Prop_DLCDelivery|BuildTool_|Blueprint_|Test_)/,
    /_TEST$|NPC_ONLY|DEPRECATED|_Unarmed_|^Ammo_Enemy|_Projectile$/,
  ]
    .map(r => r.source)
    .join("|"),
  "i",
);

export type StoredItem = { source: string; entry: Entry };
export type FilledSection = { title?: string; items: StoredItem[] };
export type FilledChest = { number: number; name: string; note: string; sections: FilledSection[] };
export type FilledGroup = Omit<ChestGroup, "chests"> & { chests: FilledChest[] };
/**
 * `leftover` holds the items no chest names or has a rule for; they're in the catch-all chest, or in `unsorted` when
 * the plan has none.
 */
export type FilledPlan = { groups: FilledGroup[]; unsorted: StoredItem[]; leftover: StoredItem[] };

/** Every item a chest could hold. Event, DLC and Twitch-drop items only show up once found, as everywhere else. */
export function storableItems(categories: Category[]): StoredItem[] {
  const stored = (e: Entry) => !NOT_STORED.has(e.name) && !NOT_STORED_CODE.test(e.code ?? "") && (e.done || !e.limited);
  return STORED_SOURCES.flatMap(source =>
    (categories.find(c => c.id === source)?.entries ?? []).filter(stored).map(entry => ({ source, entry })),
  );
}

const compiled = new Map<string, RegExp | null>();

/** A rule's pattern as a regular expression, or null when it isn't a valid one. */
export function compileRule(match: string): RegExp | null {
  if (!compiled.has(match)) {
    let re: RegExp | null = null;
    try {
      re = match.trim() ? new RegExp(match, "i") : null;
    } catch {
      re = null;
    }
    compiled.set(match, re);
  }
  return compiled.get(match)!;
}

/** The items a rule takes when no earlier chest has them. */
export function ruleItems(rule: Rule, items: StoredItem[]) {
  const re = compileRule(rule.match);
  return re ? items.filter(i => i.source === rule.source && re.test(i.entry.code ?? "")) : [];
}

/** Tier from a debug name (`Weapon_T5_…`, `Ammo_T2-TX_…`); items without one go last. */
const tier = (e: Entry) => Number(/_T(\d)/.exec(e.code ?? "")?.[1] ?? 9);
const byTier = (a: StoredItem, b: StoredItem) =>
  tier(a.entry) - tier(b.entry) || a.entry.name.localeCompare(b.entry.name);

/**
 * Puts the categories' items into the plan's chests. An item goes into the first chest that names it; items no chest
 * names go into the first chest with a rule that takes them, and anything left into the first catch-all chest. Named
 * items come first, in the order the plan names them; rule items follow by tier.
 */
export function fillPlan(plan: StoragePlan, categories: Category[]): FilledPlan {
  const all = storableItems(categories);
  const placed = new Set<StoredItem>();
  const take = (items: StoredItem[]) => {
    const fresh = items.filter(i => !placed.has(i));
    fresh.forEach(i => placed.add(i));
    return fresh;
  };

  // Every named item first, so a name wins over any rule; then the rules, chest by chest. A name some items share,
  // such as the Indigo Plant material and the potted one, names only the first; the rest go by the rules.
  const sections = plan.groups.flatMap(g => g.chests.flatMap(c => c.sections));
  const first = new Map<string, StoredItem>();
  for (const i of all) if (!first.has(i.entry.name)) first.set(i.entry.name, i);
  const named = sections.map(s => take((s.items ?? []).flatMap(n => first.get(n) ?? [])));
  const ruled = sections.map(s => take((s.rules ?? []).flatMap(r => ruleItems(r, all))).sort(byTier));

  let number = 0;
  let index = 0;
  let catchAll: FilledChest | undefined;
  const groups: FilledGroup[] = plan.groups.map(g => ({
    ...g,
    chests: g.chests.map(c => {
      const chest = {
        number: ++number,
        name: c.name,
        note: c.note,
        sections: c.sections
          .map(s => ({ title: s.title, items: [...named[index], ...ruled[index++]] }))
          .filter(s => s.items.length > 0),
      };
      if (c.catchAll && !catchAll) catchAll = chest;
      return chest;
    }),
  }));
  const rest = take(all).sort(byTier);
  if (catchAll && rest.length > 0) catchAll.sections.push({ title: "Not sorted yet", items: rest });
  return { groups, unsorted: catchAll ? [] : rest, leftover: rest };
}

/** Where a section is in a plan: its row, chest and place in the chest. */
export type SectionAt = { gi: number; ci: number; si: number };

/** Names `name` in one section only: taken out of every other section that names it, then added at `at`. */
export function placeItem(plan: StoragePlan, name: string, at: SectionAt) {
  for (const g of plan.groups)
    for (const c of g.chests)
      for (const s of c.sections) {
        if (!s.items?.includes(name)) continue;
        s.items = s.items.filter(n => n !== name);
        if (s.items.length === 0) delete s.items;
      }
  const section = plan.groups[at.gi].chests[at.ci].sections[at.si];
  (section.items ??= []).push(name);
}

const PLAN_KEY = "embertracker.storagePlan";

const str = (v: unknown) => (typeof v === "string" ? v : "");
const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []);
const objects = (v: unknown) =>
  list(v).filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x));
const isColor = (v: unknown): v is GroupColor => GROUP_COLORS.some(c => c.id === v);
/** Plans saved before the switch to American spelling have `colour`, and `grey` for gray. */
const color = (r: Record<string, unknown>): GroupColor => {
  const v = r.color ?? r.colour;
  const id = v === "grey" ? "gray" : v;
  return isColor(id) ? id : "gold";
};

/** A plan from parsed JSON, keeping what's valid: unknown icons and colors fall back, unknown sources are dropped. */
export function parseStoragePlan(raw: unknown): StoragePlan {
  const groups = objects((raw as { groups?: unknown })?.groups).map((r): ChestGroup => ({
    title: str(r.title),
    icon: typeof r.icon === "string" && r.icon in GROUP_ICONS ? r.icon : "package",
    color: color(r),
    chests: objects(r.chests).map((r): Chest => {
      const chest: Chest = {
        name: str(r.name),
        note: str(r.note),
        sections: objects(r.sections).map((r): Section => {
          const section: Section = {};
          if (typeof r.title === "string" && r.title) section.title = r.title;
          const items = list(r.items).filter((i): i is string => typeof i === "string" && i !== "");
          if (items.length > 0) section.items = items;
          const rules = objects(r.rules)
            .filter(x => STORED_SOURCES.includes(str(x.source)) && typeof x.match === "string")
            .map(x => ({ source: str(x.source), match: str(x.match) }));
          if (rules.length > 0) section.rules = rules;
          return section;
        }),
      };
      if (r.catchAll === true) chest.catchAll = true;
      return chest;
    }),
  }));
  return { groups };
}

/** The plan kept on this PC, or null when none has been set up yet. */
export function loadStoragePlan(): StoragePlan | null {
  try {
    const stored = localStorage.getItem(PLAN_KEY);
    return stored === null ? null : parseStoragePlan(JSON.parse(stored));
  } catch {
    return null;
  }
}

export const saveStoragePlan = (plan: StoragePlan) => localStorage.setItem(PLAN_KEY, JSON.stringify(plan));

const EXPORT_KIND = "embertracker.storagePlan";
export const EXPORT_FILE_NAME = "embertracker-storage-plan.json";

/** A plan as a file to share or copy to another PC. */
export const exportStoragePlan = (plan: StoragePlan) =>
  JSON.stringify({ kind: EXPORT_KIND, version: 1, plan }, null, 2);

/** A plan from an exported file; throws with a message to show when it isn't one. */
export function importStoragePlan(text: string): StoragePlan {
  let raw: { kind?: unknown; plan?: unknown };
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("This file isn't an exported storage plan.");
  }
  if (raw?.kind !== EXPORT_KIND || !raw.plan) throw new Error("This file isn't an exported storage plan.");
  return parseStoragePlan(raw.plan);
}

export const countChests = (plan: StoragePlan) => plan.groups.reduce((n, g) => n + g.chests.length, 0);
