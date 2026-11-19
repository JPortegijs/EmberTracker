//! Payload readers for the sections of a character save.

use std::collections::HashMap;

use crate::container::u32_at;
use crate::SaveError;

fn layout(msg: impl Into<String>) -> SaveError {
    SaveError::Layout(msg.into())
}

/// `character_data`: u8 flag, 4-byte signature, u32 name length, UTF-8 name, then more data.
pub fn character_name(d: &[u8]) -> Result<String, SaveError> {
    if d.len() < 9 || d[1..5] != [0x93, 0x7b, 0x40, 0xb6] {
        return Err(layout("unexpected character_data layout"));
    }
    let len = u32_at(d, 5).unwrap_or(0) as usize;
    let name = d.get(9..9 + len).filter(|_| len <= 256).ok_or_else(|| layout("character name length is out of range"))?;
    Ok(String::from_utf8_lossy(name).into_owned())
}

/// Knowledge flags. Items: 1 picked up, 2 used, 4 inspected. Recipes: 1 seen, 2 crafted.
/// Progress markers (Elixir Wells, Shroud Roots, quest flags) are non-zero once reached.
pub const ITEM_PICKED_UP: u32 = 1;
pub const ITEM_USED: u32 = 2;
pub const ITEM_INSPECTED: u32 = 4;
pub const RECIPE_SEEN: u32 = 1;
pub const RECIPE_CRAFTED: u32 = 2;

/// `player_knowledge`, and the world save's `world_knowledge`: u32 container state, u32 n, n ids,
/// then n flag values.
pub fn knowledge(d: &[u8]) -> Result<HashMap<u32, u32>, SaveError> {
    if d.len() < 8 {
        return Ok(HashMap::new());
    }
    let n = u32_at(d, 4).unwrap_or(0) as usize;
    if n.checked_mul(8).and_then(|x| x.checked_add(8)) != Some(d.len()) {
        return Err(layout("unexpected knowledge layout"));
    }
    Ok((0..n)
        .map(|i| (u32_at(d, 8 + 4 * i).unwrap_or(0), u32_at(d, 8 + 4 * n + 4 * i).unwrap_or(0)))
        .collect())
}

#[derive(Debug, Clone, PartialEq)]
pub struct PlayerStats {
    pub level: u32,
    pub xp: u32,
    /// (skill node id, rank)
    pub skills: Vec<(u32, u8)>,
}

fn f32_at(d: &[u8], o: usize) -> Option<f32> {
    u32_at(d, o).map(f32::from_bits)
}

/// The level field normally sits at byte 58, after a short header and five stat multipliers
/// (floats). Header length varies between saves, so the same shape is searched nearby:
/// five sane floats, then level, XP, a skill list with valid ranks and a small status list.
fn level_at(d: &[u8], o: usize) -> bool {
    if o < 20 || o + 16 > d.len() {
        return false;
    }
    let level = u32_at(d, o).unwrap_or(0);
    if !(1..=200).contains(&level) {
        return false;
    }
    if !(1..=5).all(|k| f32_at(d, o - 4 * k).is_some_and(|f| (0.05..=50.0).contains(&f))) {
        return false;
    }
    let n = u32_at(d, o + 8).unwrap_or(u32::MAX) as usize;
    if n > 400 || o + 12 + 5 * n + 4 > d.len() {
        return false;
    }
    if (0..n).any(|i| d[o + 16 + 5 * i] > 15) {
        return false;
    }
    u32_at(d, o + 12 + 5 * n).is_some_and(|buffs| buffs <= 64)
}

/// `player_character`: level, XP and learned skill nodes.
pub fn player_stats(d: &[u8]) -> Result<PlayerStats, SaveError> {
    let at = if level_at(d, 58) {
        58
    } else {
        (20..d.len().saturating_sub(16).min(600))
            .find(|&o| level_at(d, o))
            .ok_or_else(|| layout("unexpected player_character layout"))?
    };
    let n = u32_at(d, at + 8).unwrap_or(0) as usize;
    let skills = (0..n)
        .map(|i| (u32_at(d, at + 12 + 5 * i).unwrap_or(0), d[at + 16 + 5 * i]))
        .collect();
    Ok(PlayerStats { level: u32_at(d, at).unwrap_or(0), xp: u32_at(d, at + 4).unwrap_or(0), skills })
}

