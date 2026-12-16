import type { Section, StoragePlan } from "./storagePlan";

const ARCHAIC_ESSENCES = ["I", "II", "III", "IV", "V", "VI", "VII"].map(n => `Archaic Essence ${n}`);

// Sections both ready-made plans share, so they sort the same items the same way.

const WOOD: Section = {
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
};
const TREE_PRODUCTS: Section = { title: "Tree products", items: ["Resin", "Wax", "Wood Acid", "Palm Leaves"] };
const PLANT_MATERIALS: Section = {
  title: "Plant materials",
  items: ["Plant Fiber", "Paper Reed"],
};
const OTHER_PLANT: Section = { title: "Other plant-derived", items: ["Shroud Wood"] };

const BASIC_STONE: Section = {
  title: "Basic stone",
  items: ["Stone", "Flintstone", "Granite", "Basalt", "Limestone", "Sandstone", "Shell Limestone", "Obsidian"],
};
const TERRAIN: Section = {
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
    "Moss",
    "Luminous Growth",
    "Underwater Luminous Growth",
  ],
};
const MINERALS: Section = {
  title: "Minerals and crystals",
  items: ["Amber", "Amethyst", "Aquamarine", "Lapislazuli", "Diamond", "Moonstone", "Pearl", "Mother-Of-Pearl"],
};
const OTHER_MINERALS: Section = {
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
};

const ORES = ["Copper Ore", "Tin Ore", "Iron Ore", "Silver Ore", "Gold Ore", "Celestium Ore", "Metal Scraps"];
const BARS = [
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
];

const SHROUD = [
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
];
const ALCHEMICAL: Section = {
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
};
const MAGICAL: Section = {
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
};
const DUSTS = [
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
];
const OTHER_REAGENTS: Section = {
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
};

const ANIMAL_PARTS = [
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
];
const CLOTH = [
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
];

const SEEDLINGS: Section = { title: "Seeds and seedlings", rules: [{ source: "building", match: "Seedling" }] };
const CROPS: Section = {
  title: "Crops and plants",
  items: [
    "Flax",
    "Indigo Plant",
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
    "Mint Mushroom Meat",
    "Pink Mushroom Meat",
    "Azure Russula",
    "Coffee Beans",
    "Raw Rice",
    "Wheat Grains",
  ],
};
const SOIL: Section = {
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
};
const FEED: Section = { title: "Animal feed and bait", rules: [{ source: "animal-food", match: "." }] };

const RAW_INGREDIENTS: Section = {
  title: "Raw ingredients",
  rules: [{ source: "consumables", match: "^_*Food_(.*_)?raw_" }],
};
const STAPLES: Section = {
  title: "Flour, sugar, dairy and coffee",
  items: ["Spice", "Flour", "Shortcrust Pastry Base", "Roasted Coffee Beans", "Ground Coffee Beans"],
  rules: [{ source: "consumables", match: "^_*Food_(?!.*grilled).*_pro?c+essed_(hydration|sweets|grain|bad)_" }],
};
const POTIONS: Section = {
  title: "Health and mana potions",
  rules: [{ source: "consumables", match: "Consumable_Potion_(Health|Mana)" }],
};
const FLASKS: Section = {
  title: "Flasks and antidotes",
  rules: [{ source: "consumables", match: "Consumable_Potion_" }],
};
const BANDAGES: Section = {
  title: "Bandages and ointments",
  items: ["Wound Ointment"],
  rules: [{ source: "consumables", match: "Consumable_Bandage_" }],
};
const SCROLLS: Section = { title: "Scrolls", rules: [{ source: "consumables", match: "Consumable_Scroll_" }] };
const OTHER_CONSUMABLES: Section = {
  title: "Kits and heaters",
  rules: [{ source: "consumables", match: "Consumable_" }],
};
const MEALS: Section = { title: "Meals and drinks", rules: [{ source: "consumables", match: "^_*Food_|Water_Pouch" }] };
const SKEWERS: Section = {
  title: "Raw skewers, ready for the fire",
  items: [
    "Raw Meat and Azure Russula Skewer",
    "Raw Meat and Corncob Skewer",
    "Raw Meat and Forest Beet Skewer",
    "Raw Meat and Hazelnut Skewer",
    "Raw Meat and Mushroom Skewer",
    "Raw Meat and Tomato Skewer",
  ],
};

