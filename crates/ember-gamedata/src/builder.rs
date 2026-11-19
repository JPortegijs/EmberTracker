//! Builds the catalogue JSON (see `ember_save::catalog`) from the game's resources and text table.
//!
//! Where things live:
//! - `GameKnowledgeResource`: every knowledge flag and the skill-point flags of roots and wells.
//! - `SceneResource` (main scene): `questEntities` are placed objects with their position, the flags
//!   they unlock and their `TemplateResource`, whose `name` says what the object is.
//! - `BiomeMapResource` (main scene): a grid of biome names; positions are fixed-point at 2^32 per metre.
//! - `ItemInfo`, `ItemKnowledgeResource` and `RecipeRegistryResource`: items and recipes.
//! - `NpcCollection`: survivors and their rescue flag. `JournalRegistryResource`: quests, lore
//!   entries (`collections`) and the journal's item sets (`itemSetCategories`).

use std::collections::{BTreeMap, HashMap, HashSet};

use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{value::RawValue, Value};

const MAIN_SCENE: &str = "509feadb-4c60-425f-9c7c-deeefd9b6920";
const SOURCE: &str = "Extracted from the game files with EML (kfc-parser by Brabb3l)";
const OTHER: &str = "Other";

/// The game's internal biome names and the names players know, in exploration order.
const BIOMES: [(&str, &str); 8] = [
    ("Grassland", "Springlands"),
    ("Deepforest", "Revelwood"),
    ("TallTrees", "Blackmire"),
    ("Steppes", "Nomad Highlands"),
    ("Desert", "Kindlewastes"),
    ("ColdHeights", "Albaneve Summits"),
    ("Wetland", "Veilwater Basin"),
    ("AncientLand", "Cinder's Cradle"),
];

/// Shrines, sanctums and obelisks name their biome in the template; a few sit just across a biome
/// border, and the game still counts them toward the biome they're named for. A region's own
/// quests name it in their `source` the same way.
const TEMPLATE_BIOMES: [(&str, &str); 8] = [
    ("grassland", "Springlands"),
    ("talltrees", "Blackmire"),
    ("deepforest", "Revelwood"),
    ("steppes", "Nomad Highlands"),
    ("desert", "Kindlewastes"),
    ("coldheights", "Albaneve Summits"),
    ("wetland", "Veilwater Basin"),
    ("ancientlands", "Cinder's Cradle"),
];

const SPIRE_NAMES: [(&str, &str); 4] =
    [("LakeDistrict", "Lake District"), ("tallTrees", "Tall Trees"), ("gardenIsland", "Garden Island"), ("citadel", "Citadel")];

/// Appearance options and currency are not collectables.
const EXCLUDED_CATEGORIES: [&str; 3] = ["Customization", "ColorPalette", "Currency"];

fn is_biome(name: &str) -> bool {
    BIOMES.iter().any(|(_, b)| *b == name)
}

/// Exploration order; places outside every biome sort first.
fn biome_rank(name: &str) -> i32 {
    BIOMES.iter().position(|(_, b)| *b == name).map_or(-1, |i| i as i32)
}

// ---- Resources ------------------------------------------------------------------------------