const FOG_HEADER: usize = 13;
const FOG_SIZE: usize = 1280;

/// The `fogofwar` grid, `FOG_SIZE` cells square with row 0 in the north, if the layout is
/// recognised. A cell above 127 is revealed.
pub fn fog_cells(d: &[u8]) -> Option<&[u8]> {
    (d.len() == FOG_HEADER + FOG_SIZE * FOG_SIZE).then(|| &d[FOG_HEADER..])
}

/// Fraction of the `fogofwar` grid the character has revealed, if the layout is recognised.
/// The grid covers a square around Embervale, so it includes areas that can't be explored.
pub fn fog_revealed(d: &[u8]) -> Option<f64> {
    let cells = fog_cells(d)?;
    Some(cells.iter().filter(|&&v| v > 127).count() as f64 / cells.len() as f64)
}

#[cfg(test)]
pub(crate) mod testutil {
    pub fn character_data(name: &str) -> Vec<u8> {
        let mut d = vec![0, 0x93, 0x7b, 0x40, 0xb6];
        d.extend_from_slice(&(name.len() as u32).to_le_bytes());
        d.extend_from_slice(name.as_bytes());
        d.extend_from_slice(&[1, 2, 3]);
        d
    }

    pub fn knowledge(entries: &[(u32, u32)]) -> Vec<u8> {
        let mut d = 1u32.to_le_bytes().to_vec();
        d.extend_from_slice(&(entries.len() as u32).to_le_bytes());
        entries.iter().for_each(|(id, _)| d.extend_from_slice(&id.to_le_bytes()));
        entries.iter().for_each(|(_, v)| d.extend_from_slice(&v.to_le_bytes()));
        d
    }

    /// A player_character payload with `pad` header bytes before the five multipliers.
    pub fn player_character(pad: usize, level: u32, xp: u32, skills: &[(u32, u8)]) -> Vec<u8> {
        let mut d = vec![0xEEu8; pad];
        (0..5).for_each(|_| d.extend_from_slice(&1.0f32.to_le_bytes()));
        d.extend_from_slice(&level.to_le_bytes());
        d.extend_from_slice(&xp.to_le_bytes());
        d.extend_from_slice(&(skills.len() as u32).to_le_bytes());
        for (id, rank) in skills {
            d.extend_from_slice(&id.to_le_bytes());
            d.push(*rank);
        }
        d.extend_from_slice(&0u32.to_le_bytes());
        d.extend_from_slice(&[0u8; 32]);
        d
    }
}

#[cfg(test)]
mod tests {
    use super::testutil::{character_data, player_character};
    use super::*;

    #[test]
    fn reads_name() {
        assert_eq!(character_name(&character_data("Jelmer")).unwrap(), "Jelmer");
        assert!(character_name(&[0, 1, 2, 3, 4, 5, 6, 7, 8]).is_err());
    }

    #[test]
    fn reads_knowledge() {
        let k = knowledge(&testutil::knowledge(&[(10, 1), (20, 6)])).unwrap();
        assert_eq!(k.get(&20), Some(&6));
        assert_eq!(k.len(), 2);
        let mut bad = testutil::knowledge(&[(10, 1)]);
        bad.push(0);
        assert!(super::knowledge(&bad).is_err());
    }

    #[test]
    fn finds_level_at_default_and_shifted_offsets() {
        let skills = [(111, 1), (222, 3)];
        let expected = PlayerStats { level: 27, xp: 123_456, skills: skills.to_vec() };
        assert_eq!(player_stats(&player_character(38, 27, 123_456, &skills)).unwrap(), expected);
        assert_eq!(player_stats(&player_character(45, 27, 123_456, &skills)).unwrap(), expected);
        assert!(player_stats(&[0u8; 100]).is_err());
    }

    #[test]
    fn measures_fog() {
        let mut d = vec![0u8; FOG_HEADER + FOG_SIZE * FOG_SIZE];
        d[FOG_HEADER..FOG_HEADER + FOG_SIZE * FOG_SIZE / 4].fill(255);
        assert_eq!(fog_revealed(&d), Some(0.25));
        assert_eq!(fog_revealed(&d[1..]), None);
    }
}
