//! Payload readers for the sections of a world save.

use std::collections::HashMap;

use serde::Serialize;

use crate::container::u32_at;
use crate::SaveError;

const SIGNATURE: [u8; 4] = [0x93, 0x7b, 0x40, 0xb6];

fn layout(msg: &str) -> SaveError {
    SaveError::Layout(msg.into())
}

fn signature_at(d: &[u8]) -> Result<usize, SaveError> {
    d.windows(4).take(64).position(|w| w == SIGNATURE).ok_or_else(|| layout("unexpected world_metadata layout"))
}

/// `world_metadata`: a GUID and padding, then the same signature as `character_data`, the time
/// the world was last saved (u64 unix seconds), a u32, the name length (u32) and the UTF-8 world
/// name.
pub fn world_name(d: &[u8]) -> Result<String, SaveError> {
    let at = signature_at(d)?;
    let len = u32_at(d, at + 16).unwrap_or(u32::MAX) as usize;
    let name = d.get(at + 20..at + 20 + len).filter(|_| len <= 256).ok_or_else(|| layout("world name length is out of range"))?;
    std::str::from_utf8(name).map(str::to_owned).map_err(|_| layout("world name isn't valid text"))
}

/// When the world was last saved, in unix seconds.
pub fn saved_at(d: &[u8]) -> Result<u64, SaveError> {
    let at = signature_at(d)? + 4;
    let secs = d.get(at..at + 8).map(|b| u64::from_le_bytes(b.try_into().unwrap()));
    // Between 2024 (the game's release) and 2100.
    secs.filter(|s| (1_704_067_200..4_102_444_800).contains(s)).ok_or_else(|| layout("save time is out of range"))
}

/// Whether a section holds one of the world's bases (`base00`, `base01`, …).
pub fn is_base(section: &str) -> bool {
    section.strip_prefix("base").is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
}

/// Voxels per metre in a base's build zone.
const VOXELS_PER_METRE: f64 = 2.0;
/// Metres per side of a level 1 altar's build zone; each level adds as much.
const METRES_PER_LEVEL: u32 = 40;

/// The Flame Altar of a base: the centre of its build zone, which is a cube around the altar.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Altar {
    /// The base's GUID as hex, which stays the same when the base sections are renumbered.
    pub id: String,
    pub section: String,
    /// Metres: x eastwards and z northwards, like the catalogue's positions.
    pub pos: [f64; 2],
    /// The height of the zone's centre, in metres.
    pub height: f64,
    /// The side of the build zone, in metres.
    pub size: u32,
    /// 1 to 4; None when the zone's size isn't one of an altar level's.
    pub level: Option<u8>,
    /// The name the player gave the altar; None when it hasn't been renamed.
    pub name: Option<String>,
    /// The 2 m cells of the zone with building blocks in them.
    pub built: Vec<crate::voxels::BuiltCell>,
}

/// `custom_strings`: a u32 count, then per string a u64 id, a u32 length and the UTF-8 text.
/// These are the names players give to altars and chests.
pub fn custom_strings(d: &[u8]) -> Result<HashMap<u64, String>, SaveError> {
    let count = u32_at(d, 0).ok_or_else(|| layout("custom_strings is too short"))?;
    let mut out = HashMap::new();
    let mut at = 4;
    for _ in 0..count {
        let id = d.get(at..at + 8).map(|b| u64::from_le_bytes(b.try_into().unwrap()));
        let len = u32_at(d, at + 8).map(|l| l as usize);
        let (Some(id), Some(len)) = (id, len) else { return Err(layout("custom_strings is cut short")) };
        let text = d.get(at + 12..at + 12 + len).ok_or_else(|| layout("custom string length is out of range"))?;
        out.insert(id, String::from_utf8_lossy(text).into_owned());
        at += 12 + len;
    }
    Ok(out)
}

/// The custom string id of the altar of base `guid`, from an entity chunk: the altar entity holds
/// the base's GUID, then its level (u8, 1 to 4) and the id of its name (u64, 0 when unnamed).
pub fn altar_name_id(entities: &[u8], guid: &[u8]) -> Option<u64> {
    if guid.len() != 16 {
        return None;
    }
    entities.windows(16).enumerate().filter(|(_, w)| *w == guid).find_map(|(at, _)| {
        let level = *entities.get(at + 16)?;
        let id = u64::from_le_bytes(entities.get(at + 17..at + 25)?.try_into().unwrap());
        ((1..=4).contains(&level) && id != 0).then_some(id)
    })
}

/// A base section: the base's GUID, then its build zone as the voxel coordinates (u32 x, height,
/// z) of its lowest and highest corners, at [`VOXELS_PER_METRE`].
pub fn altar(section: &str, d: &[u8]) -> Result<Altar, SaveError> {
    let id = d.get(..16).ok_or_else(|| layout("base is too short"))?;
    let v: Vec<u32> = (0..6).map(|i| u32_at(d, 16 + i * 4)).collect::<Option<_>>().ok_or_else(|| layout("base is too short"))?;
    let (min, max) = ([v[0], v[1], v[2]], [v[3], v[4], v[5]]);
    let side = max[0].checked_sub(min[0]).filter(|&s| s > 0).ok_or_else(|| layout("base zone is empty"))?;
    if max[1].checked_sub(min[1]) != Some(side) || max[2].checked_sub(min[2]) != Some(side) {
        return Err(layout("base zone isn't a cube"));
    }
    let centre = |i: usize| (min[i] + max[i]) as f64 / 2.0 / VOXELS_PER_METRE;
    let size = (side as f64 / VOXELS_PER_METRE) as u32;
    let level = size.is_multiple_of(METRES_PER_LEVEL).then_some(size / METRES_PER_LEVEL).filter(|l| (1..=4).contains(l)).map(|l| l as u8);
    Ok(Altar {
        id: id.iter().map(|b| format!("{b:02x}")).collect(),
        section: section.to_owned(),
        pos: [centre(0), centre(2)],
        height: centre(1),
        size,
        level,
        name: None,
        built: Vec::new(),
    })
}