#[derive(Deserialize)]
struct IdValue {
    value: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ItemInfo {
    item_id: IdValue,
    name: Option<String>,
    category: String,
    debug_name: String,
    object_id: Option<String>,
}

#[derive(Deserialize)]
struct TemplateLine {
    #[serde(rename = "$guid")]
    guid: String,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    components: Vec<ComponentLine>,
}

#[derive(Deserialize)]
struct ComponentLine {
    #[serde(rename = "$type")]
    ty: String,
    #[serde(rename = "$value")]
    value: Option<Box<RawValue>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LocaTag {
    loca_tag: Option<String>,
}

struct Template {
    name: String,
    loca_tag: Option<String>,
}

#[derive(Deserialize)]
struct Size {
    x: usize,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BiomeMap {
    #[serde(rename = "$guid")]
    guid: String,
    world_size: Size,
    map_scale: f64,
    biome_map: Vec<String>,
}

/// The resources the catalogue needs, kept small: large resources are reduced as they arrive.
#[derive(Default)]
pub struct Resources {
    items: Vec<ItemInfo>,
    templates: HashMap<String, Template>,
    biome_map: Option<BiomeMap>,
    quest_entities: Option<Vec<Value>>,
    item_knowledge: Option<Value>,
    recipes: Option<Value>,
    game_knowledge: Option<Value>,
    npcs: Option<Value>,
    journal: Option<Value>,
}

fn parse<'a, T: Deserialize<'a>>(ty: &str, line: &'a str) -> Result<T, String> {
    serde_json::from_str(line).map_err(|e| format!("unexpected {ty} layout: {e}"))
}

impl Resources {
    /// Takes one resource as (type, JSON), as streamed by `extract::unpack`.
    pub fn add(&mut self, ty: &str, line: &str) -> Result<(), String> {
        let first = |slot: &mut Option<Value>| -> Result<(), String> {
            if slot.is_none() {
                *slot = Some(parse(ty, line)?);
            }
            Ok(())
        };
        match ty {
            "keen::ItemInfo" => self.items.push(parse(ty, line)?),
            "keen::ecs::TemplateResource" => {
                let t: TemplateLine = parse(ty, line)?;
                let loca_tag = t
                    .components
                    .iter()
                    .find(|c| c.ty == "keen::ecs::LocaTagComponent")
                    .and_then(|c| c.value.as_ref())
                    .and_then(|v| serde_json::from_str::<LocaTag>(v.get()).ok())
                    .and_then(|l| l.loca_tag);
                self.templates.insert(t.guid, Template { name: t.name.unwrap_or_default(), loca_tag });
            }
            "keen::BiomeMapResource" if line.contains(MAIN_SCENE) => {
                let map: BiomeMap = parse(ty, line)?;
                if map.guid == MAIN_SCENE {
                    self.biome_map = Some(map);
                }
            }
            "keen::SceneResource" if line.contains(MAIN_SCENE) => {
                let mut scene: Value = parse(ty, line)?;
                if scene["$guid"] == MAIN_SCENE {
                    self.quest_entities = scene["questEntities"].as_array_mut().map(std::mem::take);
                }
            }
            "keen::ItemKnowledgeResource" => first(&mut self.item_knowledge)?,
            "keen::RecipeRegistryResource" => first(&mut self.recipes)?,
            "keen::GameKnowledgeResource" => first(&mut self.game_knowledge)?,
            "keen::NpcCollection" => first(&mut self.npcs)?,
            "keen::JournalRegistryResource" => first(&mut self.journal)?,
            _ => {}
        }
        Ok(())
    }
}

// ---- Text -----------------------------------------------------------------------------------

/// The English text table. Text IDs are FNV-1a over a text GUID's bytes in Microsoft layout; some
/// fields hold the ID directly.
pub struct Texts {
    table: HashMap<u32, String>,
    markup: Regex,
    spaces: Regex,
}

impl Texts {
    /// `json` is the exported `translations-en.json`: text ID -> text.
    pub fn from_json(json: &str) -> Result<Self, String> {
        let raw: HashMap<String, String> = serde_json::from_str(json).map_err(|e| format!("unexpected text table: {e}"))?;
        let table = raw.into_iter().filter_map(|(k, v)| Some((k.parse().ok()?, v))).collect();
        Ok(Texts { table, markup: Regex::new(r"(?i)</?[a-z]+>").unwrap(), spaces: Regex::new(r"\s+").unwrap() })
    }

    fn clean(&self, text: &str) -> Option<String> {
        let text = self.markup.replace_all(text, "");
        let text = self.spaces.replace_all(&text, " ");
        let text = text.trim();
        (!text.is_empty()).then(|| text.to_string())
    }

    fn by_id(&self, id: u64) -> Option<String> {
        (id != 0).then(|| self.table.get(&(id as u32))).flatten().and_then(|t| self.clean(t))
    }

