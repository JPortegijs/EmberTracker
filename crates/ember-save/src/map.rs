//! The fog-of-war grid against the game's biome map. Both are the same size; the fog grid's row 0
//! is in the north and the biome grid's in the south.

use crate::catalog::catalog;
use crate::progress::BIOMES;

/// Set on a [`north_up`] cell the character has revealed.
pub const REVEALED: u8 = 0x80;

/// The map row by row from the north: each cell is its biome number (1-based in [`BIOMES`]
/// order, 0 outside every biome), with [`REVEALED`] set when the character has uncovered it.
/// Empty when the catalogue has no biome map, or when `fog` doesn't match its size.
pub fn north_up(fog: Option<&[u8]>) -> Vec<u8> {
    let cat = catalog();
    let (grid, n) = (cat.biome_grid(), cat.map.size);
    if grid.is_empty() || fog.is_some_and(|f| f.len() != grid.len()) {
        return Vec::new();
    }
    let mut out = Vec::with_capacity(grid.len());
    for row in grid.chunks_exact(n).rev() {
        out.extend_from_slice(row);
    }
    if let Some(fog) = fog {
        for (cell, &f) in out.iter_mut().zip(fog) {
            if f > 127 {
                *cell |= REVEALED;
            }
        }
    }
    out
}

/// The share of each biome's land the character has revealed, in [`BIOMES`] order. Sea cells
/// count only when the catalogue has no height map. None when the fog grid doesn't match the
/// biome map.
pub fn revealed_by_biome(fog: &[u8]) -> Option<[f64; BIOMES.len()]> {
    let cells = north_up(Some(fog));
    if cells.is_empty() {
        return None;
    }
    let cat = catalog();
    let land = cat.land();
    let (mut revealed, mut total) = ([0u32; BIOMES.len()], [0u32; BIOMES.len()]);
    for (i, c) in cells.into_iter().enumerate() {
        let biome = (c & !REVEALED) as usize;
        if (1..=BIOMES.len()).contains(&biome) && land.get(i) != Some(&false) {
            total[biome - 1] += 1;
            revealed[biome - 1] += (c & REVEALED != 0) as u32;
        }
    }
    Some(std::array::from_fn(|i| if total[i] == 0 { 0.0 } else { revealed[i] as f64 / total[i] as f64 }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flips_the_biome_grid_to_match_the_fog() {
        let cat = catalog();
        let n = cat.map.size;
        assert!(n > 0 && cat.biome_grid().len() == n * n);
        let mut fog = vec![0u8; n * n];
        // Reveal the northernmost row only.
        fog[..n].fill(255);
        let cells = north_up(Some(&fog));
        assert_eq!(&cells[..n].iter().map(|c| c & !REVEALED).collect::<Vec<_>>(), &cat.biome_grid()[(n - 1) * n..]);
        assert!(cells[..n].iter().all(|c| c & REVEALED != 0) && cells[n..].iter().all(|c| c & REVEALED == 0));
        assert!(north_up(Some(&fog[1..])).is_empty());

        let all = revealed_by_biome(&vec![255; n * n]).unwrap();
        assert!(all.iter().all(|&s| s == 1.0));
        assert!(revealed_by_biome(&vec![0; n * n]).unwrap().iter().all(|&s| s == 0.0));
    }

    #[test]
    fn places_mostly_sit_in_their_biome() {
        let cat = catalog();
        let (grid, n, scale) = (cat.biome_grid(), cat.map.size, cat.map.scale);
        let shrines: Vec<_> = cat.markers.iter().filter(|m| m.kind == crate::catalog::MarkerKind::Shrine).collect();
        let inside = shrines
            .iter()
            .filter(|m| {
                let [x, z] = m.pos.unwrap();
                let i = (z as f64 / scale) as usize * n + (x as f64 / scale) as usize;
                (grid[i] as usize).checked_sub(1).and_then(|b| BIOMES.get(b)) == Some(&m.biome.as_str())
            })
            .count();
        // A few sit on a biome edge and take their biome from their dungeon or region instead.
        assert!(inside * 10 >= shrines.len() * 9, "{inside} of {}", shrines.len());
    }
}
