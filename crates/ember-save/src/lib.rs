//! Read-only parser for Enshrouded 1.0 saves. Nothing in this crate writes files.

pub mod catalog;
pub mod character;
pub mod container;
pub mod detail;
pub mod map;
pub mod progress;
pub mod voxels;
pub mod world;

use std::collections::{BTreeMap, HashMap};
use std::fmt;
use std::io::{Read, Seek};

use serde::Serialize;

use container::{Container, Format};
use progress::{Biome, Category, Overall};

#[derive(Debug)]
pub enum SaveError {
    TooSmall,
    NotASave,
    LegacyFormat,
    WrongKind(String),
    Layout(String),
    Decompress(String),
    Io(std::io::Error),
}

impl fmt::Display for SaveError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            SaveError::TooSmall => write!(f, "The file is too small to be an Enshrouded save."),
            SaveError::NotASave => write!(f, "This isn't an Enshrouded 1.0 save (no SV2C header)."),
            SaveError::LegacyFormat => write!(f, "This is a pre-1.0 (early access) save, which EmberTracker doesn't read."),
            SaveError::WrongKind(m) => write!(f, "{m}"),
            SaveError::Layout(m) => write!(f, "Unrecognised save layout: {m}."),
            SaveError::Decompress(m) => write!(f, "Couldn't decompress section {m}."),
            SaveError::Io(e) => write!(f, "Couldn't read the file: {e}."),
        }
    }
}

impl std::error::Error for SaveError {}