    fn by_guid(&self, guid: &str) -> Option<String> {
        let hex: String = guid.chars().filter(|c| *c != '-').collect();
        if hex.len() != 32 {
            return None;
        }
        let b: Vec<u8> = (0..16).map(|i| u8::from_str_radix(&hex[i * 2..i * 2 + 2], 16)).collect::<Result<_, _>>().ok()?;
        let ordered = [b[3], b[2], b[1], b[0], b[5], b[4], b[7], b[6]].into_iter().chain(b[8..].iter().copied());
        let id = ordered.fold(0x811c_9dc5u32, |x, v| (x ^ v as u32).wrapping_mul(0x0100_0193));
        self.by_id(id as u64)
    }
}

// ---- JSON helpers ---------------------------------------------------------------------------

fn at<'a>(v: &'a Value, path: &[&str]) -> &'a Value {
    path.iter().fold(v, |v, key| &v[*key])
}

fn num(v: &Value, path: &[&str]) -> u64 {
    at(v, path).as_u64().unwrap_or(0)
}

fn text<'a>(v: &'a Value, path: &[&str]) -> &'a str {
    at(v, path).as_str().unwrap_or("")
}

fn list<'a>(v: &'a Value, path: &[&str]) -> &'a [Value] {
    at(v, path).as_array().map_or(&[], Vec::as_slice)
}

// ---- Output ---------------------------------------------------------------------------------

#[derive(Serialize)]
struct RewardOut {
    id: u32,
    kind: &'static str,
    biome: String,
    name: String,
}

#[derive(Serialize)]
struct MarkerOut {
    id: u32,
    kind: &'static str,
    biome: String,
    name: String,
    scope: &'static str,
    #[serde(skip_serializing_if = "String::is_empty")]
    group: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    bit: Option<u32>,
    #[serde(skip_serializing_if = "String::is_empty")]
    icon: String,
}

type KnowledgeRow = (u32, &'static str, u32, String, String, String, String);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CatalogOut {
    source: &'static str,
    game_data: String,
    game_build: String,
    format: u32,
    knowledge: Vec<KnowledgeRow>,
    rewards: Vec<RewardOut>,
    markers: Vec<MarkerOut>,
}

/// The finished catalogue.
pub struct Built {
    pub json: String,
    /// Icon keys the catalogue refers to.
    pub used_icons: Vec<String>,
    /// Rewards and markers per kind and biome, for checking a build by eye.
    pub counts: BTreeMap<String, BTreeMap<String, usize>>,
    /// Every id in the catalogue, for comparing builds.
    pub ids: HashSet<u32>,
}

// ---- Building -------------------------------------------------------------------------------

struct Entity {
    template: String,
    label: Option<String>,
    x: f64,
    z: f64,
    biome: String,
    flags: Vec<u32>,
}

/// A place before it's numbered: unnamed places get "<label> <n>" per biome.
struct Place {
    id: u32,
    biome: String,
    name: Option<String>,
    x: f64,
    z: f64,
}

/// Numbers places within a biome from north to south, then west to east.
fn numbered(mut places: Vec<Place>, label: &str) -> Vec<(u32, String, String)> {
    places.sort_by(|a, b| {
        biome_rank(&a.biome)
            .cmp(&biome_rank(&b.biome))
            .then(a.z.total_cmp(&b.z))
            .then(a.x.total_cmp(&b.x))
    });
    let mut counters: HashMap<String, usize> = HashMap::new();
    places
        .into_iter()
        .map(|p| {
            let name = p.name.unwrap_or_else(|| {
                let n = counters.entry(p.biome.clone()).or_default();
                *n += 1;
                format!("{label} {n}")
            });
            (p.id, p.biome, name)
        })
        .collect()
}

struct Candidate {
    id: u32,
    biome: String,
    name: String,
    group: String,
    bit: Option<u32>,
    icon: String,
}

impl Candidate {
    fn new(id: u32, biome: impl Into<String>, name: impl Into<String>) -> Self {
        Candidate { id, biome: biome.into(), name: name.into(), group: String::new(), bit: None, icon: String::new() }
    }
}

fn missing(what: &str) -> String {
    format!("the game data has no {what}")
}

