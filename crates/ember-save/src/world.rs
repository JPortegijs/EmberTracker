//! Payload readers for the sections of a world save.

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
    let name = d
        .get(at + 20..at + 20 + len)
        .filter(|_| len <= 256)
        .ok_or_else(|| layout("world name length is out of range"))?;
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
}