const BLOCKS: Section = {
  title: "Blocks",
  items: ["Wood Planks", "Rough Wood Block"],
  rules: [{ source: "building", match: "^_*Block_" }],
};
const BRICKS: Section = {
  title: "Bricks, clay and glass",
  items: ["Fired Bricks", "Glass", "Glass Shards", "Lump of Clay", "Red Marble Fragment"],
};
const ROAD_BLOCKS: Section = {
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
};
const REGIONAL: Section = {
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
};
const PLANT_TERRAIN: Section = { title: "Plant terrain", items: ["Foliage", "Blackmire Bark", "Mushroom Flesh"] };
const CONSTRUCTION: Section = {
  title: "Construction and overgrowth",
  items: ["Vukah Nesting Material"],
  rules: [{ source: "building", match: "^_*(Base_|Material_)" }],
};

const CRAFTING_COMPONENTS = [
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
];

const ARROWS: Section = { title: "Arrows", rules: [{ source: "ammunition", match: "_Arrow_" }] };
const SPELLS: Section = { title: "Spell charges", rules: [{ source: "ammunition", match: "_Spell_" }] };
const THROWABLES: Section = {
  title: "Throwables and explosives",
  items: ["Explosive Barrel"],
  rules: [
    { source: "weapons", match: "Grenade|Bomb|Throwable" },
    { source: "building", match: "Consumable_Toy" },
  ],
};
const TRAPS: Section = { title: "Traps", items: ["Snap Trap"] };
const BAIT: Section = { title: "Fishing bait", rules: [{ source: "ammunition", match: "Fish(ing)?_?Bait" }] };

// Lore weapons put "Lore_" between the hands and the type: Weapon_T5_1H_Lore_Axe_….
const WEAPONS: Section[] = [
  { title: "Swords", rules: [{ source: "weapons", match: "_(1H_(Lore_)?Sword|2H_(Lore_)?GreatSword)" }] },
  { title: "Axes", rules: [{ source: "weapons", match: "_(1H_(Lore_)?Axe|2H_(Lore_)?GreatAxe)" }] },
  { title: "Maces", rules: [{ source: "weapons", match: "_[12]H_(Lore_)?(Mace|Hammer)" }] },
  { title: "Daggers", rules: [{ source: "weapons", match: "_2H_(Lore_)?Daggers" }] },
  { title: "Bows", rules: [{ source: "weapons", match: "_2H_(Lore_)?Bow" }] },
  { title: "Staves", rules: [{ source: "weapons", match: "_2H_(Lore_)?Staff" }] },
  { title: "Wands", rules: [{ source: "weapons", match: "_1H_(Lore_)?Wand" }] },
];
const ARMOR: Section[] = [
  { title: "Shields and wards", rules: [{ source: "equipment", match: "^_*(Craft_)?(Shield|Ward)_" }] },
  { title: "Helmets", rules: [{ source: "equipment", match: "^_*Armor_.*_Helmet" }] },
  { title: "Chest armor", rules: [{ source: "equipment", match: "^_*Armor_.*_Chest" }] },
  { title: "Gloves", rules: [{ source: "equipment", match: "^_*Armor_.*_Arms" }] },
  { title: "Trousers", rules: [{ source: "equipment", match: "^_*Armor_.*_Legs" }] },
  { title: "Boots", rules: [{ source: "equipment", match: "^_*Armor_.*_Boots" }] },
];
const ACCESSORIES: Section[] = [
  { title: "Rings", rules: [{ source: "equipment", match: "^_*Ring_" }] },
  { title: "Backpacks", rules: [{ source: "equipment", match: "^_*Backpack_" }] },
];
const TOOLS: Section = {
  title: "Tools",
  rules: ["tools", "fishing", "weapons", "building"].map(source => ({ source, match: "^_*Tool_" })),
};
const RUNES: Section = { title: "Runes", items: ["Runes", "Legendary Runes"] };
const WEAPON_GEMS: Section = { title: "Weapon gems", rules: [{ source: "gems", match: "." }] };

