//! Game catalogue: which knowledge ids are items, recipes, Elixir Wells, Shroud Roots and places
//! or notes found in the world.
//! Built from the game files by the `ember-gamedata` crate. A copy is embedded as a fallback; the
//! app installs a freshly extracted one with [`install`] when the player's game version differs.

use std::collections::HashMap;
use std::sync::{Arc, OnceLock, RwLock};

use serde::Deserialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
pub enum KnowledgeKind {
    #[serde(rename = "i")]
    Item,
    #[serde(rename = "r")]
    Recipe,
}

#[derive(Debug, Clone, Deserialize)]
pub struct KnowledgeEntry {
    pub id: u32,
    pub kind: KnowledgeKind,
    pub item_id: u32,
    pub category: String,
    pub name: String,
    pub debug_name: String,
    /// The item's icon file name without extension; empty when there's none.
    pub icon: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RewardKind {
    Well,
    Root,
}

/// A position in whole metres: `[x, z]`, with x growing eastwards and z northwards.
pub type Pos = [i32; 2];

#[derive(Debug, Clone, Deserialize)]
pub struct Reward {
    pub id: u32,
    pub kind: RewardKind,
    pub biome: String,
    pub name: String,
    #[serde(default)]
    pub pos: Option<Pos>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MarkerKind {
    Survivor,
    Shrine,
    Sanctum,
    Spire,
    Obelisk,
    Lore,
    /// A named place on the map, reached when a player comes in range.
    Location,
    /// An item in one of the journal's collection sets.
    Collectible,
    /// A journal quest; its flag is set once the quest is completed. Only a region's own quests
    /// have a biome.
    Quest,
}

/// Which save holds a marker's flag.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Scope {
    Character,
    World,
    /// The game keeps the flag in both saves.
    Either,
}

/// A place or note in the world, with the flag the game sets when it's reached or read.
#[derive(Debug, Clone, Deserialize)]
pub struct Marker {
    pub id: u32,
    pub kind: MarkerKind,
    pub biome: String,
    pub name: String,
    pub scope: Scope,
    /// The collection set a collectible belongs to, or "Main quests" / "Side quests"; empty for
    /// other markers.
    #[serde(default)]
    pub group: String,
    /// The flag bit that must be set; without one, any non-zero value counts.
    #[serde(default)]
    pub bit: Option<u32>,
    /// Icon file name: the item's icon for collectibles, the in-game map marker's icon for spires,
    /// shrines, sanctums, obelisks and locations; empty for other markers.
    #[serde(default)]
    pub icon: String,
    #[serde(default)]
    pub pos: Option<Pos>,
    /// A lore entry's or obelisk's text, a quest's description or a collectible's hint.
    #[serde(default)]
    pub text: String,
    /// A quest's steps.
    #[serde(default)]
    pub steps: Vec<String>,
    /// Who gives a quest, the station a survivor brings, or a lore entry's collection.
    #[serde(default)]
    pub source: String,
    /// A quest's recommended level.
    #[serde(default)]
    pub level: u32,
    /// The item behind a collectible.
    #[serde(default)]
    pub item: u32,
    /// A quest's goal as `[flag, bits]`: when every flag has its bits set, in either save, the quest counts as done
    /// even though it was never given, so its own flag isn't set. Empty when the goal isn't a set of flags.
    #[serde(default)]
    pub objective: Vec<[u32; 2]>,
}

/// What the game says about an item.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct ItemDetail {
    pub id: u32,
    /// Empty when the rarity is rolled on loot.
    pub rarity: String,
    pub description: String,
    pub lore: String,
    /// The game's "where to get it" text.
    pub hint: String,
    pub level: u32,
    /// Where the item is placed in the world, or the biome of its journal set; may be empty.
    pub biome: String,
    /// Where copies of the item are placed in the world.
    pub places: Vec<Pos>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct RecipeDetail {
    /// The recipe's knowledge id.
    pub id: u32,
    /// The crafting station a survivor brings; empty for other stations.
    #[serde(default)]
    pub station: String,
    /// (item id, count)
    pub inputs: Vec<(u32, u32)>,
    pub count: u32,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Skill {
    pub id: u32,
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub max: u32,
}

/// The biome grid, row by row as (biome number, run length) pairs. Biome numbers are 1-based in
/// the order of [`crate::progress::BIOMES`]; 0 is outside every biome.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct MapRuns {
    pub size: usize,
    /// Metres per cell.
    pub scale: f64,
    pub runs: Vec<u32>,
}

impl Marker {
    pub fn is_set(&self, value: u32) -> bool {
        match self.bit {
            Some(bit) => value & bit != 0,
            None => value != 0,
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    pub source: String,
    pub game_data: String,
    /// The Steam build the data was extracted from.
    #[serde(default)]
    pub game_build: String,
    /// The layout version of this file; see [`FORMAT`].
    #[serde(default)]
    pub format: u32,
    #[serde(deserialize_with = "entries")]
    pub knowledge: Vec<KnowledgeEntry>,
    pub rewards: Vec<Reward>,
    pub markers: Vec<Marker>,
    #[serde(default)]
    pub items: Vec<ItemDetail>,
    #[serde(default)]
    pub recipes: Vec<RecipeDetail>,
    #[serde(default)]
    pub skills: Vec<Skill>,
    #[serde(default)]
    pub map: MapRuns,
    /// Whether each map cell is above the sea, row by row from the north; see [`Catalog::with_terrain`].
    #[serde(skip)]
    land: Vec<bool>,
    #[serde(skip)]
    index: OnceLock<Index>,
}

#[derive(Debug, Default)]
struct Index {
    items: HashMap<u32, usize>,
    recipes: HashMap<u32, usize>,
    skills: HashMap<u32, usize>,
    grid: Vec<u8>,
}

impl Catalog {
    fn index(&self) -> &Index {
        self.index.get_or_init(|| {
            let positions = |ids: Vec<u32>| ids.into_iter().enumerate().map(|(i, id)| (id, i)).collect();
            let mut grid = Vec::with_capacity(self.map.size * self.map.size);
            for pair in self.map.runs.as_chunks::<2>().0 {
                grid.extend(std::iter::repeat_n(pair[0] as u8, pair[1] as usize));
            }
            if grid.len() != self.map.size * self.map.size {
                grid.clear();
            }
            Index {
                items: positions(self.items.iter().map(|i| i.id).collect()),
                recipes: positions(self.recipes.iter().map(|r| r.id).collect()),
                skills: positions(self.skills.iter().map(|s| s.id).collect()),
                grid,
            }
        })
    }

    pub fn item(&self, item_id: u32) -> Option<&ItemDetail> {
        self.index().items.get(&item_id).map(|&i| &self.items[i])
    }

    pub fn recipe(&self, knowledge_id: u32) -> Option<&RecipeDetail> {
        self.index().recipes.get(&knowledge_id).map(|&i| &self.recipes[i])
    }

    pub fn skill(&self, id: u32) -> Option<&Skill> {
        self.index().skills.get(&id).map(|&i| &self.skills[i])
    }

    /// The biome grid, `map.size` cells square, with row r covering z from `r * scale`: row 0 is
    /// in the south. Empty when the catalogue has none.
    pub fn biome_grid(&self) -> &[u8] {
        &self.index().grid
    }

    /// Takes the game's height map (one little-endian u16 per map cell, row by row from the north)
    /// to tell land from sea. The biome map runs out into the sea, so without it a biome's area
    /// includes water no one can uncover. Ignored when its size doesn't match the map.
    pub fn with_terrain(mut self, heights: &[u8]) -> Self {
        let cells = self.map.size * self.map.size;
        if cells == 0 || heights.len() != cells * 2 {
            return self;
        }
        let heights: Vec<u16> = heights.as_chunks::<2>().0.iter().map(|b| u16::from_le_bytes([b[0], b[1]])).collect();
        // The flat sea is the most common height, and every lower cell is part of it too.
        let mut counts = vec![0u32; 1 << 16];
        heights.iter().for_each(|&h| counts[h as usize] += 1);
        let sea = (0..counts.len()).max_by_key(|&h| (counts[h], std::cmp::Reverse(h))).unwrap_or(0) as u16;
        self.land = heights.iter().map(|&h| h > sea).collect();
        self
    }

    /// Whether each map cell is land, row by row from the north. Empty without a height map.
    pub fn land(&self) -> &[bool] {
        &self.land
    }
}

fn entries<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Vec<KnowledgeEntry>, D::Error> {
    let rows: Vec<(u32, KnowledgeKind, u32, String, String, String, String)> = Deserialize::deserialize(d)?;
    Ok(rows
        .into_iter()
        .map(|(id, kind, item_id, category, name, debug_name, icon)| KnowledgeEntry { id, kind, item_id, category, name, debug_name, icon })
        .collect())
}

/// The catalogue layout this crate reads. Bump it when the JSON or the way it's built changes, so
/// stored catalogues written by an older app version are rebuilt instead of misread.
pub const FORMAT: u32 = 8;

fn current() -> &'static RwLock<Arc<Catalog>> {
    static CATALOG: OnceLock<RwLock<Arc<Catalog>>> = OnceLock::new();
    CATALOG.get_or_init(|| RwLock::new(Arc::new(embedded())))
}

/// The catalogue that ships with the app.
pub fn embedded() -> Catalog {
    serde_json::from_str(include_str!("../catalog/catalog.json")).expect("embedded catalogue is valid")
}

/// The catalogue in use: the installed one, or the embedded fallback.
pub fn catalog() -> Arc<Catalog> {
    current().read().unwrap_or_else(|e| e.into_inner()).clone()
}

/// Parses a catalogue without installing it.
pub fn parse(json: &str) -> Result<Catalog, String> {
    let c: Catalog = serde_json::from_str(json).map_err(|e| e.to_string())?;
    if c.format != FORMAT {
        return Err(format!("catalogue format {} isn't the supported format {FORMAT}", c.format));
    }
    Ok(c)
}

/// Replaces the catalogue used by every later analysis.
pub fn install(catalog: Catalog) {
    *current().write().unwrap_or_else(|e| e.into_inner()) = Arc::new(catalog);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embedded_catalogue_loads() {
        let c = catalog();
        assert!(c.knowledge.len() > 1000);
        assert!(c.rewards.iter().any(|r| r.kind == RewardKind::Well));
        assert!(c.rewards.iter().any(|r| r.kind == RewardKind::Root));
        assert!(c.knowledge.iter().any(|k| k.category == "Collectibles"));
        for kind in [
            MarkerKind::Survivor,
            MarkerKind::Shrine,
            MarkerKind::Sanctum,
            MarkerKind::Spire,
            MarkerKind::Obelisk,
            MarkerKind::Lore,
            MarkerKind::Location,
            MarkerKind::Collectible,
            MarkerKind::Quest,
        ] {
            assert!(c.markers.iter().any(|m| m.kind == kind), "no {kind:?} markers");
        }
    }

    #[test]
    fn terrain_marks_cells_above_the_sea_as_land() {
        let n = embedded().map.size;
        let mut heights = vec![100u16; n * n];
        heights[..n].fill(50);
        heights[n] = 101;
        let bytes: Vec<u8> = heights.iter().flat_map(|h| h.to_le_bytes()).collect();
        let land = embedded().with_terrain(&bytes).land;
        assert_eq!(land.iter().filter(|&&l| l).count(), 1);
        assert!(land[n]);
        assert!(embedded().with_terrain(&bytes[2..]).land.is_empty());
    }
}
