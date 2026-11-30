import {
  FlaskConical,
  Hammer,
  Inbox,
  Landmark,
  Mountain,
  PawPrint,
  Swords,
  Wheat,
  type LucideIcon,
} from "lucide-react";
import type { Category, Entry } from "../types/report";

/** Items of report category `source` whose debug name matches. */
export type Rule = { source: string; match: RegExp };

/** A part of a chest: items by the name the game shows (in every stored category), then items taken by rules. */
export type Section = { title?: string; items?: string[]; rules?: Rule[] };

export type Chest = { name: string; note: string; sections: Section[] };

/** A row of chests on the page; `id` also names its CSS modifier, which sets the accent colour. */
export type ChestGroup = { id: string; title: string; icon: LucideIcon; chests: Chest[] };

/** The report categories whose items the plan stores. */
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

const ARCHAIC_ESSENCES = ["I", "II", "III", "IV", "V", "VI", "VII"].map(n => `Archaic Essence ${n}`);

/**
 * Twenty numbered chests. An item goes into the first chest that names it; items no chest names go into the first
 * chest with a rule that takes them, and anything left into the last chest, so items added by a game update still
 * show up.
 */
export const STORAGE_PLAN: ChestGroup[] = [
  {
    id: "raw",
    title: "Raw resources",
    icon: Mountain,
    chests: [
      {
        name: "Wood & Plants",
        note: "Logs, tree products and plant materials",
        sections: [
          {
            title: "Wood",
            items: [
              "Wood Logs",
              "Twigs",
              "Hardwood",
              "Conifer Logs",
              "Tropical Wood",
              "Bamboo Logs",
              "Palm Wood Logs",
              "Blackmire Heartwood",
            ],
          },
          { title: "Tree products", items: ["Resin", "Wax", "Wood Acid", "Palm Leaves"] },
          {
            title: "Plant materials",
            items: [
              "Plant Fiber",
              "Foliage",
              "Moss",
              "Paper Reed",
              "Indigo Plant",
              "Luminous Growth",
              "Underwater Luminous Growth",
            ],
          },
          { title: "Other plant-derived", items: ["Shroud Wood", "Blackmire Bark"] },
        ],
      },
      {
        name: "Stone & Minerals",
        note: "Stone, terrain, gems and mineral resources",
        sections: [
          {
            title: "Basic stone",
            items: [
              "Stone",
              "Flintstone",
              "Granite",
              "Basalt",
              "Limestone",
              "Sandstone",
              "Shell Limestone",
              "Obsidian",
            ],
          },
          {
            title: "Earth and terrain",
            items: [
              "Sand",
              "Shroud Sand",
              "Snow",
              "Ice",
              "Underwater Mud",
              "Cinder Rock",
              "Rubble",
              "Field Stones",
              "Fine Sand",
            ],
          },
          {
            title: "Minerals and crystals",
            items: [
              "Amber",
              "Amethyst",
              "Aquamarine",
              "Lapislazuli",
              "Diamond",
              "Moonstone",
              "Pearl",
              "Mother-Of-Pearl",
            ],
          },
          {
            title: "Other mineral resources",
            items: [
              "Sulfur",
              "Salt",
              "Nitrate",
              "Fossilized Bone",
              "Fossilized Bone Dust",
              "Giant Bones",
              "Icy Giant Bones",
              "Monstrous Ribs",
            ],
          },
        ],
      },
      {
        name: "Ores & Metals",
        note: "Unprocessed metal-bearing resources",
        sections: [
          { items: ["Copper Ore", "Tin Ore", "Iron Ore", "Silver Ore", "Gold Ore", "Celestium Ore", "Metal Scraps"] },
        ],
      },
      {
        name: "Bars & Metal Parts",
        note: "Smelted bars and metal fittings",
        sections: [
          {
            items: [
              "Copper Bars",
              "Tin Bars",
              "Bronze Bars",
              "Iron Bars",
              "Silver Bars",
              "Gold Bars",
              "Steel Bars",
              "Celestium Bars",
              "Metal Sheets",
              "Nails",
              "Circular Sawblades",
            ],
          },
        ],
      },
    ],
  },
  {
    id: "arcane",
    title: "Shroud & alchemy",
    icon: FlaskConical,
    chests: [
      {
        name: "Shroud Materials",
        note: "Everything that comes out of the Shroud",
        sections: [
          {
            items: [
              "Shroud Spores",
              "Fresh Shroud Spore",
              "Shroud Liquid",
              "Shroud Core",
              "Shroud Sack",
              "Shroud Mushroom",
              "Shroud Particles",
              "Shroud Adhesive",
              "Shroud Gelatin",
              "Shroud Nexus",
              "Shroud Radiance",
              "Shroud Relic",
              "Shroud Slime",
              "Shroud Sludge",
              "Shroud Vapor",
              "Shroud Infused Farm Soil",
              "Brittle Shroud Flakes",
              "Brittle Shroud Petals",
              "Cursed Shroud Sack",
              "Petrified Shroud Stalker Shell",
              "Mist of a Fell Sicklescythe",
              "Active Mycelium",
              "Acidic Mycelium",
              "Mycelium",
              "Fell Heart",
              "Bursting Fell Heart",
            ],
          },
        ],
      },
      {
        name: "Alchemy & Magic",
        note: "Reagents, ectoplasm and dusts",
        sections: [
          {
            title: "Alchemical ingredients",
            items: [
              "Alchemical Base",
              "Ammonia Gland",
              "Critter Glands",
              "Spider Gland",
              "Poison Sack",
              "Toxic Sack",
              "Toxic Slime",
              "Goo",
              "Flammable Goo",
            ],
          },
          {
            title: "Magical materials",
            items: [
              "Ectoplasm Gem",
              "Ectoplasm Fragment",
              "Ectoplasm",
              "Ectoplasm Shard",
              "Greater Ectoplasm",
              "Ectoplasm Crystal",
              "Excellent Ectoplasm",
              "Ectoplasm Cluster",
              "Exceptional Ectoplasm",
              "Ectoplasm Aggregate",
              "Extraordinary Ectoplasm",
              "Purified Slime",
              "Spark",
              "Glow Dust",
              "Bug Dust",
              "Chitin Powder",
            ],
          },
          {
            title: "Advanced materials",
            items: [
              "Green Vitriol Dust",
              "Gleam Root Dust",
              "Basalt Dust",
              "Obsidian Dust",
              "Iron Dust",
              "Silver Dust",
              "Gold Dust",
              "Diamond Dust",
              "Aquamarine Dust",
              "Moonstone Dust",
              "Piscine Ivory Dust",
              "Sparkling Dust",
            ],
          },
          {
            title: "Other reagents",
            items: [
              "Corrosive Blood",
              "Magma Gel",
              "Aerated Banshee Gel",
              "Antiseptic",
              "Enshrouded Oil",
              "Enshrouded Ice",
              "White Glowing Substance",
            ],
          },
        ],
      },
    ],
  },
  {
    id: "creatures",
    title: "Creatures & cloth",
    icon: PawPrint,
    chests: [
      {
        name: "Animal Parts",
        note: "Fur, bones, scales and organs",
        sections: [
          {
            items: [
              "Animal Fur",
              "Fur Patch",
              "Dried Fur",
              "Bones",
              "Feather",
              "Critter Parts",
              "Critter Carapace",
              "Capybara Bristles",
              "Giant Critter Scales",
              "Drak Claws",
              "Drak Teeth",
              "Drak Scales",
              "Drak Blood",
              "Corrupted Boar Tusk",
              "Reptile Hide",
              "Water Reptile Hide",
              "Scales",
              "Venom Stinger",
              "Fish Bones",
              "Fish Teeth",
              "Fish Scales",
              "Fish Poison Gland",
              "Electric Nerve",
              "Ember Carapace",
            ],
          },
        ],
      },
      {
        name: "Cloth & Leather",
        note: "Thread, fabric, leather and paper",
        sections: [
          {
            items: [
              "String",
              "Torn Cloth",
              "Linen",
              "Fabric",
              "Blue Fabric",
              "Green Fabric",
              "Red Fabric",
              "Yellow Fabric",
              "Orange Fabric",
              "Violet Fabric",
              "Mauveine",
              "Hardened Leather",
              "Leather",
              "Reptile Leather",
              "Water Reptile Leather",
              "Padding",
              "Warm Padding",
              "Wool",
              "Raw Wool",
              "Straw",
              "Paper",
              "Old Books",
            ],
          },
        ],
      },
    ],
  },
  {
    id: "kitchen",
    title: "Farm & kitchen",
    icon: Wheat,
    chests: [
      {
        name: "Seeds & Farming",
        note: "Seedlings, crops, soil and animal feed",
        sections: [
          { title: "Seeds and seedlings", rules: [{ source: "building", match: /Seedling/i }] },
          {
            title: "Crops and plants",
            items: [
              "Flax",
              "Aloe",
              "Chamomile",
              "Calla Luna",
              "Daylily",
              "Glimmer Gentian",
              "Passionflower",
              "Shadowbloom",
              "Stapelia Starflower",
              "Saffron",
              "Rooibos",
              "Wolfsbane",
              "Kindlewastes Flower",
              "Gleam Root",
              "Mushroom Flesh",
              "Mint Mushroom Meat",
              "Pink Mushroom Meat",
              "Azure Russula",
              "Coffee Beans",
              "Raw Rice",
              "Wheat Grains",
            ],
          },
          {
            title: "Soil",
            items: [
              "Fertilised Farm Soil",
              "Farm Soil",
              "Flower Soil",
              "Basalt Farm Soil",
              "Fertile Springlands Dirt",
              "Fertile Revelwood Dirt",
              "Fertile Blackmire Dirt",
              "Fertile Nomad Highlands Dirt",
              "Fertile Kindlewastes Sand",
              "Fertile Veilwater Basin Dirt",
              "Fertile Cinder's Cradle Dirt",
              "Fertile Altered Dirt",
            ],
          },
          { title: "Animal feed and bait", rules: [{ source: "animal-food", match: /./ }] },
        ],
      },
      {
        name: "Food & Ingredients",
        note: "Raw food and cooking ingredients",
        sections: [
          { title: "Raw ingredients", rules: [{ source: "consumables", match: /^_*Food_(.*_)?raw_/i }] },
          { title: "Cooking ingredients", items: ["Spice", "Flour", "Shortcrust Pastry Base"] },
          {
            title: "Prepared ingredients",
            items: ["Roasted Coffee Beans", "Ground Coffee Beans"],
            rules: [
              { source: "consumables", match: /^_*Food_(?!.*grilled).*_pro?c+essed_(hydration|sweets|grain|bad)_/i },
            ],
          },
        ],
      },
      {
        name: "Potions & Consumables",
        note: "Ready to use; ingredients stay in their own chests",
        sections: [
          { title: "Potions", rules: [{ source: "consumables", match: /Consumable_Potion_(Health|Mana)/i }] },
          {
            title: "Remedies and elixirs",
            items: ["Wound Ointment"],
            rules: [{ source: "consumables", match: /Consumable_/i }],
          },
          { title: "Meals and drinks", rules: [{ source: "consumables", match: /^_*Food_|Water_Pouch/i }] },
          {
            title: "Skewers",
            items: [
              "Raw Meat and Azure Russula Skewer",
              "Raw Meat and Corncob Skewer",
              "Raw Meat and Forest Beet Skewer",
              "Raw Meat and Hazelnut Skewer",
              "Raw Meat and Mushroom Skewer",
              "Raw Meat and Tomato Skewer",
            ],
          },
        ],
      },
    ],
  },
  {
    id: "building",
    title: "Building & crafting",
    icon: Hammer,
    chests: [
      {
        name: "Building Materials",
        note: "Blocks, bricks, glass and regional terrain",
        sections: [
          {
            title: "Blocks",
            items: ["Wood Planks", "Rough Wood Block"],
            rules: [{ source: "building", match: /^_*Block_/i }],
          },
          {
            title: "Bricks, clay and glass",
            items: ["Fired Bricks", "Glass", "Glass Shards", "Lump of Clay", "Red Marble Fragment"],
          },
          {
            title: "Road blocks",
            items: [
              "Ancient Road Block",
              "Dirt Road Block",
              "Rocky Stone Road Block",
              "Smooth Stone Road Block",
              "Granite Rubble Road Block",
              "Limestone Road Block",
              "Shell Limestone Road Block",
            ],
          },
          {
            title: "Regional dirt, rubble and stone",
            items: [
              "Springlands Dirt",
              "Springlands Rubble",
              "Revelwood Dirt",
              "Revelwood Rubble",
              "Revelwood Stone",
              "Blackmire Dirt",
              "Blackmire Rubble",
              "Blackmire Stone",
              "Nomad Highlands Dirt",
              "Nomad Highlands Rubble",
              "Kindlewastes Rubble",
              "Albaneve Summits Dirt",
              "Veilwater Basin Dirt",
              "Veilwater Basin Sand",
              "Veilwater Basin Rubble",
              "Cinder's Cradle Dirt",
              "Cinder's Cradle Sand",
              "Cinder's Cradle Rubble",
            ],
          },
          {
            title: "Construction and overgrowth",
            items: ["Vukah Nesting Material"],
            rules: [{ source: "building", match: /^_*(Base_|Material_)/i }],
          },
        ],
      },
      {
        name: "Crafting Components",
        note: "Fuel, intermediates and archaic materials",
        sections: [
          {
            items: [
              "Charcoal",
              "Coal",
              "Coal Powder",
              "Tar",
              "Bonemeal",
              "Black Powder",
              "Archaic Infusion",
              "Archaic Shards",
              "Archaic Core",
              ...ARCHAIC_ESSENCES,
              "Vorgoth's Bound Essence",
            ],
          },
        ],
      },
    ],
  },
  {
    id: "combat",
    title: "Combat",
    icon: Swords,
    chests: [
      {
        name: "Ammo & Explosives",
        note: "Arrows, spells, throwables and traps",
        sections: [
          { title: "Arrows", rules: [{ source: "ammunition", match: /_Arrow_/i }] },
          { title: "Spell charges", rules: [{ source: "ammunition", match: /_Spell_/i }] },
          {
            title: "Throwables and explosives",
            items: ["Explosive Barrel"],
            rules: [
              { source: "weapons", match: /Grenade|Bomb|Throwable/i },
              { source: "building", match: /Consumable_Toy/i },
            ],
          },
          { title: "Traps", items: ["Snap Trap"] },
          { title: "Fishing bait", rules: [{ source: "ammunition", match: /Fish(ing)?_?Bait/i }] },
        ],
      },
      {
        name: "Weapons & Armor",
        note: "Weapons, armour, rings and tools",
        sections: [
          // Lore weapons put "Lore_" between the hands and the type: Weapon_T5_1H_Lore_Axe_….
          { title: "Swords", rules: [{ source: "weapons", match: /_(1H_(Lore_)?Sword|2H_(Lore_)?GreatSword)/i }] },
          { title: "Axes", rules: [{ source: "weapons", match: /_(1H_(Lore_)?Axe|2H_(Lore_)?GreatAxe)/i }] },
          { title: "Maces", rules: [{ source: "weapons", match: /_[12]H_(Lore_)?(Mace|Hammer)/i }] },
          { title: "Daggers", rules: [{ source: "weapons", match: /_2H_(Lore_)?Daggers/i }] },
          { title: "Bows", rules: [{ source: "weapons", match: /_2H_(Lore_)?Bow/i }] },
          { title: "Staves", rules: [{ source: "weapons", match: /_2H_(Lore_)?Staff/i }] },
          { title: "Wands", rules: [{ source: "weapons", match: /_1H_(Lore_)?Wand/i }] },
          { title: "Shields and wards", rules: [{ source: "equipment", match: /^_*(Craft_)?(Shield|Ward)_/i }] },
          { title: "Helmets", rules: [{ source: "equipment", match: /^_*Armor_.*_Helmet/i }] },
          { title: "Chest armor", rules: [{ source: "equipment", match: /^_*Armor_.*_Chest/i }] },
          { title: "Gloves", rules: [{ source: "equipment", match: /^_*Armor_.*_Arms/i }] },
          { title: "Trousers", rules: [{ source: "equipment", match: /^_*Armor_.*_Legs/i }] },
          { title: "Boots", rules: [{ source: "equipment", match: /^_*Armor_.*_Boots/i }] },
          { title: "Rings and backpacks", rules: [{ source: "equipment", match: /^_*(Ring|Backpack)_/i }] },
          {
            title: "Tools",
            rules: ["tools", "fishing", "weapons", "building"].map(source => ({ source, match: /^_*Tool_/i })),
          },
        ],
      },
      {
        name: "Runes & Upgrades",
        note: "Runes and weapon gems",
        sections: [
          { title: "Runes", items: ["Runes", "Legendary Runes"] },
          { title: "Weapon gems", rules: [{ source: "gems", match: /./ }] },
        ],
      },
    ],
  },
  {
    id: "display",
    title: "Display & keepsakes",
    icon: Landmark,
    chests: [
      {
        name: "Furniture & Decor",
        note: "Furniture, lights, plants and showpieces",
        sections: [
          { title: "Furniture and lighting", rules: [{ source: "building", match: /Prop_Decoration_Comfort/i }] },
          { title: "Trophies for display", rules: [{ source: "building", match: /Prop_Decoration_Boss/i }] },
          { title: "Paintings", rules: [{ source: "building", match: /Collection_paintings/i }] },
          { title: "Showcases and racks", rules: [{ source: "building", match: /Prop_Collection/i }] },
          { title: "Plants and pots", rules: [{ source: "building", match: /Flower_Pot|Farmbed/i }] },
          { title: "Storage", rules: [{ source: "building", match: /Prop_Storage/i }] },
          { title: "Instruments", rules: [{ source: "instruments", match: /./ }] },
          {
            title: "Stations and mechanisms",
            rules: [
              {
                source: "building",
                match:
                  /Craftingstation|Prop_(Production|Component|Logic|Water|NPC|Sign|GrappleHook|Building)|Animal_(Farm|Pet)_(Feeder|Housing)/i,
              },
            ],
          },
          { title: "Decorations", rules: [{ source: "building", match: /./ }] },
        ],
      },
      {
        name: "Rare Loot & Trophies",
        note: "Boss heads and valuables you don't want used up",
        sections: [
          {
            title: "Boss heads and trophies",
            items: [
              "Ancient S.P.D.R. Construct Eye",
              "Cyclops Head",
              "Hollow Cyclops Head",
              "Hollow Titan Head",
              "Hollow Wispwyvern Head",
              "Hydrak'Dal Head",
              "Direwolf Head",
              "Vukah Brawler Head",
              "Vorgoth's Eye",
            ],
            rules: [{ source: "materials", match: /Trophy/i }],
          },
          { title: "Rare drops", items: ["Gold Coins", "Enshrouded Cyclops Eye", "Enshrouded Vulture Talon"] },
        ],
      },
      {
        name: "Quests & Collectibles",
        note: "Keys, collection pieces and things you can't replace",
        sections: [
          {
            title: "Keys",
            items: ["Bronze Key", "Silver Key", "Gold Key"],
            rules: [{ source: "tools", match: /^_*(Key_|Lockpick)/i }],
          },
          {
            title: "Map pieces",
            rules: [{ source: "collectibles", match: /mapPiece|TreasureMap|Collection_Worldmap/i }],
          },
          { title: "Music sheets and lore", rules: [{ source: "collectibles", match: /8kLoreText/i }] },
          { title: "Collection pieces", rules: [{ source: "collectibles", match: /./ }] },
        ],
      },
    ],
  },
  {
    id: "overflow",
    title: "Overflow",
    icon: Inbox,
    chests: [
      { name: "Overflow & Unsorted", note: "Expedition loot, surplus and anything not sorted yet", sections: [] },
    ],
  },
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

/** Tier from a debug name (`Weapon_T5_…`, `Ammo_T2-TX_…`); items without one go last. */
const tier = (e: Entry) => Number(/_T(\d)/.exec(e.code ?? "")?.[1] ?? 9);
const byTier = (a: StoredItem, b: StoredItem) =>
  tier(a.entry) - tier(b.entry) || a.entry.name.localeCompare(b.entry.name);

/**
 * Puts the categories' items into the plan's chests. Named items come first, in the order the plan names them; rule
 * items follow by tier. Event, DLC and Twitch-drop items only show up once found, as everywhere else.
 */
export function fillPlan(categories: Category[]): FilledGroup[] {
  const stored = (e: Entry) => !NOT_STORED.has(e.name) && !NOT_STORED_CODE.test(e.code ?? "") && (e.done || !e.limited);
  const all: StoredItem[] = STORED_SOURCES.flatMap(source =>
    (categories.find(c => c.id === source)?.entries ?? []).filter(stored).map(entry => ({ source, entry })),
  );
  const placed = new Set<StoredItem>();
  const take = (items: StoredItem[]) => {
    const fresh = items.filter(i => !placed.has(i));
    fresh.forEach(i => placed.add(i));
    return fresh;
  };

  // Every named item first, so a name wins over any rule; then the rules, chest by chest.
  const plan = STORAGE_PLAN.flatMap(g => g.chests.flatMap(c => c.sections));
  const named = plan.map(s => take((s.items ?? []).flatMap(n => all.filter(i => i.entry.name === n))));
  const ruled = plan.map(s =>
    take((s.rules ?? []).flatMap(r => all.filter(i => i.source === r.source && r.match.test(i.entry.code ?? "")))).sort(
      byTier,
    ),
  );

  let number = 0;
  let index = 0;
  const groups: FilledGroup[] = STORAGE_PLAN.map(g => ({
    ...g,
    chests: g.chests.map(c => ({
      number: ++number,
      name: c.name,
      note: c.note,
      sections: c.sections
        .map(s => ({ title: s.title, items: [...named[index], ...ruled[index++]] }))
        .filter(s => s.items.length > 0),
    })),
  }));
  const rest = take(all).sort(byTier);
  if (rest.length > 0) groups[groups.length - 1].chests[0].sections.push({ title: "Not sorted yet", items: rest });
  return groups;
}