const INSTRUMENTS: Section = { title: "Instruments", rules: [{ source: "instruments", match: "." }] };
const DECOR: Section[] = [
  { title: "Furniture and lighting", rules: [{ source: "building", match: "Prop_Decoration_Comfort" }] },
  { title: "Trophies for display", rules: [{ source: "building", match: "Prop_Decoration_Boss" }] },
  { title: "Paintings", rules: [{ source: "building", match: "Collection_paintings" }] },
  { title: "Showcases and racks", rules: [{ source: "building", match: "Prop_Collection" }] },
  { title: "Plants and pots", rules: [{ source: "building", match: "Flower_Pot|Farmbed" }] },
  { title: "Storage", rules: [{ source: "building", match: "Prop_Storage" }] },
];
const STATIONS: Section = {
  title: "Stations and mechanisms",
  rules: [
    {
      source: "building",
      match:
        "Craftingstation|Prop_(Production|Component|Logic|Water|NPC|Sign|GrappleHook|Building)|Animal_(Farm|Pet)_(Feeder|Housing)",
    },
  ],
};
const DECORATIONS: Section = { title: "Decorations", rules: [{ source: "building", match: "." }] };

const TROPHIES: Section = {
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
  rules: [{ source: "materials", match: "Trophy" }],
};
const RARE_DROPS: Section = {
  title: "Rare drops",
  items: ["Gold Coins", "Enshrouded Cyclops Eye", "Enshrouded Vulture Talon"],
};
const KEYS: Section = {
  title: "Keys",
  items: ["Bronze Key", "Silver Key", "Gold Key"],
  rules: [{ source: "tools", match: "^_*(Key_|Lockpick)" }],
};
const MAP_PIECES: Section = {
  title: "Map pieces",
  rules: [{ source: "collectibles", match: "mapPiece|TreasureMap|Collection_Worldmap" }],
};
const MUSIC_SHEETS: Section = {
  title: "Music sheets",
  rules: [{ source: "collectibles", match: "8kLoreText_scroll_bard_song" }],
};
const LORE: Section = { title: "Lore", rules: [{ source: "collectibles", match: "8kLoreText" }] };
const COLLECTION: Section = { title: "Collection pieces", rules: [{ source: "collectibles", match: "." }] };

/**
 * The plan for mixed chest sizes, from Wood & Plants to Overflow & Unsorted. A chest that could need more than the
 * 72 slots of an Enormous Magic Chest, one of each item it takes, is split; only Building Blocks and Ingredients are a
 * few over, and Cooked Meals and Spells hold far more kinds than anyone keeps at once. Gear and decor would fill dozens of
 * chests, so they go in the Gear & Overflow row.
 */