impl From<std::io::Error> for SaveError {
    fn from(e: std::io::Error) -> Self {
        SaveError::Io(e)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum SaveKind {
    Character,
    World,
    /// `global.ksd`: account-wide settings, no progress.
    Global,
    Legacy,
    Unknown,
}

fn kind_from_names<S: AsRef<str>>(names: &[S]) -> SaveKind {
    let has = |n: &str| names.iter().any(|s| s.as_ref() == n);
    if has("character_data") || has("player_character") {
        SaveKind::Character
    } else if has("user_data") {
        SaveKind::Global
    } else {
        SaveKind::World
    }
}

/// Identifies a save from its header and section table only.
pub fn identify<R: Read + Seek>(r: &mut R) -> SaveKind {
    let mut magic = [0u8; 4];
    if r.read_exact(&mut magic).is_err() {
        return SaveKind::Unknown;
    }
    match container::sniff(&magic) {
        Format::LegacyKsc1 => SaveKind::Legacy,
        Format::Unknown => SaveKind::Unknown,
        Format::Sv2c => match container::read_section_names(r) {
            Ok(names) => kind_from_names(&names),
            Err(_) => SaveKind::Unknown,
        },
    }
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CharacterSummary {
    pub name: Option<String>,
    pub level: Option<u32>,
    pub xp: Option<u32>,
    pub skill_nodes: Option<u32>,
    pub skill_ranks: Option<u32>,
    /// Learned skills the catalogue knows, by name; nodes sharing a name are added together.
    pub skills: Vec<SkillRank>,
    pub knowledge_entries: Option<u32>,
    pub revision: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillRank {
    pub name: String,
    pub description: String,
    pub rank: u32,
    pub max: u32,
}

fn learned_skills(skills: &[(u32, u8)]) -> Vec<SkillRank> {
    let cat = catalog::catalog();
    let mut out: Vec<SkillRank> = Vec::new();
    for (skill, rank) in skills.iter().filter(|(_, r)| *r > 0).filter_map(|&(id, r)| Some((cat.skill(id)?, r as u32))) {
        let max = skill.max.max(1);
        match out.iter_mut().find(|s| s.name == skill.name) {
            Some(s) => {
                s.rank += rank;
                s.max += max;
            }
            None => out.push(SkillRank { name: skill.name.clone(), description: skill.description.clone(), rank, max }),
        }
    }
    out
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SectionGroup {
    pub name: String,
    pub count: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldSummary {
    pub name: Option<String>,
    /// Base sections: one per base, each claimed with a Flame Altar.
    pub bases: u32,
    /// The altars of the bases that could be read, in section order.
    pub altars: Vec<world::Altar>,
    /// When the world was last saved, in unix seconds.
    pub saved_at: Option<u64>,
    pub revision: u32,
    pub section_count: u32,
    pub sections: Vec<SectionGroup>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogueInfo {
    pub source: String,
    pub game_data: String,
    pub entries: u32,
    /// Metres per map cell (see [`map::north_up`]); 0 when the catalogue has no map.
    pub map_scale: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub character: CharacterSummary,
    pub world: Option<WorldSummary>,
    pub categories: Vec<Category>,
    pub biomes: Vec<Biome>,
    pub overall: Overall,
    pub warnings: Vec<String>,
    pub catalogue: CatalogueInfo,
}

fn checksum_warnings(c: &Container, label: &str, warnings: &mut Vec<String>) {
    let bad: Vec<&str> = c.sections.iter().filter(|s| !s.hash_ok).map(|s| s.name.as_str()).collect();
    if !bad.is_empty() {
        warnings.push(format!(
            "The {label} save has {} section(s) with a checksum mismatch ({}). The game may have been writing the file; try again after it finishes saving.",
            bad.len(),
            bad.iter().take(5).copied().collect::<Vec<_>>().join(", ")
        ));
    }
}

/// Name and level only, for listing saves.
pub fn character_brief(bytes: &[u8]) -> Result<CharacterSummary, SaveError> {
    let c = Container::parse(bytes)?;
    let mut s = CharacterSummary { revision: c.revision, ..Default::default() };
    if let Some(d) = c.read_named("character_data")? {
        s.name = character::character_name(&d).ok();
    }
    if let Some(d) = c.read_named("player_character")? {
        s.level = character::player_stats(&d).ok().map(|p| p.level);
    }
    Ok(s)
}

/// The world's name only, for listing saves.
pub fn world_brief(bytes: &[u8]) -> Result<Option<String>, SaveError> {
    let w = Container::parse(bytes)?;
    Ok(w.read_named("world_metadata")?.and_then(|d| world::world_name(&d).ok()))
}

/// The flags a report was built from, for [`detail::detail`] and [`map::north_up`].
#[derive(Debug, Clone, Default)]
pub struct Flags {
    /// None when the character's knowledge couldn't be read.
    pub character: Option<HashMap<u32, u32>>,
    /// None without a readable world save.
    pub world: Option<HashMap<u32, u32>>,
    /// The fog-of-war grid (see [`character::fog_cells`]).
    pub fog: Option<Vec<u8>>,
}

pub struct Analysis {
    pub report: Report,
    pub flags: Flags,
}

pub fn analyse(character_bytes: &[u8], world_bytes: Option<&[u8]>) -> Result<Report, SaveError> {
    analyse_with_flags(character_bytes, world_bytes).map(|a| a.report)
}

pub fn analyse_with_flags(character_bytes: &[u8], world_bytes: Option<&[u8]>) -> Result<Analysis, SaveError> {
    let c = Container::parse(character_bytes)?;
    if kind_from_names(&c.sections.iter().map(|s| s.name.as_str()).collect::<Vec<_>>()) != SaveKind::Character {
        return Err(SaveError::WrongKind("The selected character file isn't a character save.".into()));
    }
    let mut warnings = Vec::new();
    checksum_warnings(&c, "character", &mut warnings);
    let mut summary = CharacterSummary { revision: c.revision, ..Default::default() };

    match c.read_named("character_data")?.map(|d| character::character_name(&d)) {
        Some(Ok(name)) => summary.name = Some(name),
        Some(Err(e)) => warnings.push(format!("Character name: {e}")),
        None => {}
    }
    match c.read_named("player_character")?.map(|d| character::player_stats(&d)) {
        Some(Ok(p)) => {
            summary.level = Some(p.level);
            summary.xp = Some(p.xp);
            summary.skill_nodes = Some(p.skills.iter().filter(|(_, r)| *r > 0).count() as u32);
            summary.skill_ranks = Some(p.skills.iter().map(|(_, r)| *r as u32).sum());
            summary.skills = learned_skills(&p.skills);
        }
        Some(Err(e)) => warnings.push(format!("Level and skills: {e}")),
        None => warnings.push("This save has no player_character section.".into()),
    }
    let knowledge: Option<HashMap<u32, u32>> = match c.read_named("player_knowledge")?.map(|d| character::knowledge(&d)) {
        Some(Ok(k)) => Some(k),
        Some(Err(e)) => {
            warnings.push(format!("Knowledge: {e}"));
            None
        }
        None => Some(HashMap::new()),
    };
    summary.knowledge_entries = knowledge.as_ref().map(|k| k.len() as u32);
    let fog_section = c.read_named("fogofwar")?;
    let fog = fog_section.as_deref().and_then(character::fog_revealed);
    let fog_cells = fog_section.as_deref().and_then(character::fog_cells).map(<[u8]>::to_vec);

    let mut world_knowledge = None;
    let world = match world_bytes.map(Container::parse) {
        None => None,
        Some(Err(e)) => {
            warnings.push(format!("World save: {e}"));
            None
        }
        Some(Ok(w)) => {
            checksum_warnings(&w, "world", &mut warnings);
            let names: Vec<&str> = w.sections.iter().map(|s| s.name.as_str()).collect();
            if kind_from_names(&names) != SaveKind::World {
                warnings.push("The selected world file isn't a world save.".into());
            }
            match w.read_named("world_knowledge").map(|d| d.map(|d| character::knowledge(&d))) {
                Ok(Some(Ok(k))) => world_knowledge = Some(k),
                Ok(Some(Err(e))) => warnings.push(format!("World knowledge: {e}")),
                Ok(None) => {}
                Err(e) => warnings.push(format!("World knowledge: {e}")),
            }
            let (name, saved_at) = match w.read_named("world_metadata") {
                Ok(Some(d)) => {
                    let name = world::world_name(&d).map_err(|e| warnings.push(format!("World name: {e}"))).ok();
                    (name, world::saved_at(&d).ok())
                }
                Ok(None) => (None, None),
                Err(e) => {
                    warnings.push(format!("World name: {e}"));
                    (None, None)
                }
            };
            let bases = names.iter().filter(|n| world::is_base(n)).count() as u32;
            // Altar names are optional extras: a section that can't be read just leaves them unnamed.
            let custom = w.read_named("custom_strings").ok().flatten().and_then(|d| world::custom_strings(&d).ok()).unwrap_or_default();
            let entities: Vec<Vec<u8>> = if custom.is_empty() {
                Vec::new()
            } else {
                names.iter().filter(|n| n.starts_with("entity_chunk")).filter_map(|n| w.read_named(n).ok().flatten()).collect()
            };
            let mut altars = Vec::new();
            for name in names.iter().filter(|n| world::is_base(n)) {
                let d = match w.read_named(name) {
                    Ok(Some(d)) => d,
                    Ok(None) => continue,
                    Err(e) => {
                        warnings.push(format!("Altar of {name}: {e}"));
                        continue;
                    }
                };
                match world::altar(name, &d) {
                    Ok(mut a) => {
                        a.name = world::base_guid(&d)
                            .and_then(|g| entities.iter().find_map(|e| world::altar_name_id(e, g)))
                            .and_then(|id| custom.get(&id).cloned());
                        match voxels::built_cells(&d) {
                            Ok(cells) => a.built = cells,
                            Err(e) => warnings.push(format!("Buildings of {name}: {e}")),
                        }
                        altars.push(a);
                    }
                    Err(e) => warnings.push(format!("Altar of {name}: {e}")),
                }
            }
            let mut groups: BTreeMap<String, u32> = BTreeMap::new();
            for name in names {
                *groups.entry(section_family(name)).or_default() += 1;
            }
            Some(WorldSummary {
                name,
                bases,
                altars,
                saved_at,
                revision: w.revision,
                section_count: w.sections.len() as u32,
                sections: groups.into_iter().map(|(name, count)| SectionGroup { name, count }).collect(),
            })
        }
    };

    let categories = progress::categories(knowledge.as_ref(), world_knowledge.as_ref(), fog);
    let cat = catalog::catalog();
    let report = Report {
        character: summary,
        world,
        overall: progress::overall(&categories),
        categories,
        biomes: progress::biomes(knowledge.as_ref(), world_knowledge.as_ref(), fog_cells.as_deref()),
        warnings,
        catalogue: CatalogueInfo {
            source: cat.source.clone(),
            game_data: cat.game_data.clone(),
            entries: cat.knowledge.len() as u32,
            map_scale: if cat.biome_grid().is_empty() { 0.0 } else { cat.map.scale },
        },
    };
    Ok(Analysis { report, flags: Flags { character: knowledge, world: world_knowledge, fog: fog_cells } })
}

/// Groups numbered sections ("chunk_12", "chunk_13") under one name.
fn section_family(name: &str) -> String {
    name.trim_end_matches(|c: char| c.is_ascii_digit() || c == '_' || c == '-').to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use character::testutil as ct;
    use container::testutil::build_sv2c;

    fn character_save() -> Vec<u8> {
        let cat = catalog::catalog();
        let well = cat.rewards.iter().find(|r| r.kind == catalog::RewardKind::Well).unwrap();
        let skill = cat.skills[0].id;
        build_sv2c(&[
            ("character_data", &ct::character_data("Ashwalker"), true),
            ("player_character", &ct::player_character(38, 31, 9000, &[(skill, 2), (6, 1)]), true),
            ("player_knowledge", &ct::knowledge(&[(well.id, 1)]), true),
        ])
    }

    #[test]
    fn analyses_a_character_and_world_pair() {
        let cat = catalog::catalog();
        let survivor = cat.markers.iter().find(|m| m.kind == catalog::MarkerKind::Survivor).unwrap();
        let world = build_sv2c(&[
            ("world_metadata", &world::testutil::world_metadata("Azeroth"), true),
            ("base00", &world::testutil::base(1, [7397, 2242, 9176], 80), true),
            ("base01", &world::testutil::base(2, [5806, 1749, 6749], 320), true),
            ("custom_strings", &world::testutil::custom_strings(&[(99, "New Hope")]), false),
            ("entity_chunk00", &world::testutil::altar_entities(&[([2; 16], 4, 99), ([1; 16], 1, 0)]), true),
            ("world_knowledge", &ct::knowledge(&[(survivor.id, 1)]), true),
        ]);
        let r = analyse(&character_save(), Some(&world)).unwrap();
        assert_eq!(r.categories.iter().find(|c| c.id == "survivors").unwrap().found, Some(1));
        assert_eq!(r.character.name.as_deref(), Some("Ashwalker"));
        assert_eq!(r.character.level, Some(31));
        assert_eq!(r.character.skill_ranks, Some(3));
        let skill = &cat.skills[0];
        assert_eq!(r.character.skills.len(), 1);
        assert_eq!((r.character.skills[0].name.as_str(), r.character.skills[0].rank), (skill.name.as_str(), 2));
        assert_eq!(r.categories.iter().find(|c| c.id == "wells").unwrap().found, Some(1));
        let w = r.world.unwrap();
        assert_eq!((w.name.as_deref(), w.bases, w.section_count), (Some("Azeroth"), 2, 6));
        assert_eq!(w.saved_at, Some(1_794_944_660));
        assert_eq!(
            w.altars.iter().map(|a| (a.section.as_str(), a.level, a.name.as_deref())).collect::<Vec<_>>(),
            [("base00", Some(1), None), ("base01", Some(4), Some("New Hope"))]
        );
        assert!(w.sections.iter().any(|g| g.name == "base" && g.count == 2));
        assert!(r.warnings.is_empty(), "{:?}", r.warnings);
        assert_eq!(world_brief(&world).unwrap().as_deref(), Some("Azeroth"));
    }

    #[test]
    fn rejects_world_as_character_and_identifies_kinds() {
        let world = build_sv2c(&[("island_header", b"h", false)]);
        assert!(matches!(analyse(&world, None), Err(SaveError::WrongKind(_))));
        let global = build_sv2c(&[("user_data", b"u", false)]);
        let id = |b: &[u8]| identify(&mut std::io::Cursor::new(b.to_vec()));
        assert_eq!(id(&character_save()), SaveKind::Character);
        assert_eq!(id(&world), SaveKind::World);
        assert_eq!(id(&global), SaveKind::Global);
        assert_eq!(id(b"KSC1 something"), SaveKind::Legacy);
        assert_eq!(id(b"nope"), SaveKind::Unknown);
    }

    #[test]
    fn brief_reads_name_and_level() {
        let b = character_brief(&character_save()).unwrap();
        assert_eq!((b.name.as_deref(), b.level), (Some("Ashwalker"), Some(31)));
    }
}
