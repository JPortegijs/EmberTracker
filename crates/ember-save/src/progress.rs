//! Turns parsed save data into progress categories. Every category states how it was measured,
//! and anything the saves don't expose is reported as unknown rather than incomplete.

use std::collections::{BTreeMap, HashMap};

use serde::Serialize;

use crate::catalog::{catalog, KnowledgeKind, Marker, MarkerKind, Pos, RewardKind, Scope};
use crate::character::{ITEM_PICKED_UP, RECIPE_CRAFTED, RECIPE_SEEN};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Measure {
    Collected,
    Discovered,
    Completed,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Group {
    Collections,
    Progression,
    Exploration,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    /// Unique within its category: the flag id, or for entries merged by name the first one's.
    pub id: u32,
    pub name: String,
    /// Empty for things without a place in the world. An item's biome is where it's placed or
    /// the biome of its journal set, and a recipe's that of what it makes.
    pub biome: String,
    /// The collection set an entry belongs to; empty when it has none.
    pub group: String,
    pub done: bool,
    /// Icon file name (`<icons folder>/<icon>.png`, see `ember-gamedata`) for items, and the map
    /// marker icon for places.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub icon: Option<String>,
    /// An event, DLC or Twitch-drop item, or a leftover test item. It only counts toward its
    /// category's total once it's found.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub limited: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pos: Option<Pos>,
    /// An item's debug name (that of its first variant), which says what kind of item it is:
    /// `Armor_T5_Warrior_Tank_Helmet`, `Food_T2_raw_fruit_Strawberry`. Empty for everything else.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub code: String,
}

impl Entry {
    fn new(id: u32, name: &str, biome: &str, group: &str, done: bool, icon: &str) -> Self {
        Entry {
            id,
            name: name.into(),
            biome: biome.into(),
            group: group.into(),
            done,
            icon: (!icon.is_empty()).then(|| icon.into()),
            limited: false,
            pos: None,
            code: String::new(),
        }
    }
}

/// Whether an item's debug name marks it as an event, DLC or Twitch-drop reward, or a test item.
fn is_limited(debug_name: &str) -> bool {
    let d = debug_name.to_lowercase();
    ["twitchdrop", "dlc", "halloween", "christmas", "_debug_", "unused"].iter().any(|p| d.contains(p))
        || d.starts_with("test_")
        || d.ends_with("_test")
}

/// Counts entries into a category; limited entries count only when found.
fn counted_entries(id: &'static str, group: Group, title: &'static str, measure: Measure, entries: Vec<Entry>) -> Category {
    let found = entries.iter().filter(|e| e.done).count() as u32;
    let total = entries.iter().filter(|e| e.done || !e.limited).count() as u32;
    let mut c = Category::counted(id, group, title, measure, found, total);
    c.entries = entries;
    c
}

/// A sentence for a category's note about the limited entries left out of its total.
fn limited_note(entries: &[Entry]) -> String {
    match entries.iter().filter(|e| e.limited && !e.done).count() {
        0 => String::new(),
        1 => " 1 event, DLC or Twitch-drop item isn't counted because this character doesn't have it.".into(),
        n => format!(" {n} event, DLC and Twitch-drop items aren't counted because this character doesn't have them."),
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: &'static str,
    pub group: Group,
    pub title: &'static str,
    pub measure: Measure,
    pub found: Option<u32>,
    pub total: Option<u32>,
    pub percent: Option<f64>,
    /// False when the total comes from a catalogue that may include unobtainable entries.
    pub exact_total: bool,
    pub counts_toward_overall: bool,
    pub note: String,
    pub entries: Vec<Entry>,
}

impl Category {
    fn unknown(id: &'static str, group: Group, title: &'static str, note: &str) -> Self {
        Category {
            id,
            group,
            title,
            measure: Measure::Unknown,
            found: None,
            total: None,
            percent: None,
            exact_total: false,
            counts_toward_overall: false,
            note: note.into(),
            entries: Vec::new(),
        }
    }

    fn counted(id: &'static str, group: Group, title: &'static str, measure: Measure, found: u32, total: u32) -> Self {
        Category {
            measure,
            found: Some(found),
            total: Some(total),
            percent: (total > 0).then(|| found as f64 * 100.0 / total as f64),
            ..Category::unknown(id, group, title, "")
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overall {
    pub percent: Option<f64>,
    pub included: Vec<&'static str>,
}

/// (category id, catalogue category, title)
pub(crate) const ITEM_CATEGORIES: [(&str, &str, &str); 13] = [
    ("collectibles", "Collectibles", "Collectibles"),
    ("weapons", "Weapons", "Weapons"),
    ("equipment", "Equipment", "Armour & equipment"),
    ("gems", "WeaponGem", "Weapon gems"),
    ("tools", "Tools", "Tools"),
    ("instruments", "Instrument", "Instruments"),
    ("fishing", "FishingRod", "Fishing rods"),
    ("ammunition", "Ammunition", "Ammunition"),
    ("consumables", "Consumables", "Consumables"),
    ("materials", "Materials", "Materials"),
    ("animal-food", "AnimalFood", "Animal food"),
    ("blueprints", "Blueprints", "Blueprints"),
    ("building", "BuildTools", "Building pieces"),
];

const ITEM_NOTE: &str = "Items this character has picked up at least once. The total comes from the game's item list, \
grouped by name, and may still include items that can't be obtained.";

/// `knowledge` is None when the character save's knowledge section couldn't be read, and
/// `world_knowledge` when no readable world save was given.
pub fn categories(knowledge: Option<&HashMap<u32, u32>>, world_knowledge: Option<&HashMap<u32, u32>>, fog: Option<f64>) -> Vec<Category> {
    let mut out = Vec::new();
    let Some(known) = knowledge else {
        let note = "The knowledge section of this character save couldn't be read.";
        for (id, _, title) in ITEM_CATEGORIES {
            out.push(Category::unknown(id, Group::Collections, title, note));
        }
        out.push(Category::unknown("wells", Group::Progression, "Elixir Wells", note));
        out.push(Category::unknown("roots", Group::Progression, "Shroud Roots", note));
        out.push(Category::unknown("recipes", Group::Progression, "Recipes", note));
        out.extend(marker_categories(None, world_knowledge));
        out.push(map_category(fog));
        return out;
    };
    let flags = |id: u32| known.get(&id).copied().unwrap_or(0);
    let cat = catalog();

    // Items and recipes are grouped by name: variants of one item share it. The first variant
    // gives the id, the first icon, biome and placement win, and a name is limited when all its
    // variants are.
    let by_name = |kind: KnowledgeKind, category: Option<&str>, done: &dyn Fn(u32) -> bool| {
        let mut named: BTreeMap<&str, Entry> = BTreeMap::new();
        for k in cat.knowledge.iter().filter(|k| k.kind == kind && category.is_none_or(|c| k.category == c)) {
            let e = named.entry(k.name.as_str()).or_insert_with(|| Entry {
                limited: true,
                code: if kind == KnowledgeKind::Item { k.debug_name.clone() } else { String::new() },
                ..Entry::new(k.id, &k.name, "", "", false, "")
            });
            e.done |= done(flags(k.id));
            e.limited &= is_limited(&k.debug_name);
            if e.icon.is_none() && !k.icon.is_empty() {
                e.icon = Some(k.icon.clone());
            }
            if let Some(item) = cat.item(k.item_id) {
                if e.biome.is_empty() {
                    e.biome = item.biome.clone();
                }
                if e.pos.is_none() && kind == KnowledgeKind::Item {
                    e.pos = item.places.first().copied();
                }
            }
        }
        named.into_values().collect::<Vec<_>>()
    };

    for (id, category, title) in ITEM_CATEGORIES {
        let entries = by_name(KnowledgeKind::Item, Some(category), &|v| v & ITEM_PICKED_UP != 0);
        let note = format!("{ITEM_NOTE}{}", limited_note(&entries));
        let mut c = counted_entries(id, Group::Collections, title, Measure::Collected, entries);
        c.note = note;
        out.push(c);
    }

    for (kind, id, title, note) in [
        (RewardKind::Well, "wells", "Elixir Wells", "Elixir Wells cleansed by this character (3 skill points each)."),
        (RewardKind::Root, "roots", "Shroud Roots", "Shroud Roots destroyed by this character (1 skill point each)."),
    ] {
        let entries: Vec<Entry> = cat
            .rewards
            .iter()
            .filter(|r| r.kind == kind)
            .map(|r| Entry { pos: r.pos, ..Entry::new(r.id, &r.name, &r.biome, "", flags(r.id) != 0, "") })
            .collect();
        let found = entries.iter().filter(|e| e.done).count() as u32;
        let mut c = Category::counted(id, Group::Progression, title, Measure::Completed, found, entries.len() as u32);
        c.exact_total = true;
        c.counts_toward_overall = true;
        c.note = note.into();
        c.entries = entries;
        out.push(c);
    }

    let recipes = by_name(KnowledgeKind::Recipe, None, &|v| v & (RECIPE_SEEN | RECIPE_CRAFTED) != 0);
    let crafted = by_name(KnowledgeKind::Recipe, None, &|v| v & RECIPE_CRAFTED != 0).iter().filter(|e| e.done).count();
    let note = format!(
        "Recipes this character has seen or crafted ({crafted} crafted). The game derives recipe unlocks from discoveries \
         and rescued survivors, so recipes you have unlocked but never opened may not be counted.{}",
        limited_note(&recipes)
    );
    let mut c = counted_entries("recipes", Group::Progression, "Recipes", Measure::Discovered, recipes);
    c.note = note;
    out.push(c);

    out.extend(marker_categories(Some(known), world_knowledge));
    out.push(map_category(fog));
    out
}

/// Whether a marker's flag is set, or None when the save that holds it wasn't readable.
pub(crate) fn marker_done(m: &Marker, knowledge: Option<&HashMap<u32, u32>>, world: Option<&HashMap<u32, u32>>) -> Option<bool> {
    let set = |flags: Option<&HashMap<u32, u32>>| flags.map(|f| f.get(&m.id).is_some_and(|&v| m.is_set(v)));
    let done = match m.scope {
        Scope::Character => set(knowledge),
        Scope::World => set(world),
        Scope::Either => match (set(knowledge), set(world)) {
            (None, None) => None,
            (a, b) => Some(a.unwrap_or(false) || b.unwrap_or(false)),
        },
    };
    done.map(|d| d || objective_reached(m, knowledge, world))
}

/// Whether every flag of the marker's objective is set in either save; false without an objective.
fn objective_reached(m: &Marker, knowledge: Option<&HashMap<u32, u32>>, world: Option<&HashMap<u32, u32>>) -> bool {
    let value = |flags: Option<&HashMap<u32, u32>>, id| flags.and_then(|f| f.get(&id)).copied().unwrap_or(0);
    !m.objective.is_empty() && m.objective.iter().all(|&[id, bits]| (value(knowledge, id) | value(world, id)) & bits == bits)
}

struct MarkerCategory {
    kind: MarkerKind,
    id: &'static str,
    group: Group,
    title: &'static str,
    /// The label on a biome card.
    short: &'static str,
    measure: Measure,
    overall: bool,
    about: &'static str,
}

const MARKER_CATEGORIES: [MarkerCategory; 9] = [
    MarkerCategory {
        kind: MarkerKind::Survivor,
        id: "survivors",
        group: Group::Progression,
        title: "Rescued survivors",
        short: "Survivors",
        measure: Measure::Completed,
        overall: false,
        about: "Survivors rescued in this world.",
    },
    MarkerCategory {
        kind: MarkerKind::Shrine,
        id: "shrines",
        group: Group::Exploration,
        title: "Flame Shrines",
        short: "Flame Shrines",
        measure: Measure::Discovered,
        overall: true,
        about: "Flame Shrines this character has visited.",
    },
    MarkerCategory {
        kind: MarkerKind::Sanctum,
        id: "sanctums",
        group: Group::Exploration,
        title: "Flame Sanctums",
        short: "Flame Sanctums",
        measure: Measure::Discovered,
        overall: true,
        about: "Flame Sanctums this character has visited.",
    },
    MarkerCategory {
        kind: MarkerKind::Spire,
        id: "spires",
        group: Group::Exploration,
        title: "Ancient Spires climbed",
        short: "Ancient Spires",
        measure: Measure::Completed,
        overall: true,
        about: "Ancient Spires this character has climbed to the top.",
    },
    MarkerCategory {
        kind: MarkerKind::Obelisk,
        id: "obelisks",
        group: Group::Exploration,
        title: "Ancient Obelisks",
        short: "Ancient Obelisks",
        measure: Measure::Discovered,
        overall: true,
        about: "Ancient Obelisks this character has read.",
    },
    MarkerCategory {
        kind: MarkerKind::Location,
        id: "locations",
        group: Group::Exploration,
        title: "Locations",
        short: "Locations",
        measure: Measure::Discovered,
        overall: false,
        about: "Named places on the map this character has come close to, such as camps, caves, dungeons and towns.",
    },
    MarkerCategory {
        kind: MarkerKind::Lore,
        id: "lore",
        group: Group::Exploration,
        title: "Lore & notes",
        short: "Lore & notes",
        measure: Measure::Discovered,
        overall: false,
        about: "Journal lore entries this character has found. Some are handed out by quests rather than found in the world.",
    },
    MarkerCategory {
        kind: MarkerKind::Collectible,
        id: "journal",
        group: Group::Collections,
        title: "Journal collections",
        short: "Journal collections",
        measure: Measure::Collected,
        overall: false,
        about: "Items in the journal's collection sets that this character has picked up. Some sets hold event or \
                store items that may no longer be obtainable.",
    },
    MarkerCategory {
        kind: MarkerKind::Quest,
        id: "quests",
        group: Group::Progression,
        title: "Quests",
        short: "Quests",
        measure: Measure::Completed,
        overall: false,
        about: "Journal quests this character has completed. Quests that share a name, such as a request and its \
                short follow-up, count once.",
    },
];

fn marker_categories(knowledge: Option<&HashMap<u32, u32>>, world: Option<&HashMap<u32, u32>>) -> Vec<Category> {
    let cat = catalog();
    let mut out = Vec::new();
    for &MarkerCategory { kind, id, group, title, measure, overall, about, .. } in &MARKER_CATEGORIES {
        let markers: Vec<&Marker> = cat.markers.iter().filter(|m| m.kind == kind).collect();
        let readable: Vec<Option<bool>> = markers.iter().map(|m| marker_done(m, knowledge, world)).collect();
        let unreadable = readable.iter().filter(|d| d.is_none()).count();
        if unreadable == markers.len() {
            let note = if kind == MarkerKind::Survivor {
                "Survivors are rescued per world. Select a readable world save to see them."
            } else {
                "The knowledge section of this character save couldn't be read."
            };
            out.push(Category::unknown(id, group, title, note));
            continue;
        }
        let mut entries: Vec<Entry> = markers
            .iter()
            .zip(&readable)
            .map(|(m, done)| Entry { pos: m.pos, ..Entry::new(m.id, &m.name, &m.biome, &m.group, done.unwrap_or(false), &m.icon) })
            .collect();
        if kind == MarkerKind::Quest {
            entries = merged_by_name(entries);
        }
        let found = entries.iter().filter(|e| e.done).count() as u32;
        let mut c = Category::counted(id, group, title, measure, found, entries.len() as u32);
        c.exact_total = true;
        c.counts_toward_overall = overall;
        c.note = if unreadable > 0 {
            format!("{about} {unreadable} of them are kept in the world save; select one to count them.")
        } else {
            about.into()
        };
        c.entries = entries;
        out.push(c);
    }
    out
}

/// One entry per name, in first-seen order; done when any of them is.
fn merged_by_name(entries: Vec<Entry>) -> Vec<Entry> {
    let mut out: Vec<Entry> = Vec::new();
    let mut index: HashMap<String, usize> = HashMap::new();
    for e in entries {
        match index.get(&e.name) {
            Some(&i) => {
                out[i].done |= e.done;
                out[i].pos = out[i].pos.or(e.pos);
            }
            None => {
                index.insert(e.name.clone(), out.len());
                out.push(e);
            }
        }
    }
    out
}

/// In-game biomes, in the order they're usually explored.
pub const BIOMES: [&str; 8] =
    ["Springlands", "Revelwood", "Blackmire", "Nomad Highlands", "Kindlewastes", "Albaneve Summits", "Veilwater Basin", "Cinder's Cradle"];

/// One kind of content within a biome. Its entries are the category's entries in this biome.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BiomePart {
    /// The id of the matching category.
    pub id: &'static str,
    pub title: &'static str,
    /// None when no save holding these flags was readable (survivors without a world save).
    /// Entries kept in an unreadable save count as not found.
    pub found: Option<u32>,
    pub total: u32,
}

impl BiomePart {
    fn new(id: &'static str, title: &'static str, done: Vec<Option<bool>>) -> Self {
        let any_readable = done.is_empty() || done.iter().any(Option::is_some);
        let found = any_readable.then(|| done.iter().filter(|d| **d == Some(true)).count() as u32);
        BiomePart { id, title, found, total: done.len() as u32 }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Biome {
    pub name: &'static str,
    pub parts: Vec<BiomePart>,
    /// The average of the parts' percentages, so large lists like lore don't outweigh the rest.
    /// Parts without a total here, or whose save wasn't readable, are left out.
    pub percent: Option<f64>,
    /// Percentage of the biome's land the character has uncovered; not part of `percent`.
    pub revealed: Option<f64>,
}

/// Per-biome progress. Empty when the character's knowledge couldn't be read. `fog` is the
/// fog-of-war grid (see [`crate::character::fog_cells`]).
pub fn biomes(knowledge: Option<&HashMap<u32, u32>>, world: Option<&HashMap<u32, u32>>, fog: Option<&[u8]>) -> Vec<Biome> {
    let Some(known) = knowledge else { return Vec::new() };
    let cat = catalog();
    let revealed = fog.and_then(crate::map::revealed_by_biome);
    BIOMES
        .iter()
        .enumerate()
        .map(|(index, &name)| {
            let rewards = |kind, id, title| {
                let done = cat
                    .rewards
                    .iter()
                    .filter(|r| r.kind == kind && r.biome == name)
                    .map(|r| Some(known.get(&r.id).is_some_and(|&v| v != 0)))
                    .collect();
                BiomePart::new(id, title, done)
            };
            let mut parts = vec![rewards(RewardKind::Well, "wells", "Elixir Wells"), rewards(RewardKind::Root, "roots", "Shroud Roots")];
            for c in &MARKER_CATEGORIES {
                let markers = cat.markers.iter().filter(|m| m.kind == c.kind && m.biome == name);
                let done = if c.kind == MarkerKind::Quest {
                    let mut named: BTreeMap<&str, Option<bool>> = BTreeMap::new();
                    for m in markers {
                        let d = marker_done(m, Some(known), world);
                        let e = named.entry(m.name.as_str()).or_insert(None);
                        *e = match (*e, d) {
                            (Some(a), Some(b)) => Some(a || b),
                            (a, b) => a.or(b),
                        };
                    }
                    named.into_values().collect()
                } else {
                    markers.map(|m| marker_done(m, Some(known), world)).collect()
                };
                parts.push(BiomePart::new(c.id, c.short, done));
            }
            let percents: Vec<f64> =
                parts.iter().filter_map(|p| p.found.filter(|_| p.total > 0).map(|f| f as f64 * 100.0 / p.total as f64)).collect();
            Biome {
                name,
                percent: (!percents.is_empty()).then(|| percents.iter().sum::<f64>() / percents.len() as f64),
                revealed: revealed.map(|r| r[index] * 100.0),
                parts,
            }
        })
        .collect()
}

fn map_category(fog: Option<f64>) -> Category {
    match fog {
        Some(f) => Category {
            measure: Measure::Discovered,
            percent: Some(f * 100.0),
            note: "Share of the map grid this character has uncovered. The grid includes areas outside the playable \
                   world, so this can't reach 100% and doesn't count toward overall progress. Each biome card shows \
                   how much of that biome is uncovered."
                .into(),
            ..Category::unknown("map", Group::Exploration, "Map revealed", "")
        },
        None => Category::unknown("map", Group::Exploration, "Map revealed", "This save has no fog-of-war map in a known format."),
    }
}

/// The average of categories with exact totals. Unknown categories are left out instead of
/// counting as zero.
pub fn overall(categories: &[Category]) -> Overall {
    let counted: Vec<&Category> = categories.iter().filter(|c| c.counts_toward_overall && c.percent.is_some()).collect();
    Overall {
        percent: (!counted.is_empty()).then(|| counted.iter().filter_map(|c| c.percent).sum::<f64>() / counted.len() as f64),
        included: counted.iter().map(|c| c.title).collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn find<'a>(cs: &'a [Category], id: &str) -> &'a Category {
        cs.iter().find(|c| c.id == id).unwrap()
    }

    #[test]
    fn counts_wells_roots_and_collectibles() {
        let cat = catalog();
        let well = cat.rewards.iter().find(|r| r.kind == RewardKind::Well).unwrap();
        let root = cat.rewards.iter().find(|r| r.kind == RewardKind::Root).unwrap();
        let collectible = cat.knowledge.iter().find(|k| k.category == "Collectibles").unwrap();
        let inspected_only = cat.knowledge.iter().find(|k| k.category == "Weapons").unwrap();
        let known = HashMap::from([(well.id, 1), (root.id, 1), (collectible.id, 7), (inspected_only.id, 4)]);

        let cs = categories(Some(&known), None, Some(0.5));
        let wells = find(&cs, "wells");
        assert_eq!(wells.found, Some(1));
        assert!(wells.exact_total && wells.counts_toward_overall);
        assert_eq!(find(&cs, "roots").found, Some(1));
        let col = find(&cs, "collectibles");
        assert_eq!(col.found, Some(1));
        assert!(col.entries.iter().any(|e| e.done && e.name == collectible.name));
        assert!(!col.counts_toward_overall);
        assert_eq!(find(&cs, "weapons").found, Some(0));
        assert_eq!(find(&cs, "quests").found, Some(0));
        assert_eq!(find(&cs, "map").percent, Some(50.0));

        let o = overall(&cs);
        assert_eq!(
            o.included,
            ["Elixir Wells", "Shroud Roots", "Flame Shrines", "Flame Sanctums", "Ancient Spires climbed", "Ancient Obelisks"]
        );
        let expected = (wells.percent.unwrap() + find(&cs, "roots").percent.unwrap()) / 6.0;
        assert!((o.percent.unwrap() - expected).abs() < 1e-9);
    }

    #[test]
    fn limited_items_count_only_once_found() {
        assert!(is_limited("Vanity_TwitchDrop_T2_faedeer_Boots") && is_limited("Armor_Tint_TEST"));
        assert!(!is_limited("Armor_T3_Ranger_FogProtection_Chest") && !is_limited("Craft_Weapon_T5_1H_Lore_Wand"));

        let cat = catalog();
        let limited: Vec<&str> = cat
            .knowledge
            .iter()
            .filter(|k| k.kind == KnowledgeKind::Item && k.category == "Equipment" && is_limited(&k.debug_name))
            .filter(|k| {
                cat.knowledge.iter().filter(|o| o.kind == KnowledgeKind::Item && o.name == k.name).all(|o| is_limited(&o.debug_name))
            })
            .map(|k| k.name.as_str())
            .collect();
        let found = cat.knowledge.iter().find(|k| k.name == limited[0]).unwrap();
        let without = find(&categories(Some(&HashMap::new()), None, None), "equipment").clone();
        let with = find(&categories(Some(&HashMap::from([(found.id, ITEM_PICKED_UP)])), None, None), "equipment").clone();

        let entries = without.entries.len() as u32;
        let names: std::collections::HashSet<&str> = limited.iter().copied().collect();
        assert_eq!(without.total, Some(entries - names.len() as u32));
        assert_eq!((with.found, with.total), (Some(1), Some(entries - names.len() as u32 + 1)));
        assert!(without.entries.iter().any(|e| e.limited && e.name == found.name));
        assert!(without.note.contains("Twitch-drop"));
    }

    #[test]
    fn unreadable_knowledge_is_unknown_not_zero() {
        let cs = categories(None, None, None);
        assert!(cs.iter().all(|c| c.measure == Measure::Unknown));
        assert_eq!(overall(&cs).percent, None);
    }

    #[test]
    fn markers_have_exact_totals_from_the_right_save() {
        let cat = catalog();
        let markers = |kind| cat.markers.iter().filter(move |m| m.kind == kind);
        let survivor = markers(MarkerKind::Survivor).next().unwrap();
        let shrine = markers(MarkerKind::Shrine).next().unwrap();
        let lore = markers(MarkerKind::Lore).find(|m| m.scope == Scope::Character).unwrap();
        let either = markers(MarkerKind::Spire).find(|m| m.scope == Scope::Either).unwrap();
        // A survivor flag in the character save doesn't count: survivors are rescued per world.
        let known = HashMap::from([(shrine.id, 1), (lore.id, 1), (survivor.id, 1)]);
        let world = HashMap::from([(survivor.id, 1), (either.id, 1)]);

        let cs = categories(Some(&known), Some(&world), None);
        let s = find(&cs, "survivors");
        assert_eq!((s.found, s.total), (Some(1), Some(markers(MarkerKind::Survivor).count() as u32)));
        assert!(s.exact_total && !s.counts_toward_overall);
        assert!(s.entries.iter().any(|e| e.done && e.name == survivor.name));
        let shrines = find(&cs, "shrines");
        assert_eq!((shrines.found, shrines.total), (Some(1), Some(markers(MarkerKind::Shrine).count() as u32)));
        assert!(shrines.counts_toward_overall);
        assert_eq!(find(&cs, "sanctums").found, Some(0));
        assert_eq!(find(&cs, "lore").found, Some(1));
        let spires = find(&cs, "spires");
        assert_eq!(spires.found, Some(1));
        assert!(spires.entries.iter().any(|e| e.done && e.name == either.name));

        let without_world = categories(Some(&HashMap::new()), None, None);
        assert_eq!(find(&without_world, "survivors").measure, Measure::Unknown);
        assert_eq!(find(&without_world, "shrines").found, Some(0));
    }

    #[test]
    fn a_quest_whose_goal_was_reached_before_it_was_given_counts_as_done() {
        let quest: Marker =
            serde_json::from_str(r#"{"id":1,"kind":"quest","biome":"","name":"Q","scope":"character","objective":[[10,1],[20,2]]}"#)
                .unwrap();
        let done = |known: &[(u32, u32)], world: &[(u32, u32)]| {
            marker_done(&quest, Some(&known.iter().copied().collect()), Some(&world.iter().copied().collect()))
        };
        assert_eq!(done(&[(1, 1)], &[]), Some(true));
        assert_eq!(done(&[(10, 1), (20, 7)], &[]), Some(true));
        assert_eq!(done(&[(10, 1)], &[(20, 2)]), Some(true));
        assert_eq!(done(&[(10, 1), (20, 1)], &[]), Some(false));
        assert_eq!(done(&[(10, 1)], &[]), Some(false));
        assert_eq!(marker_done(&quest, None, Some(&HashMap::from([(10, 1), (20, 2)]))), None);

        let without: Marker = serde_json::from_str(r#"{"id":1,"kind":"quest","biome":"","name":"Q","scope":"character"}"#).unwrap();
        assert_eq!(marker_done(&without, Some(&HashMap::new()), None), Some(false));
    }

    #[test]
    fn quests_sharing_a_name_count_once() {
        let cat = catalog();
        let quests: Vec<&Marker> = cat.markers.iter().filter(|m| m.kind == MarkerKind::Quest).collect();
        let shared = quests.iter().find(|m| quests.iter().filter(|o| o.name == m.name).count() > 1).unwrap();
        let known = HashMap::from([(shared.id, 1)]);

        let cs = categories(Some(&known), None, None);
        let q = find(&cs, "quests");
        let names: std::collections::HashSet<&str> = quests.iter().map(|m| m.name.as_str()).collect();
        assert_eq!((q.found, q.total), (Some(1), Some(names.len() as u32)));
        assert!(q.entries.iter().any(|e| e.done && e.name == shared.name));
        assert!(q.entries.iter().any(|e| e.biome.is_empty()));

        // Region quests count toward their biome, once per name; survivor and Flame quests don't.
        let quests_in = |b: &Biome| b.parts.iter().find(|p| p.id == "quests").unwrap().total;
        let in_biomes: u32 = biomes(Some(&known), None, None).iter().map(quests_in).sum();
        let with_biome = q.entries.iter().filter(|e| !e.biome.is_empty()).count() as u32;
        assert!(in_biomes > 0);
        assert_eq!(in_biomes, with_biome);
    }

    #[test]
    fn biomes_track_every_kind_per_biome() {
        let cat = catalog();
        let spring = |kind| cat.markers.iter().find(move |m| m.kind == kind && m.biome == "Springlands").unwrap();
        let root = cat.rewards.iter().find(|r| r.kind == RewardKind::Root && r.biome == "Springlands").unwrap();
        let (shrine, collectible) = (spring(MarkerKind::Shrine), spring(MarkerKind::Collectible));
        // Collectibles need their bit: 4 (inspected) isn't 1 (picked up).
        let known = HashMap::from([(root.id, 1), (shrine.id, 1), (collectible.id, collectible.bit.map_or(1, |_| 4))]);

        let bs = biomes(Some(&known), None, None);
        assert_eq!(bs.iter().map(|b| b.name).collect::<Vec<_>>(), BIOMES);
        let part = |b: &Biome, id: &str| b.parts.iter().find(|p| p.id == id).unwrap().clone();
        let springlands = &bs[0];
        assert_eq!(part(springlands, "roots").found, Some(1));
        assert_eq!(part(springlands, "wells").found, Some(0));
        assert_eq!(part(springlands, "shrines").found, Some(1));
        let cs = categories(Some(&known), None, None);
        let shrines = cs.iter().find(|c| c.id == "shrines").unwrap();
        assert!(shrines.entries.iter().any(|e| e.done && e.name == shrine.name && e.biome == "Springlands"));
        let journal = cs.iter().find(|c| c.id == "journal").unwrap();
        assert!(journal.entries.iter().any(|e| e.name == collectible.name && e.group == collectible.group));
        assert!(cs.iter().find(|c| c.id == "weapons").unwrap().entries.iter().any(|e| e.icon.is_some()));
        assert_eq!(part(springlands, "journal").found, Some(if collectible.bit.is_some() { 0 } else { 1 }));
        assert_eq!(part(springlands, "survivors").found, None);
        assert!(part(springlands, "locations").total > 0 && part(springlands, "lore").total > 0);

        let counted: Vec<BiomePart> = springlands.parts.iter().filter(|p| p.found.is_some() && p.total > 0).cloned().collect();
        let expected = counted.iter().map(|p| p.found.unwrap() as f64 * 100.0 / p.total as f64).sum::<f64>() / counted.len() as f64;
        assert!((springlands.percent.unwrap() - expected).abs() < 1e-9);

        let cradle = bs.iter().find(|b| b.name == "Cinder's Cradle").unwrap();
        assert!(part(cradle, "roots").total > 0);
        assert_eq!(part(cradle, "shrines").total, 0);
        assert!(biomes(None, None, None).is_empty());
        assert!(bs.iter().all(|b| b.revealed.is_none()));
        let n = cat.map.size;
        let revealed = biomes(Some(&known), None, Some(&vec![255; n * n]));
        assert!(revealed.iter().all(|b| b.revealed == Some(100.0)));

        // Items and recipes take the biome of where the item is placed or its journal set.
        let named = cat
            .knowledge
            .iter()
            .find(|k| k.kind == KnowledgeKind::Item && cat.item(k.item_id).is_some_and(|i| i.biome == "Springlands"))
            .unwrap();
        assert!(cs.iter().flat_map(|c| &c.entries).any(|e| e.name == named.name && !e.biome.is_empty()));
        let ids: std::collections::HashSet<u32> = shrines.entries.iter().map(|e| e.id).collect();
        assert_eq!(ids.len(), shrines.entries.len());
    }
}
