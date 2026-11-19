//! Everything the catalogue and the saves say about one checklist entry.

use std::collections::{BTreeSet, HashMap, HashSet};

use serde::Serialize;

use crate::catalog::{catalog, Catalog, KnowledgeEntry, KnowledgeKind, Marker, MarkerKind, Pos, Scope};
use crate::character::{ITEM_INSPECTED, ITEM_PICKED_UP, ITEM_USED, RECIPE_CRAFTED, RECIPE_SEEN};
use crate::progress::{self, Entry, ITEM_CATEGORIES};
use crate::Flags;

#[derive(Debug, Clone, Serialize)]
pub struct Fact {
    pub label: &'static str,
    pub value: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Text {
    pub label: &'static str,
    pub body: String,
}

/// Another entry; `category` is empty when it has no checklist page.
#[derive(Debug, Clone, Serialize)]
pub struct Link {
    pub category: &'static str,
    pub id: u32,
    pub name: String,
    pub done: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub icon: Option<String>,
    /// Extra context, such as "×3" for an ingredient.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub note: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Section {
    pub title: &'static str,
    pub links: Vec<Link>,
}

/// One of the item or recipe ids an entry groups, with what the character has done with it.
#[derive(Debug, Clone, Serialize)]
pub struct Variant {
    pub label: String,
    pub states: Vec<&'static str>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Recipe {
    pub label: String,
    /// The crafting station a survivor brings; empty for other stations.
    pub station: String,
    pub count: u32,
    pub inputs: Vec<Link>,
    pub states: Vec<&'static str>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Detail {
    pub category: &'static str,
    pub category_title: &'static str,
    pub entry: Entry,
    pub facts: Vec<Fact>,
    pub texts: Vec<Text>,
    pub steps: Vec<String>,
    /// Where it is in the world.
    pub places: Vec<Pos>,
    pub variants: Vec<Variant>,
    pub recipes: Vec<Recipe>,
    pub sections: Vec<Section>,
}

const MAX_PLACES: usize = 40;
const MAX_LINKS: usize = 60;

/// None when the category or the entry doesn't exist.
pub fn detail(category: &str, id: u32, flags: &Flags) -> Option<Detail> {
    let cats = progress::categories(flags.character.as_ref(), flags.world.as_ref(), None);
    let c = cats.iter().find(|c| c.id == category)?;
    let entry = c.entries.iter().find(|e| e.id == id)?.clone();
    let mut d = Detail {
        category: c.id,
        category_title: c.title,
        facts: Vec::new(),
        texts: Vec::new(),
        steps: Vec::new(),
        places: entry.pos.into_iter().collect(),
        variants: Vec::new(),
        recipes: Vec::new(),
        sections: Vec::new(),
        entry,
    };
    if !d.entry.biome.is_empty() {
        d.fact("Biome", &d.entry.biome.clone());
    }
    let cat = catalog();
    let ctx = Context { cat: &cat, flags };
    if let Some(&(_, item_category, _)) = ITEM_CATEGORIES.iter().find(|(id, ..)| *id == category) {
        ctx.item(&mut d, item_category);
    } else if category == "recipes" {
        ctx.recipe(&mut d);
    } else if category == "wells" || category == "roots" {
        let kind = if category == "wells" { "Cleansing an Elixir Well gives 3 skill points." } else { "Destroying a Shroud Root gives 1 skill point." };
        d.texts.push(Text { label: "Reward", body: kind.into() });
    } else {
        let done: HashMap<u32, bool> = c.entries.iter().map(|e| (e.id, e.done)).collect();
        ctx.marker(&mut d, &done);
    }
    d.places.dedup();
    d.places.truncate(MAX_PLACES);
    Some(d)
}

impl Detail {
    fn fact(&mut self, label: &'static str, value: &str) {
        if !value.is_empty() {
            self.facts.push(Fact { label, value: value.into() });
        }
    }