/// `icons` holds the keys of exported icons: the item's objectId as lowercase hex without dashes.
pub fn build(res: &Resources, texts: &Texts, icons: &HashSet<String>, game_build: &str) -> Result<Built, String> {
    let mut used_icons = HashSet::new();
    let mut icon_for = |object_id: Option<&str>| -> String {
        let key = object_id.unwrap_or("").replace('-', "").to_lowercase();
        if key.is_empty() || !icons.contains(&key) {
            return String::new();
        }
        used_icons.insert(key.clone());
        key
    };

    // Items and recipes.
    struct Item<'a> {
        name: Option<String>,
        category: &'a str,
        debug: &'a str,
        object_id: Option<&'a str>,
    }
    let items: HashMap<u32, Item> = res
        .items
        .iter()
        .map(|i| {
            let item = Item {
                name: i.name.as_deref().and_then(|g| texts.by_guid(g)),
                category: &i.category,
                debug: &i.debug_name,
                object_id: i.object_id.as_deref(),
            };
            (i.item_id.value, item)
        })
        .collect();
    let mut knowledge: Vec<KnowledgeRow> = Vec::new();
    let mut add_knowledge = |id: u64, kind: &'static str, item_id: u64, icon_for: &mut dyn FnMut(Option<&str>) -> String| {
        let Some(item) = items.get(&(item_id as u32)) else { return };
        let Some(name) = item.name.clone() else { return };
        if id == 0 || EXCLUDED_CATEGORIES.contains(&item.category) {
            return;
        }
        let icon = icon_for(item.object_id);
        knowledge.push((id as u32, kind, item_id as u32, item.category.into(), name, item.debug.into(), icon));
    };
    let item_knowledge = res.item_knowledge.as_ref().ok_or_else(|| missing("item knowledge"))?;
    let keys = list(item_knowledge, &["keys"]);
    let values = list(item_knowledge, &["values"]);
    for (k, v) in keys.iter().zip(values) {
        add_knowledge(num(k, &["value"]), "i", num(v, &["itemId", "value"]), &mut icon_for);
    }
    for r in list(res.recipes.as_ref().ok_or_else(|| missing("recipes"))?, &["recipes"]) {
        let output = list(r, &["output"]).first().map_or(0, |o| num(o, &["item", "value"]));
        add_knowledge(num(r, &["recipeId", "value"]), "r", output, &mut icon_for);
    }
    knowledge.sort_by_key(|k| k.0);

    // Placed objects.
    let gk = res.game_knowledge.as_ref().ok_or_else(|| missing("knowledge flags"))?;
    let flag_set = |key: &str| -> HashSet<u32> { list(gk, &[key, "values"]).iter().map(|v| num(v, &["id", "id", "value"]) as u32).collect() };
    let character_flags = flag_set("playerKnowledge");
    let world_flags = flag_set("worldKnowledge");
    let scope_of = |id: u32| match (character_flags.contains(&id), world_flags.contains(&id)) {
        (true, true) => "either",
        (false, true) => "world",
        _ => "character",
    };

    let map = res.biome_map.as_ref().ok_or_else(|| missing("biome map"))?;
    let biome_at = |x: f64, z: f64| -> String {
        let (col, row) = ((x / map.map_scale).floor(), (z / map.map_scale).floor());
        let index = row * map.world_size.x as f64 + col;
        let biome = (col >= 0.0 && row >= 0.0).then(|| map.biome_map.get(index as usize)).flatten();
        BIOMES.iter().find(|(b, _)| Some(*b) == biome.map(String::as_str)).map_or(OTHER, |(_, name)| name).to_string()
    };

    let entities: Vec<Entity> = res
        .quest_entities
        .as_ref()
        .ok_or_else(|| missing("placed objects"))?
        .iter()
        .map(|e| {
            let template = res.templates.get(text(e, &["templateGuid"]));
            let (x, z) = (num_f(e, &["transform", "position", "x"]) / 2f64.powi(32), num_f(e, &["transform", "position", "z"]) / 2f64.powi(32));
            let flags = list(e, &["unlockOperations"])
                .iter()
                .map(|o| {
                    let id = at(o, &["unlockOperation", "knowledgeId"]);
                    if id.get("id").is_some() { num(id, &["id", "value"]) } else { num(id, &["value"]) }
                })
                .filter(|&id| id != 0)
                .map(|id| id as u32)
                .collect();
            Entity {
                template: template.map(|t| t.name.clone()).unwrap_or_default(),
                label: template.and_then(|t| t.loca_tag.as_deref()).and_then(|g| texts.by_guid(g)),
                x,
                z,
                biome: biome_at(x, z),
                flags,
            }
        })
        .collect();
    let mut entity_by_flag: HashMap<u32, &Entity> = HashMap::new();
    for e in &entities {
        for &id in &e.flags {
            entity_by_flag.entry(id).or_insert(e);
        }
    }
    let biome_of_flag = |id: u32| entity_by_flag.get(&id).map(|e| e.biome.clone());

    let template_biome = |e: &Entity| {
        let t = e.template.to_lowercase();
        TEMPLATE_BIOMES.iter().find(|(k, _)| t.contains(k)).map_or(e.biome.clone(), |(_, b)| b.to_string())
    };
    let placed = |pattern: &str| -> Vec<Place> {
        let re = Regex::new(pattern).unwrap();
        entities
            .iter()
            .filter(|e| re.is_match(&e.template))
            .map(|e| Place { id: e.flags.first().copied().unwrap_or(0), biome: template_biome(e), name: None, x: e.x, z: e.z })
            .collect()
    };

    // Wells and roots are the same plant object; the skill point amount tells them apart.
    let tutorial = Regex::new(r"(?i)nonmodalhint").unwrap();
    let (mut wells, mut roots) = (Vec::new(), Vec::new());
    for s in list(gk, &["skillPoints"]) {
        let id = num(s, &["knowledgeId", "id", "value"]) as u32;
        let e = entity_by_flag.get(&id).ok_or_else(|| format!("skill point flag {id} isn't placed in the world"))?;
        let well = num(s, &["amount"]) == 3;
        let name = (well && tutorial.is_match(&e.template)).then(|| "Elixir Well (tutorial)".to_string());
        let place = Place { id, biome: e.biome.clone(), name, x: e.x, z: e.z };
        if well { wells.push(place) } else { roots.push(place) }
    }
    let mut rewards: Vec<RewardOut> = numbered(wells, "Elixir Well")
        .into_iter()
        .map(|(id, biome, name)| RewardOut { id, kind: "well", biome, name })
        .chain(numbered(roots, "Shroud Root").into_iter().map(|(id, biome, name)| RewardOut { id, kind: "root", biome, name }))
        .collect();
    rewards.sort_by_key(|r| r.id);

    // A spire's fast-travel marker sets a few flags; "top reached" is the last character-only one
    // that the spire's map label doesn't also set.
    let label_flags: HashSet<u32> =
        entities.iter().filter(|e| e.template.starts_with("MapLabel_general_Tower_")).flat_map(|e| e.flags.iter().copied()).collect();
    let spire_marker = Regex::new(r"^MapMarker_Tower_.*_FastTravel").unwrap();
    let spires: Vec<Candidate> = entities
        .iter()
        .filter(|e| spire_marker.is_match(&e.template))
        .map(|e| {
            let top = e.flags.iter().copied().filter(|id| character_flags.contains(id) && !world_flags.contains(id) && !label_flags.contains(id)).last();
            let name = SPIRE_NAMES.iter().find(|(k, _)| e.template.contains(k)).map_or("Ancient Spire".into(), |(_, n)| format!("Ancient Spire ({n})"));
            Candidate::new(top.or(e.flags.first().copied()).unwrap_or(0), e.biome.clone(), name)
        })
        .collect();

    let survivors: Vec<Candidate> = list(res.npcs.as_ref().ok_or_else(|| missing("survivors"))?, &["npcs"])
        .iter()
        .filter(|n| text(n, &["unlockRequirement", "type"]) == "SimpleBool")
        .filter_map(|n| {
            let name = texts.by_id(num(n, &["name", "value"]))?;
            let id = num(n, &["unlockRequirement", "knowledgeOrQueryId", "value"]) as u32;
            Some(Candidate::new(id, biome_of_flag(id).unwrap_or_else(|| OTHER.into()), name))
        })
        .collect();

    // Lore notes are the journal's collection entries; most are placed in the world.
    let journal = res.journal.as_ref().ok_or_else(|| missing("journal"))?;
    let mut lore = Vec::new();
    for c in list(journal, &["collections"]) {
        let Some(collection) = texts.by_id(num(c, &["name", "value"])) else { continue };
        let category = texts.by_id(num(c, &["loreCategory", "value"]));
        for entry in list(c, &["entries"]) {
            if text(entry, &["knowledgeRequirement", "type"]) != "SimpleBool" {
                continue;
            }
            let id = num(entry, &["knowledgeRequirement", "knowledgeOrQueryId", "value"]) as u32;
            let title = texts.by_id(num(entry, &["name", "value"]));
            let biome = biome_of_flag(id).unwrap_or_else(|| category.clone().filter(|c| is_biome(c)).unwrap_or_else(|| OTHER.into()));
            let name = match title {
                Some(t) if t != collection => format!("{collection}: {t}"),
                _ => collection.clone(),
            };
            lore.push(Candidate::new(id, biome, name));
        }
    }

    // Completing a quest sets a flag under its journal id. A few quests share a name with a short
    // follow-up; they're grouped as main quests when either one is. Survivor and Flame quests
    // have no biome.
    let quest_list = list(journal, &["quests"]);
    let quest_name = |q: &Value| texts.by_id(num(q, &["name", "value"]));
    let main_quests: HashSet<String> =
        quest_list.iter().filter(|q| q["isMainQuest"].as_bool() == Some(true)).filter_map(quest_name).collect();
    let quests: Vec<Candidate> = quest_list
        .iter()
        .filter_map(|q| {
            let name = quest_name(q)?;
            let group = if main_quests.contains(&name) { "Main quests" } else { "Side quests" };
            let source = text(q, &["source"]).to_lowercase();
            let biome = TEMPLATE_BIOMES.iter().find(|(k, _)| source.contains(k)).map_or("", |(_, b)| b);
            Some(Candidate { group: group.into(), ..Candidate::new(num(q, &["entryId", "value"]) as u32, biome, name) })
        })
        .collect();

    // Named map locations, set when a player comes in range. Shrines, sanctums and obelisks have
    // their own kinds, and Shroud Root labels duplicate the roots.
    let map_label = Regex::new(r"(?i)^8kMapLabel_").unwrap();
    let not_a_location = Regex::new(r"(?i)FlameShrine|FlameTemple|ancient_obelisk|FogWellPlant|noUI|placeholder").unwrap();
    let locations: Vec<Candidate> = entities
        .iter()
        .filter(|e| map_label.is_match(&e.template) && !e.flags.is_empty() && !not_a_location.is_match(&e.template))
        .filter_map(|e| Some(Candidate::new(e.flags[0], e.biome.clone(), e.label.clone()?)))
        .collect();

    // The journal's item collections. Biome sets are named after their biome, and clothes
    // categories carry it in the category name.
    let clothes = Regex::new(r"^Clothes - (.+)$").unwrap();
    let mut collectibles = Vec::new();
    for category in list(journal, &["itemSetCategories"]) {
        let category_name = texts.by_id(num(category, &["categoryName", "value"])).unwrap_or_default();
        let clothes_biome = clothes.captures(&category_name).map(|c| c[1].to_string());
        for set in list(category, &["entries"]) {
            let set_name = texts.by_id(num(set, &["setName", "value"])).unwrap_or_default();
            let biome_set = is_biome(&set_name);
            let biome = if biome_set {
                set_name.clone()
            } else {
                clothes_biome.clone().filter(|b| is_biome(b)).unwrap_or_else(|| OTHER.into())
            };
            let group = if biome_set {
                category_name.clone()
            } else if clothes_biome.is_some() {
                format!("Clothes: {set_name}")
            } else {
                format!("{category_name}: {set_name}")
            };
            for entry in list(set, &["entries"]) {
                let query = at(entry, &["completionKnowledgeQuery"]);
                let kind = text(query, &["type"]);
                if kind != "SimpleFlag" && kind != "SimpleBool" {
                    continue;
                }
                let item = items.get(&(num(entry, &["itemId", "value"]) as u32));
                let hint = list(entry, &["hints"]).first().and_then(|h| texts.by_id(num(h, &["objective", "value"])));
                let Some(name) = item.and_then(|i| i.name.clone()).or(hint) else { continue };
                collectibles.push(Candidate {
                    id: num(query, &["knowledgeOrQueryId", "value"]) as u32,
                    biome: biome.clone(),
                    name,
                    group: group.clone(),
                    bit: (kind == "SimpleFlag").then(|| num(query, &["compareValue"]) as u32),
                    icon: icon_for(item.and_then(|i| i.object_id)),
                });
            }
        }
    }

    let places = |list: Vec<Place>, label: &str| -> Vec<Candidate> {
        numbered(list, label).into_iter().map(|(id, biome, name)| Candidate::new(id, biome, name)).collect()
    };
    let mut markers: Vec<MarkerOut> = Vec::new();
    let mut add_markers = |kind: &'static str, list: Vec<Candidate>, scope: Option<&'static str>| {
        let mut seen = HashSet::new();
        for m in list {
            if m.id == 0 || !seen.insert(m.id) {
                continue;
            }
            markers.push(MarkerOut {
                id: m.id,
                kind,
                biome: m.biome,
                name: m.name,
                scope: scope.unwrap_or_else(|| scope_of(m.id)),
                group: m.group,
                bit: m.bit.filter(|&b| b != 0),
                icon: m.icon,
            });
        }
    };
    add_markers("survivor", survivors, Some("world"));
    add_markers("shrine", places(placed(r"^8kMapLabel_general_FlameShrine"), "Flame Shrine"), None);
    add_markers("sanctum", places(placed(r"(?i)^8kMapLabel_[a-z]+_FlameTemple_"), "Flame Sanctum"), None);
    add_markers("spire", spires, None);
    add_markers("obelisk", places(placed(r"^prop_ancient_obelisk_"), "Ancient Obelisk"), None);
    add_markers("lore", lore, None);
    add_markers("location", locations, None);
    add_markers("collectible", collectibles, None);
    add_markers("quest", quests, None);

    let mut counts: BTreeMap<String, BTreeMap<String, usize>> = BTreeMap::new();
    for (kind, biome) in rewards.iter().map(|r| (r.kind, &r.biome)).chain(markers.iter().map(|m| (m.kind, &m.biome))) {
        *counts.entry(kind.into()).or_default().entry(biome.clone()).or_default() += 1;
    }
    let ids = knowledge.iter().map(|k| k.0).chain(rewards.iter().map(|r| r.id)).chain(markers.iter().map(|m| m.id)).collect();

    let catalog = CatalogOut {
        source: SOURCE,
        game_data: format!("Enshrouded Steam build {game_build}"),
        game_build: game_build.into(),
        format: ember_save::catalog::FORMAT,
        knowledge,
        rewards,
        markers,
    };
    let mut used_icons: Vec<String> = used_icons.into_iter().collect();
    used_icons.sort();
    Ok(Built { json: serde_json::to_string(&catalog).map_err(|e| e.to_string())?, used_icons, counts, ids })
}

fn num_f(v: &Value, path: &[&str]) -> f64 {
    at(v, path).as_f64().unwrap_or(0.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn text_ids_hash_guids_in_microsoft_layout() {
        let texts = Texts::from_json(r#"{"1":"<b>Hello</b>   world "}"#).unwrap();
        assert_eq!(texts.by_id(1).as_deref(), Some("Hello world"));
        assert_eq!(texts.by_id(0), None);
        assert_eq!(texts.by_guid("not-a-guid"), None);
    }

    #[test]
    fn numbers_places_per_biome_north_to_south() {
        let place = |id, biome: &str, z| Place { id, biome: biome.into(), name: None, x: 0.0, z };
        let named = numbered(vec![place(1, "Revelwood", 5.0), place(2, "Springlands", 9.0), place(3, "Springlands", 1.0)], "Shrine");
        let names: Vec<_> = named.iter().map(|(id, _, n)| (*id, n.as_str())).collect();
        assert_eq!(names, [(3, "Shrine 1"), (2, "Shrine 2"), (1, "Shrine 1")]);
    }
}
