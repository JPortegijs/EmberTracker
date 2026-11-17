//! Turns parsed save data into progress categories. Every category states how it was measured,
//! and anything the saves don't expose is reported as unknown rather than incomplete.

use std::collections::{BTreeMap, HashMap};

use serde::Serialize;

use crate::catalog::{catalog, KnowledgeKind, RewardKind};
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
    pub name: String,
    pub detail: String,
    pub done: bool,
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

const ITEM_CATEGORIES: [(&str, &str, &str); 13] = [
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

/// Categories above this size report counts only, without a per-item list.
const MAX_LISTED: usize = 150;

const ITEM_NOTE: &str = "Items this character has picked up at least once. The total comes from the game's item list, \
grouped by name, and may include items that can no longer be obtained (such as past event rewards).";

/// `knowledge` is None when the save's knowledge section couldn't be read.
pub fn categories(knowledge: Option<&HashMap<u32, u32>>, fog: Option<f64>) -> Vec<Category> {
    let mut out = Vec::new();
    let Some(known) = knowledge else {
        let note = "The knowledge section of this character save couldn't be read.";
        for (id, _, title) in ITEM_CATEGORIES {
            out.push(Category::unknown(id, Group::Collections, title, note));
        }
        out.push(Category::unknown("wells", Group::Progression, "Elixir Wells", note));
        out.push(Category::unknown("roots", Group::Progression, "Shroud Roots", note));
        out.push(Category::unknown("recipes", Group::Progression, "Recipes", note));
        out.extend(always_unknown());
        out.push(map_category(fog));
        return out;
    };
    let flags = |id: u32| known.get(&id).copied().unwrap_or(0);
    let cat = catalog();

    for (id, category, title) in ITEM_CATEGORIES {
        let mut by_name: BTreeMap<&str, bool> = BTreeMap::new();
        for k in cat.knowledge.iter().filter(|k| k.kind == KnowledgeKind::Item && k.category == category) {
            *by_name.entry(k.name.as_str()).or_default() |= flags(k.id) & ITEM_PICKED_UP != 0;
        }
        let found = by_name.values().filter(|&&v| v).count() as u32;
        let mut c = Category::counted(id, Group::Collections, title, Measure::Collected, found, by_name.len() as u32);
        c.note = ITEM_NOTE.into();
        if by_name.len() <= MAX_LISTED {
            c.entries = by_name.into_iter().map(|(name, done)| Entry { name: name.into(), detail: String::new(), done }).collect();
        }
        out.push(c);
    }

    for (kind, id, title, note) in [
        (RewardKind::Well, "wells", "Elixir Wells", "Elixir Wells cleansed by this character (3 skill points each)."),
        (RewardKind::Root, "roots", "Shroud Roots", "Shroud Roots destroyed by this character (1 skill point each)."),
    ] {
        let rewards: Vec<_> = cat.rewards.iter().filter(|r| r.kind == kind && r.region != "Starting bonus").collect();
        let entries: Vec<Entry> = rewards
            .iter()
            .map(|r| Entry { name: r.name.clone(), detail: r.region.clone(), done: flags(r.id) != 0 })
            .collect();
        let found = entries.iter().filter(|e| e.done).count() as u32;
        let mut c = Category::counted(id, Group::Progression, title, Measure::Completed, found, entries.len() as u32);
        c.exact_total = true;
        c.counts_toward_overall = true;
        c.note = note.into();
        c.entries = entries;
        out.push(c);
    }

    let mut recipes: BTreeMap<&str, u32> = BTreeMap::new();
    for k in cat.knowledge.iter().filter(|k| k.kind == KnowledgeKind::Recipe) {
        *recipes.entry(k.name.as_str()).or_default() |= flags(k.id);
    }
    let seen = recipes.values().filter(|&&v| v & (RECIPE_SEEN | RECIPE_CRAFTED) != 0).count() as u32;
    let crafted = recipes.values().filter(|&&v| v & RECIPE_CRAFTED != 0).count();
    let mut c = Category::counted("recipes", Group::Progression, "Recipes", Measure::Discovered, seen, recipes.len() as u32);
    c.note = format!(
        "Recipes this character has seen or crafted ({crafted} crafted). The game derives recipe unlocks from discoveries \
         and rescued survivors, so recipes you have unlocked but never opened may not be counted."
    );
    out.push(c);

    out.extend(always_unknown());
    out.push(map_category(fog));
    out
}

fn always_unknown() -> Vec<Category> {
    vec![
        Category::unknown(
            "quests",
            Group::Progression,
            "Quests",
            "Quest progress is stored as generic flags (such as \"started\" and \"completed\") that can't be matched to \
             specific quests yet, and partly in the world save, whose contents aren't decoded yet.",
        ),
        Category::unknown(
            "survivors",
            Group::Progression,
            "Rescued survivors",
            "Survivors are rescued per world. That state lives in the world save, whose contents aren't decoded yet.",
        ),
        Category::unknown(
            "lore",
            Group::Exploration,
            "Lore & notes",
            "Lore notes are recorded as unnamed flags. Matching them to specific notes needs more research.",
        ),
        Category::unknown(
            "locations",
            Group::Exploration,
            "Locations & Flame Altars",
            "Visited locations aren't identifiable in the character save yet.",
        ),
    ]
}

fn map_category(fog: Option<f64>) -> Category {
    match fog {
        Some(f) => Category {
            measure: Measure::Discovered,
            percent: Some(f * 100.0),
            note: "Share of the map grid this character has uncovered. The grid includes areas outside the playable \
                   world, so this can't reach 100% and doesn't count toward overall progress."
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
        percent: (!counted.is_empty())
            .then(|| counted.iter().filter_map(|c| c.percent).sum::<f64>() / counted.len() as f64),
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
        let well = cat.rewards.iter().find(|r| r.kind == RewardKind::Well && r.region != "Starting bonus").unwrap();
        let root = cat.rewards.iter().find(|r| r.kind == RewardKind::Root).unwrap();
        let collectible = cat.knowledge.iter().find(|k| k.category == "Collectibles").unwrap();
        let inspected_only = cat.knowledge.iter().find(|k| k.category == "Weapons").unwrap();
        let known = HashMap::from([(well.id, 1), (root.id, 1), (collectible.id, 7), (inspected_only.id, 4)]);

        let cs = categories(Some(&known), Some(0.5));
        let wells = find(&cs, "wells");
        assert_eq!(wells.found, Some(1));
        assert!(wells.exact_total && wells.counts_toward_overall);
        assert_eq!(find(&cs, "roots").found, Some(1));
        let col = find(&cs, "collectibles");
        assert_eq!(col.found, Some(1));
        assert!(col.entries.iter().any(|e| e.done && e.name == collectible.name));
        assert!(!col.counts_toward_overall);
        assert_eq!(find(&cs, "weapons").found, Some(0));
        assert_eq!(find(&cs, "quests").measure, Measure::Unknown);
        assert_eq!(find(&cs, "map").percent, Some(50.0));

        let o = overall(&cs);
        assert_eq!(o.included, ["Elixir Wells", "Shroud Roots"]);
        let expected = (wells.percent.unwrap() + find(&cs, "roots").percent.unwrap()) / 2.0;
        assert!((o.percent.unwrap() - expected).abs() < 1e-9);
    }

    #[test]
    fn unreadable_knowledge_is_unknown_not_zero() {
        let cs = categories(None, None);
        assert!(cs.iter().all(|c| c.measure == Measure::Unknown));
        assert_eq!(overall(&cs).percent, None);
    }
}