    fn text(&mut self, label: &'static str, body: &str) {
        if !body.is_empty() && !self.texts.iter().any(|t| t.body == body) {
            self.texts.push(Text { label, body: body.into() });
        }
    }

    fn section(&mut self, title: &'static str, mut links: Vec<Link>) {
        links.truncate(MAX_LINKS);
        if !links.is_empty() {
            self.sections.push(Section { title, links });
        }
    }
}

struct Context<'a> {
    cat: &'a Catalog,
    flags: &'a Flags,
}

impl Context<'_> {
    fn known(&self, id: u32) -> u32 {
        self.flags.character.as_ref().and_then(|k| k.get(&id).copied()).unwrap_or(0)
    }

    /// The knowledge rows an entry groups: same kind, name and (for items) category.
    fn variants(&self, kind: KnowledgeKind, name: &str, category: Option<&str>) -> Vec<&KnowledgeEntry> {
        self.cat
            .knowledge
            .iter()
            .filter(|k| k.kind == kind && k.name == name && category.is_none_or(|c| k.category == c))
            .collect()
    }

    /// A link to the checklist entry of an item, by item id.
    fn item_link(&self, item_id: u32, note: String) -> Option<Link> {
        let k = self.cat.knowledge.iter().find(|k| k.kind == KnowledgeKind::Item && k.item_id == item_id)?;
        let category = ITEM_CATEGORIES.iter().find(|(_, c, _)| *c == k.category).map_or("", |(id, ..)| *id);
        let variants = self.variants(KnowledgeKind::Item, &k.name, Some(&k.category));
        Some(Link {
            category,
            id: variants[0].id,
            name: k.name.clone(),
            done: variants.iter().any(|v| self.known(v.id) & ITEM_PICKED_UP != 0),
            icon: variants.iter().find(|v| !v.icon.is_empty()).map(|v| v.icon.clone()),
            note,
        })
    }

    fn recipe_link(&self, k: &KnowledgeEntry) -> Link {
        let variants = self.variants(KnowledgeKind::Recipe, &k.name, None);
        Link {
            category: "recipes",
            id: variants[0].id,
            name: k.name.clone(),
            done: variants.iter().any(|v| self.known(v.id) & (RECIPE_SEEN | RECIPE_CRAFTED) != 0),
            icon: (!k.icon.is_empty()).then(|| k.icon.clone()),
            note: String::new(),
        }
    }

    fn recipe_line(&self, k: &KnowledgeEntry, label: String) -> Recipe {
        let r = self.cat.recipe(k.id);
        let flags = self.known(k.id);
        let states = [(RECIPE_SEEN, "Seen"), (RECIPE_CRAFTED, "Crafted")];
        Recipe {
            label,
            station: r.map(|r| r.station.clone()).unwrap_or_default(),
            count: r.map_or(1, |r| r.count),
            inputs: r
                .map(|r| r.inputs.iter().filter_map(|&(item, count)| self.item_link(item, format!("×{count}"))).collect())
                .unwrap_or_default(),
            states: states.iter().filter(|(bit, _)| flags & bit != 0).map(|(_, s)| *s).collect(),
        }
    }

    fn item(&self, d: &mut Detail, item_category: &str) {
        let variants = self.variants(KnowledgeKind::Item, &d.entry.name, Some(item_category));
        let item_ids: HashSet<u32> = variants.iter().map(|v| v.item_id).collect();
        let details: Vec<_> = variants.iter().filter_map(|v| self.cat.item(v.item_id)).collect();

        let rarities: BTreeSet<&str> = details.iter().map(|i| i.rarity.as_str()).filter(|r| !r.is_empty()).collect();
        d.fact("Rarity", &rarities.into_iter().collect::<Vec<_>>().join(", "));
        let levels: BTreeSet<u32> = details.iter().map(|i| i.level).filter(|&l| l > 1).collect();
        let level = match (levels.first(), levels.last()) {
            (Some(a), Some(b)) if a == b => a.to_string(),
            (Some(a), Some(b)) => format!("{a}–{b}"),
            _ => String::new(),
        };
        d.fact("Item level", &level);
        if variants.len() > 1 {
            d.fact("Variants", &variants.len().to_string());
        }
        if d.entry.limited {
            d.fact("Availability", "Event, DLC or Twitch drop");
        }
        for i in &details {
            d.text("Description", &i.description);
        }
        for i in &details {
            d.text("Lore", &i.lore);
        }
        for i in &details {
            d.text("Where to get it", &i.hint);
        }
        d.places.extend(details.iter().flat_map(|i| i.places.iter().copied()));

        let states = [(ITEM_PICKED_UP, "Picked up"), (ITEM_USED, "Used"), (ITEM_INSPECTED, "Inspected")];
        if variants.len() > 1 {
            d.variants = variants
                .iter()
                .enumerate()
                .map(|(n, v)| {
                    let flags = self.known(v.id);
                    Variant {
                        label: variant_label(self.cat.item(v.item_id).map(|i| (i.rarity.as_str(), i.level)), n),
                        states: states.iter().filter(|(bit, _)| flags & bit != 0).map(|(_, s)| *s).collect(),
                    }
                })
                .collect();
        } else if let Some(v) = variants.first() {
            let flags = self.known(v.id);
            let done: Vec<&str> = states.iter().filter(|(bit, _)| flags & bit != 0).map(|(_, s)| *s).collect();
            d.fact("This character", &if done.is_empty() { "Not found yet".into() } else { done.join(", ") });
        }

        let makes: Vec<&KnowledgeEntry> =
            self.cat.knowledge.iter().filter(|k| k.kind == KnowledgeKind::Recipe && item_ids.contains(&k.item_id)).collect();
        d.recipes = makes.iter().enumerate().map(|(n, k)| self.recipe_line(k, recipe_label(makes.len(), n))).collect();

        let sets: Vec<Link> = self
            .cat
            .markers
            .iter()
            .filter(|m| m.kind == MarkerKind::Collectible && item_ids.contains(&m.item))
            .map(|m| Link {
                category: "journal",
                id: m.id,
                name: m.group.clone(),
                done: progress::marker_done(m, self.flags.character.as_ref(), self.flags.world.as_ref()).unwrap_or(false),
                icon: None,
                note: String::new(),
            })
            .collect();
        d.section("Journal sets", sets);

        let mut seen = HashSet::new();
        let used_in: Vec<Link> = self
            .cat
            .knowledge
            .iter()
            .filter(|k| k.kind == KnowledgeKind::Recipe)
            .filter(|k| self.cat.recipe(k.id).is_some_and(|r| r.inputs.iter().any(|(i, _)| item_ids.contains(i))))
            .map(|k| self.recipe_link(k))
            .filter(|l| seen.insert(l.id))
            .collect();
        d.section("Used in", used_in);
    }

    fn recipe(&self, d: &mut Detail) {
        let variants = self.variants(KnowledgeKind::Recipe, &d.entry.name, None);
        let stations: BTreeSet<String> =
            variants.iter().filter_map(|v| self.cat.recipe(v.id)).map(|r| r.station.clone()).filter(|s| !s.is_empty()).collect();
        d.fact("Station", &stations.into_iter().collect::<Vec<_>>().join(", "));
        let crafted = variants.iter().any(|v| self.known(v.id) & RECIPE_CRAFTED != 0);
        d.fact("Crafted", if crafted { "Yes" } else { "Not yet" });
        if d.entry.limited {
            d.fact("Availability", "Event, DLC or Twitch drop");
        }
        d.recipes = variants.iter().enumerate().map(|(n, k)| self.recipe_line(k, recipe_label(variants.len(), n))).collect();
        let mut outputs: Vec<Link> = Vec::new();
        for v in &variants {
            if let Some(l) = self.item_link(v.item_id, String::new()) {
                if !outputs.iter().any(|o| o.id == l.id && o.category == l.category) {
                    outputs.push(l);
                }
            }
        }
        for item in variants.iter().filter_map(|v| self.cat.item(v.item_id)) {
            d.text("Description", &item.description);
        }
        d.section("Makes", outputs);
    }

    fn marker(&self, d: &mut Detail, done: &HashMap<u32, bool>) {
        let Some(first) = self.cat.markers.iter().find(|m| m.id == d.entry.id) else { return };
        let markers: Vec<&Marker> = if first.kind == MarkerKind::Quest {
            self.cat.markers.iter().filter(|m| m.kind == MarkerKind::Quest && m.name == first.name).collect()
        } else {
            vec![first]
        };
        d.places.extend(markers.iter().filter_map(|m| m.pos));
        match first.kind {
            MarkerKind::Quest => {
                d.fact("Quest line", &first.group);
                d.fact("Given by", &first.source);
                let level = markers.iter().map(|m| m.level).max().unwrap_or(0);
                if level > 0 {
                    d.fact("Recommended level", &level.to_string());
                }
                for m in &markers {
                    d.text("Description", &m.text);
                }
                d.steps = markers.iter().flat_map(|m| m.steps.iter().cloned()).collect();
                d.steps.dedup();
            }
            MarkerKind::Survivor => {
                d.fact("Brings", &first.source);
                let recipes = self.cat.recipes.iter().filter(|r| !first.source.is_empty() && r.station == first.source).count();
                if recipes > 0 {
                    d.fact("Recipes at that station", &recipes.to_string());
                }
            }
            MarkerKind::Collectible => {
                d.fact("Journal set", &first.group);
                d.text("Hint", &first.text);
                if let Some(item) = self.item_link(first.item, String::new()) {
                    if let Some(i) = self.cat.item(first.item) {
                        d.text("Description", &i.description);
                        d.text("Lore", &i.lore);
                    }
                    d.section("Item", vec![item]);
                }
                d.section("Same set", self.siblings(first, done, |m| m.group == first.group));
            }
            MarkerKind::Lore => {
                d.fact("Collection", &first.source);
                d.text("Text", &first.text);
                d.section("Same collection", self.siblings(first, done, |m| !first.source.is_empty() && m.source == first.source));
            }
            _ => d.text("Text", &first.text),
        }
        d.fact(
            "Kept in",
            match first.scope {
                Scope::Character => "Character save",
                Scope::World => "World save",
                Scope::Either => "Character or world save",
            },
        );
    }

    fn siblings(&self, of: &Marker, done: &HashMap<u32, bool>, same: impl Fn(&Marker) -> bool) -> Vec<Link> {
        self.cat
            .markers
            .iter()
            .filter(|m| m.kind == of.kind && m.id != of.id && same(m))
            .map(|m| Link {
                category: if of.kind == MarkerKind::Lore { "lore" } else { "journal" },
                id: m.id,
                name: m.name.clone(),
                done: done.get(&m.id).copied().unwrap_or(false),
                icon: (!m.icon.is_empty()).then(|| m.icon.clone()),
                note: String::new(),
            })
            .collect()
    }
}

