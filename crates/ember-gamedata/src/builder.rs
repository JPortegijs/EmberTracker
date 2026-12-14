//! Builds the catalogue JSON (see `ember_save::catalog`) from the game's resources and text table.
//!
//! Where things live:
//! - `GameKnowledgeResource`: every knowledge flag and the skill-point flags of roots and wells.
//! - `SceneResource` (main scene): `questEntities` are placed objects with their position, the flags
//!   they unlock and their `TemplateResource`, whose `name` says what the object is.
//! - `SceneEntityChunkResource` (main scene): every other placed object, as its template and a
//!   16.16 fixed-point position. Pickups and chests name a `DefaultInventoryResource` with their contents.
//! - `BiomeMapResource` (main scene): a grid of biome names; positions are fixed-point at 2^32 per metre.
//! - `ItemInfo`, `ItemKnowledgeResource` and `RecipeRegistryResource`: items and recipes.
//! - `NpcCollection`: survivors and their rescue flag. `JournalRegistryResource`: quests, lore
//!   entries (`collections`) and the journal's item sets (`itemSetCategories`).
//! - `GameKnowledgeQueryResourceDb`: the conditions quest steps are completed by, keyed by query ID.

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
    #[serde(default)]
    generate_rarity: bool,
    rarity: Option<String>,
    description: Option<String>,
    lore: Option<String>,
    acquisition_hint: Option<String>,
    item_level_range: Option<LevelRange>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LevelRange {
    min_level: u32,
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

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MapMarkerLine {
    marker_type: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DefaultInventoryLine {
    default_inventory: Option<String>,
}

struct Template {
    name: String,
    loca_tag: Option<String>,
    /// The GUID of the marker type the in-game map shows it with, if any.
    marker_type: Option<String>,
    /// The GUID of the `DefaultInventoryResource` a pickup or chest is filled from, if any.
    default_inventory: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct InventoryLine {
    #[serde(rename = "$guid")]
    guid: String,
    root_group: InventoryGroup,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct InventoryGroup {
    is_selector: bool,
    #[serde(default)]
    stacks: Vec<InventoryStack>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct InventoryStack {
    item: IdValue,
    count_min: u32,
    spawn_probability: f64,
}

#[derive(Deserialize)]
struct EntityChunkLine {
    #[serde(rename = "$guid")]
    guid: String,
    templates: Vec<String>,
    entities: Vec<ChunkEntity>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ChunkEntity {
    template_index: usize,
    transform: ChunkTransform,
}

/// Each coordinate is 16.16 fixed point, split into its low and high 16 bits.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ChunkTransform {
    position_x0: u32,
    position_x1: u32,
    position_z0: u32,
    position_z1: u32,
}

fn fixed_16_16(low: u32, high: u32) -> f32 {
    ((high << 16 | low & 0xffff) as i32) as f32 / 65536.0
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MarkerRegistry {
    map_markers: MarkerTypes,
}

#[derive(Deserialize)]
struct MarkerTypes {
    keys: Vec<MarkerTypeKey>,
    values: Vec<MarkerType>,
}

#[derive(Deserialize)]
struct MarkerTypeKey {
    value: u32,
}

#[derive(Deserialize)]
struct MarkerType {
    icon: MarkerImage,
}

#[derive(Deserialize)]
struct MarkerImage {
    image: Option<String>,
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
    /// Map marker type ID -> the GUID of its icon texture.
    marker_icons: HashMap<u32, String>,
    biome_map: Option<BiomeMap>,
    quest_entities: Option<Vec<Value>>,
    quest_items: Option<Vec<Value>>,
    /// Inventory GUID -> the items it always holds.
    inventories: HashMap<String, Vec<u32>>,
    /// The main scene's chunk entities as (index into `scene_templates`, x, z). Templates and
    /// inventories may arrive after the chunks, so entities are matched to them when building.
    scene_entities: Vec<(u32, f32, f32)>,
    scene_templates: Vec<String>,
    scene_template_index: HashMap<String, u32>,
    skill_tree: Option<Value>,
    item_knowledge: Option<Value>,
    recipes: Option<Value>,
    game_knowledge: Option<Value>,
    npcs: Option<Value>,
    journal: Option<Value>,
    /// Game knowledge queries by ID.
    queries: HashMap<u32, Value>,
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
                let component = |ty: &str| t.components.iter().find(|c| c.ty == ty).and_then(|c| c.value.as_ref()).map(|v| v.get());
                let loca_tag =
                    component("keen::ecs::LocaTagComponent").and_then(|v| serde_json::from_str::<LocaTag>(v).ok()).and_then(|l| l.loca_tag);
                let marker_type = component("keen::ecs::MapMarker")
                    .and_then(|v| serde_json::from_str::<MapMarkerLine>(v).ok())
                    .and_then(|m| m.marker_type);
                let default_inventory = component("keen::ecs::DefaultInventory")
                    .and_then(|v| serde_json::from_str::<DefaultInventoryLine>(v).ok())
                    .and_then(|d| d.default_inventory);
                self.templates.insert(t.guid, Template { name: t.name.unwrap_or_default(), loca_tag, marker_type, default_inventory });
            }
            "keen::ecs::DefaultInventoryResource" => {
                let inventory: InventoryLine = parse(ty, line)?;
                let group = inventory.root_group;
                let always = group
                    .stacks
                    .iter()
                    .filter(|s| !group.is_selector && s.spawn_probability >= 1.0 && s.count_min >= 1)
                    .map(|s| s.item.value)
                    .collect();
                self.inventories.insert(inventory.guid, always);
            }
            "keen::SceneEntityChunkResource" if line.contains(MAIN_SCENE) => {
                let chunk: EntityChunkLine = parse(ty, line)?;
                if chunk.guid == MAIN_SCENE {
                    let global: Vec<u32> = chunk
                        .templates
                        .into_iter()
                        .map(|guid| {
                            let next = self.scene_templates.len() as u32;
                            *self.scene_template_index.entry(guid.clone()).or_insert_with(|| {
                                self.scene_templates.push(guid);
                                next
                            })
                        })
                        .collect();
                    for e in chunk.entities {
                        let Some(&template) = global.get(e.template_index) else { continue };
                        let t = e.transform;
                        self.scene_entities.push((
                            template,
                            fixed_16_16(t.position_x0, t.position_x1),
                            fixed_16_16(t.position_z0, t.position_z1),
                        ));
                    }
                }
            }
            "keen::MapMarkerRegistryResource" => {
                let registry: MarkerRegistry = parse(ty, line)?;
                let types = registry.map_markers;
                self.marker_icons = types.keys.into_iter().zip(types.values).filter_map(|(k, v)| Some((k.value, v.icon.image?))).collect();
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
                    self.quest_items = scene["questItems"].as_array_mut().map(std::mem::take);
                }
            }
            "keen::ItemKnowledgeResource" => first(&mut self.item_knowledge)?,
            "keen::RecipeRegistryResource" => first(&mut self.recipes)?,
            "keen::GameKnowledgeResource" => first(&mut self.game_knowledge)?,
            "keen::NpcCollection" => first(&mut self.npcs)?,
            "keen::JournalRegistryResource" => first(&mut self.journal)?,
            "keen::GameKnowledgeQueryResourceDb" if self.queries.is_empty() => {
                let mut db: Value = parse(ty, line)?;
                let queries = db["queries"].as_array_mut().map(std::mem::take).unwrap_or_default();
                self.queries = queries.into_iter().map(|q| (num(&q, &["queryId", "id", "value"]) as u32, q)).collect();
            }
            "keen::SkillTreeResource" => first(&mut self.skill_tree)?,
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
        self.by_id(guid_id(guid)? as u64)
    }
}

/// FNV-1a over a GUID's bytes in Microsoft layout: how text IDs and map marker type IDs are
/// derived from GUIDs.
fn guid_id(guid: &str) -> Option<u32> {
    let hex: String = guid.chars().filter(|c| *c != '-').collect();
    if hex.len() != 32 {
        return None;
    }
    let b: Vec<u8> = (0..16).map(|i| u8::from_str_radix(&hex[i * 2..i * 2 + 2], 16)).collect::<Result<_, _>>().ok()?;
    let ordered = [b[3], b[2], b[1], b[0], b[5], b[4], b[7], b[6]].into_iter().chain(b[8..].iter().copied());
    Some(ordered.fold(0x811c_9dc5u32, |x, v| (x ^ v as u32).wrapping_mul(0x0100_0193)))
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

/// A position in whole metres; `[x, z]`, with x growing eastwards and z northwards.
type Pos = [i32; 2];

fn pos(x: f64, z: f64) -> Pos {
    [x.round() as i32, z.round() as i32]
}

#[derive(Serialize)]
struct RewardOut {
    id: u32,
    kind: &'static str,
    biome: String,
    name: String,
    pos: Pos,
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
    #[serde(skip_serializing_if = "Option::is_none")]
    pos: Option<Pos>,
    #[serde(skip_serializing_if = "String::is_empty")]
    text: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    steps: Vec<String>,
    #[serde(skip_serializing_if = "String::is_empty")]
    source: String,
    #[serde(skip_serializing_if = "is_zero")]
    level: u32,
    #[serde(skip_serializing_if = "is_zero")]
    item: u32,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    objective: Vec<[u32; 2]>,
}

fn is_zero(n: &u32) -> bool {
    *n == 0
}

#[derive(Serialize)]
struct ItemOut {
    id: u32,
    #[serde(skip_serializing_if = "String::is_empty")]
    rarity: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    description: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    lore: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    hint: String,
    #[serde(skip_serializing_if = "is_zero")]
    level: u32,
    #[serde(skip_serializing_if = "String::is_empty")]
    biome: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    places: Vec<Pos>,
}

#[derive(Serialize)]
struct RecipeOut {
    id: u32,
    #[serde(skip_serializing_if = "String::is_empty")]
    station: String,
    inputs: Vec<(u32, u32)>,
    count: u32,
}

#[derive(Serialize)]
struct SkillOut {
    id: u32,
    name: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    description: String,
    max: u32,
}

/// The biome grid as runs over its rows: biome number (1-based in exploration order, 0 for
/// none) and run length, repeated.
#[derive(Serialize)]
struct MapOut {
    size: usize,
    scale: f64,
    runs: Vec<u32>,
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
    items: Vec<ItemOut>,
    recipes: Vec<RecipeOut>,
    skills: Vec<SkillOut>,
    map: MapOut,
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
    /// The icon the in-game map shows it with; empty when it has none or it wasn't exported.
    map_icon: String,
    x: f64,
    z: f64,
    biome: String,
    flags: Vec<u32>,
}

/// A place before it's named: unnamed places get "<label> near <landmark>".
struct Place {
    id: u32,
    biome: String,
    name: Option<String>,
    x: f64,
    z: f64,
}

/// A map location whose name no other location shares, so it can tell other places apart.
struct Landmark {
    name: String,
    biome: String,
    x: f64,
    z: f64,
}

/// The closest landmark in the same biome.
fn nearest<'a>(landmarks: &'a [Landmark], biome: &str, x: f64, z: f64) -> Option<&'a str> {
    let distance = |l: &Landmark| (l.x - x).powi(2) + (l.z - z).powi(2);
    landmarks.iter().filter(|l| l.biome == biome).min_by(|a, b| distance(a).total_cmp(&distance(b))).map(|l| l.name.as_str())
}

/// Names places after their nearest landmark, in order within a biome from south to north, then
/// west to east. Places in a biome without landmarks are numbered instead.
fn named(mut places: Vec<Place>, label: &str, landmarks: &[Landmark]) -> Vec<Named> {
    places.sort_by(|a, b| biome_rank(&a.biome).cmp(&biome_rank(&b.biome)).then(a.z.total_cmp(&b.z)).then(a.x.total_cmp(&b.x)));
    let mut counters: HashMap<String, usize> = HashMap::new();
    let places = places
        .into_iter()
        .map(|p| {
            let name = p.name.unwrap_or_else(|| match nearest(landmarks, &p.biome, p.x, p.z) {
                Some(landmark) => format!("{label} near {landmark}"),
                None => {
                    let n = counters.entry(p.biome.clone()).or_default();
                    *n += 1;
                    format!("{label} {n}")
                }
            });
            Named { id: p.id, biome: p.biome, name, pos: pos(p.x, p.z) }
        })
        .collect();
    disambiguated(places)
}

/// A place with its final name.
struct Named {
    id: u32,
    biome: String,
    name: String,
    pos: Pos,
}

/// Adds " (1)", " (2)", … to names that repeat within a biome, in the order given.
fn disambiguated(places: Vec<Named>) -> Vec<Named> {
    let mut totals: HashMap<(String, String), usize> = HashMap::new();
    for p in &places {
        *totals.entry((p.biome.clone(), p.name.clone())).or_default() += 1;
    }
    let mut seen: HashMap<(String, String), usize> = HashMap::new();
    places
        .into_iter()
        .map(|p| {
            let key = (p.biome.clone(), p.name.clone());
            if totals[&key] == 1 {
                return p;
            }
            let n = seen.entry(key).or_default();
            *n += 1;
            Named { name: format!("{} ({n})", p.name), ..p }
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
    pos: Option<Pos>,
    text: String,
    steps: Vec<String>,
    source: String,
    level: u32,
    item: u32,
    objective: Vec<[u32; 2]>,
}

impl Candidate {
    fn new(id: u32, biome: impl Into<String>, name: impl Into<String>) -> Self {
        Candidate {
            id,
            biome: biome.into(),
            name: name.into(),
            group: String::new(),
            bit: None,
            icon: String::new(),
            pos: None,
            text: String::new(),
            steps: Vec::new(),
            source: String::new(),
            level: 0,
            item: 0,
            objective: Vec::new(),
        }
    }

    fn at(self, pos: Option<Pos>) -> Self {
        Candidate { pos, ..self }
    }
}

impl From<Named> for Candidate {
    fn from(p: Named) -> Self {
        Candidate::new(p.id, p.biome, p.name).at(Some(p.pos))
    }
}

/// The flags, as `[id, bits]`, that show a quest's goal was reached even when the quest was never given, so its own
/// flag was never set: its last step's completion condition without the flags that start the quest. Empty unless that
/// condition is all flags, as some read world state or count things.
fn quest_objective(steps: &[Value], queries: &HashMap<u32, Value>) -> Vec<[u32; 2]> {
    let id = |r: &Value| num(r, &["knowledgeOrQueryId", "value"]) as u32;
    let started: HashSet<u32> =
        steps.iter().map(|s| &s["knowledgeRequirement"]).filter(|r| text(r, &["type"]) == "SimpleBool").map(id).collect();
    let Some(done) = steps.last().map(|s| &s["completionRequirement"]) else { return Vec::new() };
    let requirements: Vec<&Value> = if text(done, &["type"]) == "Extern" {
        let Some(query) = queries.get(&id(done)) else { return Vec::new() };
        let actions = list(query, &["actions"]);
        let plain = text(query, &["type"]) == "AND"
            && query["invertResult"] == false
            && num(done, &["compareValue"]) == 0
            && actions.iter().all(|a| text(a, &["type"]) == "Knowledge" && a["invertResult"] == false);
        if !plain {
            return Vec::new();
        }
        actions.iter().map(|a| &a["query"]).collect()
    } else {
        vec![done]
    };
    let mut objective = Vec::new();
    for r in requirements.into_iter().filter(|r| !started.contains(&id(r))) {
        let bits = num(r, &["compareValue"]) as u32;
        if text(r, &["compareOperator"]) != "Equals" || !matches!(text(r, &["type"]), "SimpleBool" | "SimpleFlag") || bits == 0 {
            return Vec::new();
        }
        objective.push([id(r), bits]);
    }
    objective
}

/// "CryptKeeper" -> "Crypt Keeper"; region quest sources become their biome.
fn source_name(source: &str) -> String {
    let lower = source.to_lowercase();
    if let Some((_, biome)) = TEMPLATE_BIOMES.iter().find(|(k, _)| lower.contains(k)) {
        return biome.to_string();
    }
    if source == "None" {
        return String::new();
    }
    let mut out = String::new();
    for (i, c) in source.char_indices() {
        if i > 0 && c.is_uppercase() {
            out.push(' ');
        }
        out.push(c);
    }
    out
}

/// Encodes a grid row by row as (value, run length) pairs.
fn runs(cells: impl Iterator<Item = u32>) -> Vec<u32> {
    let mut out: Vec<u32> = Vec::new();
    for v in cells {
        match out.len() {
            n if n >= 2 && out[n - 2] == v => out[n - 1] += 1,
            _ => out.extend([v, 1]),
        }
    }
    out
}

fn missing(what: &str) -> String {
    format!("the game data has no {what}")
}

/// `icons` holds the keys of exported icons: an item's objectId or a marker icon's texture GUID, as lowercase hex without dashes.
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
        info: &'a ItemInfo,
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
                info: i,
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
    let recipe_list = list(res.recipes.as_ref().ok_or_else(|| missing("recipes"))?, &["recipes"]);
    for r in recipe_list {
        let output = list(r, &["output"]).first().map_or(0, |o| num(o, &["item", "value"]));
        add_knowledge(num(r, &["recipeId", "value"]), "r", output, &mut icon_for);
    }
    knowledge.sort_by_key(|k| k.0);

    // Survivors bring a crafting station; recipes name the station they're made at.
    let npc_list = list(res.npcs.as_ref().ok_or_else(|| missing("survivors"))?, &["npcs"]);
    let stations: HashMap<u64, String> = npc_list
        .iter()
        .filter_map(|n| Some((num(n, &["workshopId", "value"]), texts.by_id(num(n, &["workshopLabel", "value"]))?)))
        .filter(|(id, _)| *id != 0)
        .collect();
    let recipe_ids: HashSet<u32> = knowledge.iter().filter(|k| k.1 == "r").map(|k| k.0).collect();
    let mut recipes: Vec<RecipeOut> = recipe_list
        .iter()
        .filter(|r| recipe_ids.contains(&(num(r, &["recipeId", "value"]) as u32)))
        .map(|r| RecipeOut {
            id: num(r, &["recipeId", "value"]) as u32,
            station: stations.get(&num(r, &["workshopId", "value"])).cloned().unwrap_or_default(),
            inputs: list(r, &["input"])
                .iter()
                .map(|i| (num(i, &["itemStack", "item", "value"]) as u32, num(i, &["itemStack", "count"]) as u32))
                .filter(|(item, count)| *item != 0 && *count > 0)
                .collect(),
            count: list(r, &["output"]).first().map_or(1, |o| num(o, &["count"]) as u32),
        })
        .collect();
    recipes.sort_by_key(|r| r.id);
    recipes.dedup_by_key(|r| r.id);

    // Placed objects.
    let gk = res.game_knowledge.as_ref().ok_or_else(|| missing("knowledge flags"))?;
    let flag_set =
        |key: &str| -> HashSet<u32> { list(gk, &[key, "values"]).iter().map(|v| num(v, &["id", "id", "value"]) as u32).collect() };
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
            let (x, z) =
                (num_f(e, &["transform", "position", "x"]) / 2f64.powi(32), num_f(e, &["transform", "position", "z"]) / 2f64.powi(32));
            let flags = list(e, &["unlockOperations"])
                .iter()
                .map(|o| {
                    let id = at(o, &["unlockOperation", "knowledgeId"]);
                    if id.get("id").is_some() {
                        num(id, &["id", "value"])
                    } else {
                        num(id, &["value"])
                    }
                })
                .filter(|&id| id != 0)
                .map(|id| id as u32)
                .collect();
            let marker_icon = template.and_then(|t| t.marker_type.as_deref()).and_then(guid_id).and_then(|id| res.marker_icons.get(&id));
            Entity {
                template: template.map(|t| t.name.clone()).unwrap_or_default(),
                label: template.and_then(|t| t.loca_tag.as_deref()).and_then(|g| texts.by_guid(g)),
                map_icon: marker_icon.map(|g| icon_for(Some(g))).unwrap_or_default(),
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
    // A place's map icon comes from the object that sets its flag, or else from the nearest object
    // with an icon close by: an obelisk's prop sets the flag, but its map label carries the icon.
    let marked: Vec<&Entity> = entities.iter().filter(|e| !e.map_icon.is_empty()).collect();
    let mut flag_icons: HashMap<u32, &str> = HashMap::new();
    for e in &marked {
        for &id in &e.flags {
            flag_icons.entry(id).or_insert(&e.map_icon);
        }
    }
    let map_icon = |id: u32, at: Option<Pos>| -> String {
        const NEARBY: f64 = 40.0;
        let near = || {
            let [x, z] = at.map(|[x, z]| [x as f64, z as f64])?;
            marked
                .iter()
                .map(|e| (e, (e.x - x).hypot(e.z - z)))
                .filter(|(_, d)| *d <= NEARBY)
                .min_by(|a, b| a.1.total_cmp(&b.1))
                .map(|(e, _)| e.map_icon.as_str())
        };
        flag_icons.get(&id).copied().or_else(near).unwrap_or_default().to_string()
    };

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

    // Named map locations, set when a player comes in range. Shrines, sanctums and obelisks have
    // their own kinds, and Shroud Root and Elixir Well labels duplicate the roots and wells.
    // Locations that share a name, such as cave passages, are told apart by the nearest
    // landmark: a location whose name is unique.
    let map_label = Regex::new(r"(?i)^8kMapLabel_").unwrap();
    let not_a_location = Regex::new(r"(?i)FlameShrine|FlameTemple|ancient_obelisk|FogWellPlant|ElixirWell|noUI|placeholder").unwrap();
    let labelled: Vec<(&Entity, &str)> = entities
        .iter()
        .filter(|e| map_label.is_match(&e.template) && !e.flags.is_empty() && !not_a_location.is_match(&e.template))
        .filter_map(|e| Some((e, e.label.as_deref()?)))
        .collect();
    let mut uses: HashMap<&str, usize> = HashMap::new();
    for (_, name) in &labelled {
        *uses.entry(name).or_default() += 1;
    }
    let landmarks: Vec<Landmark> = labelled
        .iter()
        .filter(|(_, name)| uses[name] == 1)
        .map(|(e, name)| Landmark { name: name.to_string(), biome: e.biome.clone(), x: e.x, z: e.z })
        .collect();
    let locations: Vec<Candidate> = disambiguated(
        labelled
            .iter()
            .map(|(e, name)| {
                let name = match nearest(&landmarks, &e.biome, e.x, e.z) {
                    Some(landmark) if uses[name] > 1 => format!("{name} near {landmark}"),
                    _ => name.to_string(),
                };
                Named { id: e.flags[0], biome: e.biome.clone(), name, pos: pos(e.x, e.z) }
            })
            .collect(),
    )
    .into_iter()
    .map(Candidate::from)
    .collect();

    // Wells and roots are the same plant object; the skill point amount tells them apart.
    let tutorial = Regex::new(r"(?i)nonmodalhint").unwrap();
    let (mut wells, mut roots) = (Vec::new(), Vec::new());
    for s in list(gk, &["skillPoints"]) {
        let id = num(s, &["knowledgeId", "id", "value"]) as u32;
        let e = entity_by_flag.get(&id).ok_or_else(|| format!("skill point flag {id} isn't placed in the world"))?;
        let well = num(s, &["amount"]) == 3;
        let name = (well && tutorial.is_match(&e.template)).then(|| "Elixir Well (tutorial)".to_string());
        let place = Place { id, biome: e.biome.clone(), name, x: e.x, z: e.z };
        if well {
            wells.push(place)
        } else {
            roots.push(place)
        }
    }
    let reward = |kind: &'static str| move |p: Named| RewardOut { id: p.id, kind, biome: p.biome, name: p.name, pos: p.pos };
    let mut rewards: Vec<RewardOut> = named(wells, "Elixir Well", &landmarks)
        .into_iter()
        .map(reward("well"))
        .chain(named(roots, "Shroud Root", &landmarks).into_iter().map(reward("root")))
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
            let top =
                e.flags.iter().copied().rfind(|id| character_flags.contains(id) && !world_flags.contains(id) && !label_flags.contains(id));
            let name = SPIRE_NAMES
                .iter()
                .find(|(k, _)| e.template.contains(k))
                .map_or("Ancient Spire".into(), |(_, n)| format!("Ancient Spire ({n})"));
            Candidate::new(top.or(e.flags.first().copied()).unwrap_or(0), e.biome.clone(), name).at(Some(pos(e.x, e.z)))
        })
        .collect();
    let pos_of_flag = |id: u32| entity_by_flag.get(&id).map(|e| pos(e.x, e.z));

    let survivors: Vec<Candidate> = npc_list
        .iter()
        .filter(|n| text(n, &["unlockRequirement", "type"]) == "SimpleBool")
        .filter_map(|n| {
            let name = texts.by_id(num(n, &["name", "value"]))?;
            let id = num(n, &["unlockRequirement", "knowledgeOrQueryId", "value"]) as u32;
            let station = stations.get(&num(n, &["workshopId", "value"])).cloned().unwrap_or_default();
            let c = Candidate::new(id, biome_of_flag(id).unwrap_or_else(|| OTHER.into()), name).at(pos_of_flag(id));
            Some(Candidate { source: station, icon: icon_for(n.get("itemRef").and_then(|v| v.as_str())), ..c })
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
            let body = texts.by_id(num(entry, &["text", "value"])).unwrap_or_default();
            lore.push(Candidate { text: body, source: collection.clone(), ..Candidate::new(id, biome, name).at(pos_of_flag(id)) });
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
            let steps_list = list(q, &["entries"]);
            Some(Candidate {
                group: group.into(),
                steps: steps_list.iter().filter_map(|s| texts.by_id(num(s, &["name", "value"]))).collect(),
                text: steps_list.first().and_then(|s| texts.by_id(num(s, &["text", "value"]))).unwrap_or_default(),
                source: source_name(text(q, &["source"])),
                level: steps_list.iter().map(|s| num(s, &["recommendedLevel"]) as u32).max().unwrap_or(0),
                objective: quest_objective(steps_list, &res.queries),
                ..Candidate::new(num(q, &["entryId", "value"]) as u32, biome, name)
            })
        })
        .collect();

    // The journal's item collections. Biome sets are named after their biome, and clothes
    // categories carry it in the category name.
    let clothes = Regex::new(r"^Clothes - (.+)$").unwrap();
    let mut collectibles = Vec::new();
    let mut set_biomes: HashMap<u32, String> = HashMap::new();
    for category in list(journal, &["itemSetCategories"]) {
        let category_name = texts.by_id(num(category, &["categoryName", "value"])).unwrap_or_default();
        let clothes_biome = clothes.captures(&category_name).map(|c| c[1].to_string());
        for set in list(category, &["entries"]) {
            let set_name = texts.by_id(num(set, &["setName", "value"])).unwrap_or_default();
            let biome_set = is_biome(&set_name);
            let biome =
                if biome_set { set_name.clone() } else { clothes_biome.clone().filter(|b| is_biome(b)).unwrap_or_else(|| OTHER.into()) };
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
                let item_id = num(entry, &["itemId", "value"]) as u32;
                let item = items.get(&item_id);
                let first_hint = list(entry, &["hints"]).first();
                let hint = first_hint.and_then(|h| texts.by_id(num(h, &["objective", "value"])));
                let Some(name) = item.and_then(|i| i.name.clone()).or(hint) else { continue };
                if item.is_some() && is_biome(&biome) {
                    set_biomes.entry(item_id).or_insert_with(|| biome.clone());
                }
                collectibles.push(Candidate {
                    group: group.clone(),
                    bit: (kind == "SimpleFlag").then(|| num(query, &["compareValue"]) as u32),
                    icon: icon_for(item.and_then(|i| i.object_id)),
                    text: first_hint.and_then(|h| texts.by_id(num(h, &["hintDescription", "value"]))).unwrap_or_default(),
                    item: if item.is_some() { item_id } else { 0 },
                    ..Candidate::new(num(query, &["knowledgeOrQueryId", "value"]) as u32, biome.clone(), name)
                });
            }
        }
    }

    // Items placed in the world, such as keys and unique gear, with where they lie.
    let mut placed_items: HashMap<u32, Vec<(String, Pos)>> = HashMap::new();
    for q in res.quest_items.as_deref().unwrap_or_default() {
        let (x, z) = (num_f(q, &["transform", "position", "x"]) / 2f64.powi(32), num_f(q, &["transform", "position", "z"]) / 2f64.powi(32));
        placed_items.entry(num(q, &["itemId", "value"]) as u32).or_default().push((biome_at(x, z), pos(x, z)));
    }
    // Pickups and chests that always hold an item, such as unique weapons lying in the world.
    // Enemy corpses drop rolled loot, and items found in many spots are forage or coins.
    const MAX_FIXED_SPOTS: usize = 12;
    let mut fixed_items: HashMap<u32, Vec<(f64, f64)>> = HashMap::new();
    for &(index, x, z) in &res.scene_entities {
        let Some(template) = res.templates.get(&res.scene_templates[index as usize]) else { continue };
        if template.name.starts_with("LootContainer_Enemy_") {
            continue;
        }
        let Some(contents) = template.default_inventory.as_ref().and_then(|g| res.inventories.get(g)) else { continue };
        for &item in contents {
            fixed_items.entry(item).or_default().push((x as f64, z as f64));
        }
    }
    for (item, spots) in fixed_items {
        if spots.len() <= MAX_FIXED_SPOTS {
            placed_items.entry(item).or_default().extend(spots.into_iter().map(|(x, z)| (biome_at(x, z), pos(x, z))));
        }
    }
    for c in &mut collectibles {
        if let Some(places) = placed_items.get(&c.item) {
            c.pos = places.first().map(|(_, p)| *p);
        }
    }

    let places =
        |list: Vec<Place>, label: &str| -> Vec<Candidate> { named(list, label, &landmarks).into_iter().map(Candidate::from).collect() };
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
                icon: match kind {
                    "spire" | "shrine" | "sanctum" | "obelisk" | "location" if m.icon.is_empty() => map_icon(m.id, m.pos),
                    _ => m.icon,
                },
                pos: m.pos,
                text: m.text,
                steps: m.steps,
                source: m.source,
                level: m.level,
                item: m.item,
                objective: m.objective,
            });
        }
    };
    add_markers("survivor", survivors, Some("world"));
    add_markers("shrine", places(placed(r"^8kMapLabel_general_FlameShrine"), "Flame Shrine"), None);
    add_markers("sanctum", places(placed(r"(?i)^8kMapLabel_[a-z]+_FlameTemple_"), "Flame Sanctum"), None);
    add_markers("spire", spires, None);
    // An obelisk sets the flag of the lore entry that holds its text, and takes that entry's title.
    let lore_by_id: HashMap<u32, &Candidate> = lore.iter().map(|l| (l.id, l)).collect();
    let obelisks =
        placed(r"^prop_ancient_obelisk_").into_iter().map(|p| Place { name: lore_by_id.get(&p.id).map(|l| l.name.clone()), ..p }).collect();
    let obelisks = places(obelisks, "Ancient Obelisk")
        .into_iter()
        .map(|c| Candidate { text: lore_by_id.get(&c.id).map(|l| l.text.clone()).unwrap_or_default(), ..c })
        .collect();
    add_markers("obelisk", obelisks, None);
    add_markers("lore", lore, None);
    add_markers("location", locations, None);
    add_markers("collectible", collectibles, None);
    add_markers("quest", quests, None);

    let mut counts: BTreeMap<String, BTreeMap<String, usize>> = BTreeMap::new();
    for (kind, biome) in rewards.iter().map(|r| (r.kind, &r.biome)).chain(markers.iter().map(|m| (m.kind, &m.biome))) {
        *counts.entry(kind.into()).or_default().entry(biome.clone()).or_default() += 1;
    }
    let ids = knowledge.iter().map(|k| k.0).chain(rewards.iter().map(|r| r.id)).chain(markers.iter().map(|m| m.id)).collect();

    // Details of every item the catalogue refers to. An item's biome is where it's placed in the
    // world, when that's one biome, or else the biome of the journal set that holds it.
    let mut item_ids: Vec<u32> = knowledge.iter().map(|k| k.2).chain(markers.iter().map(|m| m.item)).filter(|&id| id != 0).collect();
    item_ids.sort_unstable();
    item_ids.dedup();
    let item_out: Vec<ItemOut> = item_ids
        .into_iter()
        .filter_map(|id| {
            let info = items.get(&id)?.info;
            let text = |guid: &Option<String>| guid.as_deref().and_then(|g| texts.by_guid(g)).unwrap_or_default();
            let placed = placed_items.get(&id).map_or(&[][..], Vec::as_slice);
            let placed_biomes: HashSet<&str> = placed.iter().map(|(b, _)| b.as_str()).filter(|b| is_biome(b)).collect();
            let biome = match placed_biomes.len() {
                1 => placed_biomes.into_iter().next().unwrap_or_default().to_string(),
                _ => set_biomes.get(&id).cloned().unwrap_or_default(),
            };
            Some(ItemOut {
                id,
                rarity: if info.generate_rarity { String::new() } else { info.rarity.clone().unwrap_or_default() },
                description: text(&info.description),
                lore: text(&info.lore),
                hint: text(&info.acquisition_hint),
                level: info.item_level_range.as_ref().map_or(0, |l| l.min_level),
                biome,
                places: placed.iter().map(|(_, p)| *p).take(12).collect(),
            })
        })
        .collect();

    let skills: Vec<SkillOut> = list(res.skill_tree.as_ref().ok_or_else(|| missing("skill tree"))?, &["nodes"])
        .iter()
        .filter_map(|n| {
            Some(SkillOut {
                id: num(n, &["id", "value"]) as u32,
                name: texts.by_id(num(n, &["name", "value"]))?,
                description: texts.by_id(num(n, &["description", "value"])).unwrap_or_default(),
                max: num(n, &["maxLevel"]) as u32,
            })
        })
        .collect();

    let biome_number = |name: &str| {
        let display = BIOMES.iter().find(|(b, _)| *b == name).map(|(_, d)| *d);
        ember_save::progress::BIOMES.iter().position(|b| Some(*b) == display).map_or(0, |i| i as u32 + 1)
    };
    let map_out = MapOut { size: map.world_size.x, scale: map.map_scale, runs: runs(map.biome_map.iter().map(|b| biome_number(b))) };

    let catalog = CatalogOut {
        source: SOURCE,
        game_data: format!("Enshrouded Steam build {game_build}"),
        game_build: game_build.into(),
        format: ember_save::catalog::FORMAT,
        knowledge,
        rewards,
        markers,
        items: item_out,
        recipes,
        skills,
        map: map_out,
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

    fn place(id: u32, biome: &str, x: f64, z: f64) -> Place {
        Place { id, biome: biome.into(), name: None, x, z }
    }

    fn names(places: &[Named]) -> Vec<(u32, &str)> {
        places.iter().map(|p| (p.id, p.name.as_str())).collect()
    }

    #[test]
    fn encodes_runs_and_source_names() {
        assert_eq!(runs([1, 1, 1, 0, 2, 2].into_iter()), [1, 3, 0, 1, 2, 2]);
        assert!(runs(std::iter::empty()).is_empty());
        assert_eq!(source_name("CryptKeeper"), "Crypt Keeper");
        assert_eq!(source_name("Wetlands"), "Veilwater Basin");
        assert_eq!(source_name("None"), "");
    }

    #[test]
    fn reads_split_fixed_point_positions() {
        assert_eq!(fixed_16_16(32768, 3967), 3967.5);
        assert_eq!(fixed_16_16(0, 0xffff), -1.0);
    }

    #[test]
    fn numbers_places_per_biome_south_to_north_without_landmarks() {
        let places = named(
            vec![place(1, "Revelwood", 0.0, 5.0), place(2, "Springlands", 0.0, 9.0), place(3, "Springlands", 0.0, 1.0)],
            "Shrine",
            &[],
        );
        assert_eq!(names(&places), [(3, "Shrine 1"), (2, "Shrine 2"), (1, "Shrine 1")]);
    }

    #[test]
    fn names_places_after_the_nearest_landmark_in_their_biome() {
        let landmark = |name: &str, biome: &str, x| Landmark { name: name.into(), biome: biome.into(), x, z: 0.0 };
        let landmarks =
            [landmark("Thornhold", "Revelwood", 0.0), landmark("Mill", "Revelwood", 100.0), landmark("Brook", "Springlands", 10.0)];
        let places = named(
            vec![
                place(1, "Revelwood", 90.0, 0.0),
                place(2, "Revelwood", 5.0, 0.0),
                place(3, "Revelwood", 8.0, 1.0),
                place(4, "Blackmire", 0.0, 0.0),
            ],
            "Shrine",
            &landmarks,
        );
        assert_eq!(
            names(&places),
            [(2, "Shrine near Thornhold (1)"), (1, "Shrine near Mill"), (3, "Shrine near Thornhold (2)"), (4, "Shrine 1")]
        );
    }

    #[test]
    fn a_quests_objective_is_its_last_condition_without_the_flags_that_start_it() {
        let flag = |id: u32, kind: &str, value: u32| serde_json::json!({"knowledgeOrQueryId": {"value": id}, "type": kind, "compareOperator": "Equals", "compareValue": value});
        let action = |kind: &str, query: Value| serde_json::json!({"type": kind, "invertResult": false, "query": query});
        let step = |start: Value, done: Value| serde_json::json!({"knowledgeRequirement": start, "completionRequirement": done});
        let query = |actions: Vec<Value>| serde_json::json!({"type": "AND", "invertResult": false, "actions": actions});
        let queries = HashMap::from([
            (
                100,
                query(vec![
                    action("Knowledge", flag(1, "SimpleBool", 1)),
                    action("Knowledge", flag(10, "SimpleBool", 1)),
                    action("Knowledge", flag(20, "SimpleFlag", 2)),
                ]),
            ),
            (101, query(vec![action("Knowledge", flag(1, "SimpleBool", 1)), action("Query", flag(5, "Extern", 0))])),
            (102, query(vec![action("Knowledge", flag(1, "SimpleBool", 1))])),
        ]);
        let objective = |done: Value| quest_objective(&[step(flag(1, "SimpleBool", 1), done)], &queries);

        assert_eq!(objective(flag(100, "Extern", 0)), [[10, 1], [20, 2]]);
        assert_eq!(objective(flag(30, "SimpleBool", 1)), [[30, 1]]);
        assert!(objective(flag(101, "Extern", 0)).is_empty(), "a condition that isn't all flags");
        assert!(objective(flag(102, "Extern", 0)).is_empty(), "only the flag that starts the quest");
        assert!(objective(flag(999, "Extern", 0)).is_empty(), "an unknown query");
        assert!(quest_objective(&[], &queries).is_empty());
    }
}