export const TEMPLATE_PLAN: StoragePlan = {
  groups: [
    {
      title: "Wood & Stone",
      icon: "mountain",
      color: "stone",
      chests: [
        {
          name: "Wood & Plants",
          note: "Logs, tree products and plant materials",
          sections: [WOOD, TREE_PRODUCTS, PLANT_MATERIALS, OTHER_PLANT],
        },
        {
          name: "Stone & Minerals",
          note: "Stone, terrain, gems and mineral resources",
          sections: [BASIC_STONE, TERRAIN, MINERALS, OTHER_MINERALS],
        },
        {
          name: "Ores & Metals",
          note: "Ores, smelted bars and metal fittings",
          sections: [
            { title: "Ores", items: ORES },
            { title: "Bars and metal parts", items: BARS },
          ],
        },
      ],
    },
    {
      title: "Shroud & Alchemy",
      icon: "flask",
      color: "violet",
      chests: [
        { name: "Shroud Materials", note: "Everything that comes out of the Shroud", sections: [{ items: SHROUD }] },
        {
          name: "Alchemy & Magic",
          note: "Reagents, ectoplasm and dusts",
          sections: [ALCHEMICAL, MAGICAL, { title: "Advanced materials", items: DUSTS }, OTHER_REAGENTS],
        },
        {
          name: "Potions & Scrolls",
          note: "Potions, flasks, bandages, scrolls and kits",
          sections: [POTIONS, FLASKS, BANDAGES, SCROLLS, OTHER_CONSUMABLES],
        },
      ],
    },
    {
      title: "Creatures & Cloth",
      icon: "paw",
      color: "blood",
      chests: [
        { name: "Animal Parts", note: "Fur, bones, scales and organs", sections: [{ items: ANIMAL_PARTS }] },
        { name: "Cloth & Leather", note: "Thread, fabric, leather and paper", sections: [{ items: CLOTH }] },
      ],
    },
    {
      title: "Farm & Kitchen",
      icon: "wheat",
      color: "green",
      chests: [
        { name: "Seedlings", note: "Every seedling, ready to plant", sections: [SEEDLINGS] },
        { name: "Crops, Soil & Feed", note: "Harvest, farm soils and animal feed", sections: [CROPS, SOIL, FEED] },
        {
          name: "Ingredients",
          note: "Everything you cook with: raw food, staples and raw skewers",
          sections: [RAW_INGREDIENTS, STAPLES, SKEWERS],
        },
        { name: "Cooked Meals", note: "More than fit; you only keep a few at a time", sections: [MEALS] },
      ],
    },
    {
      title: "Building & Crafting",
      icon: "hammer",
      color: "copper",
      chests: [
        { name: "Building Blocks", note: "Every kind of block", sections: [BLOCKS] },
        {
          name: "Bricks & Terrain",
          note: "Bricks, glass, road blocks and regional terrain",
          sections: [BRICKS, ROAD_BLOCKS, REGIONAL, PLANT_TERRAIN, CONSTRUCTION],
        },
        {
          name: "Crafting Components",
          note: "Fuel, intermediates and archaic materials",
          sections: [{ items: CRAFTING_COMPONENTS }],
        },
        {
          name: "Tools & Fishing",
          note: "Tools, fishing rods and bait",
          sections: [TOOLS, BAIT],
        },
      ],
    },
    {
      title: "Ammo & Runes",
      icon: "swords",
      color: "ember",
      chests: [
        { name: "Arrows & Throwables", note: "Arrows, bombs and traps", sections: [ARROWS, THROWABLES, TRAPS] },
        { name: "Spells", note: "More than fit; you only keep a few at a time", sections: [SPELLS] },
        { name: "Runes & Upgrades", note: "Runes and weapon gems", sections: [RUNES, WEAPON_GEMS] },
      ],
    },
    {
      title: "Loot & Lore",
      icon: "landmark",
      color: "gold",
      chests: [
        {
          name: "Rare Loot & Trophies",
          note: "Boss heads and valuables you don't want used up",
          sections: [TROPHIES, RARE_DROPS],
        },
        {
          name: "Music & Instruments",
          note: "Instruments and the songs to play on them",
          sections: [INSTRUMENTS, MUSIC_SHEETS],
        },
        {
          name: "Keys, Maps & Lore",
          note: "Keys, map pieces and lore",
          sections: [KEYS, MAP_PIECES, LORE],
        },
        { name: "Collection Pieces", note: "Everything else you collect", sections: [COLLECTION] },
      ],
    },
    {
      title: "Gear & Overflow",
      icon: "archive",
      color: "gray",
      chests: [
        { name: "Weapons", note: "Far more than fit; keep only what you use", sections: WEAPONS },
        { name: "Armor", note: "Far more than fit; keep only what you use", sections: ARMOR },
        { name: "Accessories", note: "Rings and backpacks", sections: ACCESSORIES },
        {
          name: "Furniture & Decor",
          note: "Far more than fit; keep only what you build with",
          sections: [...DECOR, STATIONS, DECORATIONS],
        },
        {
          name: "Overflow & Unsorted",
          note: "Expedition loot, surplus and anything not sorted yet",
          sections: [],
          catchAll: true,
        },
      ],
    },
  ],
};

export type PlanTemplate = { id: string; name: string; summary: string; plan: StoragePlan };

/** The ready-made plans offered when setting up and in the editor. */
export const PLAN_TEMPLATES: PlanTemplate[] = [
  {
    id: "classic",
    name: "Mixed chest sizes",
    summary:
      "A small chest for each kind of material, and no chest needing more than an Enormous Magic Chest's 72 slots. Gear and decor go in a Gear & Overflow row.",
    plan: TEMPLATE_PLAN,
  },
];
