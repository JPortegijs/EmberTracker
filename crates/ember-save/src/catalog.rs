//! Game catalogue: which knowledge ids are items, recipes, Elixir Wells, Shroud Roots and places
//! or notes found in the world.
//! Built from the game files by the `ember-gamedata` crate. A copy is embedded as a fallback; the
//! app installs a freshly extracted one with [`install`] when the player's game version differs.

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

#[derive(Debug, Clone, Deserialize)]
pub struct Reward {
    pub id: u32,
    pub kind: RewardKind,
    pub biome: String,
    pub name: String,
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
    /// Icon file name for collectibles; empty for other markers.
    #[serde(default)]
    pub icon: String,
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
}

fn entries<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Vec<KnowledgeEntry>, D::Error> {
    let rows: Vec<(u32, KnowledgeKind, u32, String, String, String, String)> = Deserialize::deserialize(d)?;
    Ok(rows
        .into_iter()
        .map(|(id, kind, item_id, category, name, debug_name, icon)| KnowledgeEntry {
            id,
            kind,
            item_id,
            category,
            name,
            debug_name,
            icon,
        })
        .collect())
}

/// The catalogue layout this crate reads. Bump it when the JSON changes, so stored catalogues
/// written by an older app version are rebuilt instead of misread.
pub const FORMAT: u32 = 2;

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
}