fn variant_label(item: Option<(&str, u32)>, n: usize) -> String {
    let parts: Vec<String> = match item {
        Some((rarity, level)) => [(!rarity.is_empty()).then(|| rarity.to_string()), (level > 0).then(|| format!("level {level}"))]
            .into_iter()
            .flatten()
            .collect(),
        None => Vec::new(),
    };
    let label = parts.join(", ");
    if label.is_empty() {
        format!("Variant {}", n + 1)
    } else {
        format!("Variant {}: {label}", n + 1)
    }
}

fn recipe_label(count: usize, n: usize) -> String {
    if count > 1 {
        format!("Recipe {}", n + 1)
    } else {
        "Recipe".into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::RewardKind;

    fn flags(character: &[(u32, u32)]) -> Flags {
        Flags { character: Some(character.iter().copied().collect()), ..Flags::default() }
    }

    #[test]
    fn details_an_item_with_its_recipe_and_inputs() {
        let cat = catalog();
        let recipe = cat
            .knowledge
            .iter()
            .find(|k| k.kind == KnowledgeKind::Recipe && cat.recipe(k.id).is_some_and(|r| !r.inputs.is_empty()))
            .unwrap();
        let item = cat.knowledge.iter().find(|k| k.kind == KnowledgeKind::Item && k.item_id == recipe.item_id).unwrap();
        let (category, ..) = ITEM_CATEGORIES.iter().find(|(_, c, _)| *c == item.category).unwrap();
        let f = flags(&[(item.id, ITEM_PICKED_UP | ITEM_INSPECTED), (recipe.id, RECIPE_SEEN | RECIPE_CRAFTED)]);
        let entry_id = cat.knowledge.iter().find(|k| k.kind == KnowledgeKind::Item && k.name == item.name && k.category == item.category).unwrap().id;

        let d = detail(category, entry_id, &f).unwrap();
        assert!(d.entry.done && d.entry.name == item.name);
        assert!(!d.recipes.is_empty() && d.recipes.iter().all(|r| !r.inputs.is_empty()));
        assert!(d.recipes.iter().any(|r| r.states == ["Seen", "Crafted"]));
        assert!(d.recipes.iter().flat_map(|r| &r.inputs).all(|i| i.note.starts_with('×')));

        let recipe_entry = cat.knowledge.iter().find(|k| k.kind == KnowledgeKind::Recipe && k.name == recipe.name).unwrap();
        let r = detail("recipes", recipe_entry.id, &f).unwrap();
        assert!(r.facts.iter().any(|f| f.label == "Crafted" && f.value == "Yes"));
        assert!(r.sections.iter().any(|s| s.title == "Makes" && s.links.iter().any(|l| l.name == item.name)));
        assert!(detail(category, 1, &f).is_none());
        assert!(detail("nonsense", entry_id, &f).is_none());
    }

    #[test]
    fn details_markers_with_text_and_places() {
        let cat = catalog();
        let lore = cat.markers.iter().find(|m| m.kind == MarkerKind::Lore && !m.text.is_empty() && !m.source.is_empty()).unwrap();
        let d = detail("lore", lore.id, &flags(&[])).unwrap();
        assert!(d.texts.iter().any(|t| t.body == lore.text));
        assert!(d.facts.iter().any(|f| f.label == "Collection" && f.value == lore.source));
        assert_eq!(d.places, lore.pos.into_iter().collect::<Vec<_>>());

        let quest = cat.markers.iter().find(|m| m.kind == MarkerKind::Quest && !m.steps.is_empty()).unwrap();
        let entry = cat.markers.iter().find(|m| m.kind == MarkerKind::Quest && m.name == quest.name).unwrap();
        let q = detail("quests", entry.id, &flags(&[])).unwrap();
        assert!(!q.steps.is_empty());

        let collectible = cat.markers.iter().find(|m| m.kind == MarkerKind::Collectible && m.item != 0).unwrap();
        let c = detail("journal", collectible.id, &flags(&[])).unwrap();
        assert!(c.sections.iter().any(|s| s.title == "Same set"));

        for (kind, category) in [(RewardKind::Well, "wells"), (RewardKind::Root, "roots")] {
            let reward = cat.rewards.iter().find(|r| r.kind == kind).unwrap();
            let w = detail(category, reward.id, &flags(&[(reward.id, 1)])).unwrap();
            assert!(w.entry.done && w.places.len() == reward.pos.iter().count());
        }
    }
}