/// The base's GUID: the first 16 bytes of its section, as [`Altar::id`] has them in hex.
pub fn base_guid(d: &[u8]) -> Option<&[u8]> {
    d.get(..16)
}

#[cfg(test)]
pub(crate) mod testutil {
    pub fn world_metadata(name: &str) -> Vec<u8> {
        let mut d = vec![0x11u8; 16];
        d.extend_from_slice(&[0; 25]);
        d.extend_from_slice(&super::SIGNATURE);
        d.extend_from_slice(&1_794_944_660u64.to_le_bytes());
        d.extend_from_slice(&5u32.to_le_bytes());
        d.extend_from_slice(&(name.len() as u32).to_le_bytes());
        d.extend_from_slice(name.as_bytes());
        d.extend_from_slice(&[0xff; 8]);
        d
    }

    /// A base whose zone runs from `min` to `min + side` voxels on each axis.
    pub fn base(guid: u8, min: [u32; 3], side: u32) -> Vec<u8> {
        let mut d = vec![guid; 16];
        for v in min.iter().chain(&min.map(|m| m + side)) {
            d.extend_from_slice(&v.to_le_bytes());
        }
        d.extend_from_slice(&[0, 0, 0, 0, 6, 0, 0, 0]);
        d
    }

    pub fn custom_strings(strings: &[(u64, &str)]) -> Vec<u8> {
        let mut d = (strings.len() as u32).to_le_bytes().to_vec();
        for (id, text) in strings {
            d.extend_from_slice(&id.to_le_bytes());
            d.extend_from_slice(&(text.len() as u32).to_le_bytes());
            d.extend_from_slice(text.as_bytes());
        }
        d
    }

    /// Altar entities as an entity chunk has them: base GUID, level, name id, between other data.
    pub fn altar_entities(altars: &[([u8; 16], u8, u64)]) -> Vec<u8> {
        let mut d = vec![0x5a; 20];
        for (guid, level, name) in altars {
            d.extend_from_slice(&[0x00, 0x20]);
            d.extend_from_slice(guid);
            d.push(*level);
            d.extend_from_slice(&name.to_le_bytes());
            d.extend_from_slice(&[0x15, 0x0a, 0x09, 0x01]);
        }
        d
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_world_name() {
        assert_eq!(world_name(&testutil::world_metadata("Azeroth")).unwrap(), "Azeroth");
        assert_eq!(saved_at(&testutil::world_metadata("Azeroth")).unwrap(), 1_794_944_660);
        assert!(saved_at(&[0u8; 86]).is_err());
        assert!(world_name(&[0u8; 86]).is_err());
        let mut cut = testutil::world_metadata("Azeroth");
        cut.truncate(60);
        assert!(world_name(&cut).is_err());
    }

    #[test]
    fn recognises_base_sections() {
        assert!(is_base("base00") && is_base("base12"));
        assert!(!is_base("base") && !is_base("basement") && !is_base("chunk_1"));
    }

    #[test]
    fn reads_the_altar_from_a_base() {
        let a = altar("base00", &testutil::base(0xab, [7397, 2242, 9176], 80)).unwrap();
        assert_eq!(a.id, "ab".repeat(16));
        assert_eq!((a.pos, a.height, a.size, a.level), ([3718.5, 4608.0], 1141.0, 40, Some(1)));
        assert_eq!(altar("base01", &testutil::base(1, [10, 10, 10], 320)).unwrap().level, Some(4));
        assert_eq!(altar("base02", &testutil::base(1, [10, 10, 10], 100)).unwrap().level, None);
        let mut lopsided = testutil::base(1, [10, 10, 10], 80);
        lopsided[24..28].copy_from_slice(&5u32.to_le_bytes());
        assert!(altar("base03", &lopsided).is_err());
        assert!(altar("base04", &[0; 30]).is_err());
    }

    #[test]
    fn names_altars_from_custom_strings() {
        let strings = testutil::custom_strings(&[(7, "Wood & Plants"), (0xab41_17be_0064_dfa1, "New Hope")]);
        let names = custom_strings(&strings).unwrap();
        assert_eq!(names.get(&0xab41_17be_0064_dfa1).map(String::as_str), Some("New Hope"));
        assert!(custom_strings(&strings[..strings.len() - 2]).is_err());

        let (named, unnamed) = ([0xed; 16], [0xcb; 16]);
        let entities = testutil::altar_entities(&[(named, 4, 0xab41_17be_0064_dfa1), (unnamed, 1, 0)]);
        assert_eq!(altar_name_id(&entities, &named), Some(0xab41_17be_0064_dfa1));
        assert_eq!(altar_name_id(&entities, &unnamed), None);
        assert_eq!(altar_name_id(&entities, &[0x11; 16]), None);
    }
}
