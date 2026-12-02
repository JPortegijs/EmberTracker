//! The voxels of a base section: the half-metre blocks in its build zone, from which the player's buildings are read.
//!
//! After the zone (see [`crate::world::altar`]) a base holds a u32 size, then that many bytes: a u8 (6), 256
//! 16-byte material GUIDs, and chunks of 32³ voxels. A chunk is its corner (u16 x, height, z, in voxels), a u16 level
//! of detail (6), and 64 bricks of 8³ voxels, x fastest, then height, then z. A brick is one byte:
//!
//! - `0x00`: outside the zone.
//! - `0x01` to `0x7f`: every voxel is material `(code & 0x3f) - 1`; `0x01` is air. What `0x40` adds is unknown.
//! - `0xc0` and up: a mixed brick of `((code & 0x3f) << 8) | next byte` bytes (see [`decode_brick`]).

use std::collections::HashMap;

use serde::Serialize;

use crate::container::u32_at;
use crate::SaveError;

/// Materials from this id up are building blocks; those below are the terrain's: dirt, stone, ore and so on.
const FIRST_BUILDING_MATERIAL: u8 = 128;
const BRICK_VOXELS: usize = 512;
/// Voxels along each side of a planner cell: 2 m at 0.5 m each.
const CELL_VOXELS: i64 = 4;
const BLOCK_SIZE_AT: usize = 40;
const CHUNKS_AT: usize = BLOCK_SIZE_AT + 5 + 256 * 16;
const LEVEL_OF_DETAIL: u16 = 6;
/// Bytes at the end of each mixed brick that its bitstream and values don't use; what they hold is unknown.
const MIXED_TRAILER: usize = 2;

/// A 2 m cell of the build zone with building blocks in it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuiltCell {
    /// Counted from the zone's centre like the build planner's cells: x eastwards and z northwards.
    pub x: i32,
    pub z: i32,
    /// The top of the highest building voxel, in metres above the zone's centre.
    pub top: f64,
}

fn layout(msg: &str) -> SaveError {
    SaveError::Layout(msg.into())
}

fn u16_at(d: &[u8], at: usize) -> Option<u16> {
    d.get(at..at + 2).map(|b| u16::from_le_bytes([b[0], b[1]]))
}

/// The cells of a base's build zone that hold building blocks, sorted by z and then x. A base without voxels has
/// none, and mixed bricks that don't decode are skipped.
pub fn built_cells(d: &[u8]) -> Result<Vec<BuiltCell>, SaveError> {
    let zone: Vec<i64> =
        (0..6).map(|i| u32_at(d, 16 + i * 4).map(i64::from)).collect::<Option<_>>().ok_or_else(|| layout("base is too short"))?;
    let (min, max) = (&zone[..3], &zone[3..]);
    let size = u32_at(d, BLOCK_SIZE_AT).ok_or_else(|| layout("base is too short"))? as usize;
    if size == 0 {
        return Ok(Vec::new());
    }
    let end = BLOCK_SIZE_AT + 4 + size;
    if end > d.len() || end < CHUNKS_AT {
        return Err(layout("base voxel block is out of range"));
    }

    // Per cell: the height of its highest building voxel.
    let mut cells: HashMap<(i64, i64), i64> = HashMap::new();
    let mut at = CHUNKS_AT;
    while at < end {
        let corner = [u16_at(d, at), u16_at(d, at + 2), u16_at(d, at + 4)];
        let ([Some(cx), Some(cy), Some(cz)], Some(LEVEL_OF_DETAIL)) = (corner, u16_at(d, at + 6)) else {
            return Err(layout("unexpected voxel chunk"));
        };
        at += 8;
        for brick in 0..64 {
            let code = *d.get(at).ok_or_else(|| layout("voxel chunk is cut short"))?;
            at += 1;
            match code {
                // Uniform bricks only come in terrain materials.
                0x00..=0x7f => continue,
                0x80..=0xbf => return Err(layout("unknown voxel brick code")),
                _ => {}
            }
            let len = (usize::from(code & 0x3f) << 8) | usize::from(*d.get(at).ok_or_else(|| layout("voxel chunk is cut short"))?);
            let bytes =
                d.get(at + 1..at + 1 + len).filter(|_| len >= MIXED_TRAILER).ok_or_else(|| layout("voxel brick is out of range"))?;
            at += 1 + len;
            let Some(materials) = decode_brick(&bytes[..len - MIXED_TRAILER]) else { continue };
            let origin = [i64::from(cx) + (brick & 3) * 8, i64::from(cy) + (brick >> 2 & 3) * 8, i64::from(cz) + (brick >> 4) * 8];
            for (i, &m) in materials.iter().enumerate() {
                let i = i as i64;
                let v = [origin[0] + (i & 7), origin[1] + (i >> 3 & 7), origin[2] + (i >> 6)];
                if m < FIRST_BUILDING_MATERIAL || (0..3).any(|k| v[k] < min[k] || v[k] >= max[k]) {
                    continue;
                }
                let key = ((v[0] - (min[0] + max[0]) / 2).div_euclid(CELL_VOXELS), (v[2] - (min[2] + max[2]) / 2).div_euclid(CELL_VOXELS));
                let top = cells.entry(key).or_insert(v[1]);
                *top = (*top).max(v[1]);
            }
        }
    }
    if at != end {
        return Err(layout("voxel chunks overrun their block"));
    }

    let centre = (min[1] + max[1]) as f64 / 4.0;
    let mut out: Vec<BuiltCell> =
        cells.into_iter().map(|((x, z), top)| BuiltCell { x: x as i32, z: z as i32, top: (top + 1) as f64 / 2.0 - centre }).collect();
    out.sort_by_key(|c| (c.z, c.x));
    Ok(out)
}

/// A bitstream read least significant bit first from the front of a brick, and bytes popped from its back.
struct BrickReader<'a> {
    d: &'a [u8],
    bit: usize,
    back: usize,
}

impl BrickReader<'_> {
    fn bit(&mut self) -> Option<bool> {
        let byte = *self.d.get(self.bit / 8)?;
        let v = byte >> (self.bit % 8) & 1 == 1;
        self.bit += 1;
        Some(v)
    }

    /// A run length: it starts at 1, each `1` bit appends the bit after it, and a `0` ends it.
    fn length(&mut self) -> Option<usize> {
        let mut v = 1usize;
        while self.bit()? {
            v = v << 1 | usize::from(self.bit()?);
            if v > BRICK_VOXELS {
                return None;
            }
        }
        Some(v)
    }

    fn pop(&mut self) -> Option<u8> {
        if self.back <= self.bit.div_ceil(8) {
            return None;
        }
        self.back -= 1;
        Some(self.d[self.back])
    }
}

/// The materials of a mixed brick's 512 voxels; None when it doesn't decode to exactly its bytes.
///
/// Two passes of runs cover the voxels in order. Material runs are a bit and a length: `1` pops a new material and
/// keeps the previous one, `0` swaps back to that previous one (both start as air). Fill runs (how full each voxel
/// is, or a building block's shape) are a `0` and a length for the materials' default fill, or a `1` and a popped
/// value: a building block's value covers a run, a terrain voxel's only itself unless it's 0.
fn decode_brick(d: &[u8]) -> Option<[u8; BRICK_VOXELS]> {
    let mut r = BrickReader { d, bit: 0, back: d.len() };
    let mut materials = [0u8; BRICK_VOXELS];
    let (mut current, mut previous) = (0u8, 0u8);
    let mut i = 0;
    while i < BRICK_VOXELS {
        let fresh = r.bit()?;
        let n = r.length()?;
        if fresh {
            previous = current;
            current = r.pop()?;
        } else {
            std::mem::swap(&mut current, &mut previous);
        }
        materials.get_mut(i..i + n)?.fill(current);
        i += n;
    }
    i = 0;
    while i < BRICK_VOXELS {
        let n = if !r.bit()? {
            r.length()?
        } else if materials[i] >= FIRST_BUILDING_MATERIAL {
            let n = r.length()?;
            r.pop()?;
            n
        } else if r.pop()? == 0 {
            r.length()?
        } else {
            1
        };
        if i + n > BRICK_VOXELS {
            return None;
        }
        i += n;
    }
    (r.bit.div_ceil(8) == r.back).then_some(materials)
}

#[cfg(test)]
pub(crate) mod testutil {
    /// Encodes a mixed brick the way [`super::decode_brick`] reads it.
    #[derive(Default)]
    pub struct BrickWriter {
        bits: Vec<bool>,
        values: Vec<u8>,
    }

    impl BrickWriter {
        fn length(&mut self, n: usize) {
            let digits = usize::BITS - n.leading_zeros() - 1;
            for k in (0..digits).rev() {
                self.bits.extend([true, n >> k & 1 == 1]);
            }
            self.bits.push(false);
        }

        /// A material run: `Some` pops a new material, `None` swaps back to the previous one.
        pub fn material(mut self, n: usize, material: Option<u8>) -> Self {
            self.bits.push(material.is_some());
            self.length(n);
            self.values.extend(material);
            self
        }

        /// A fill run: `Some` pops a value (a building block's run, or a terrain voxel), `None` is the default fill.
        pub fn fill(mut self, n: usize, value: Option<u8>, building: bool) -> Self {
            self.bits.push(value.is_some());
            if value.is_none() || building || value == Some(0) {
                self.length(n);
            }
            self.values.extend(value);
            self
        }

        /// The brick's bytes, with the trailer a base section adds after each one.
        pub fn finish(self) -> Vec<u8> {
            let mut d = vec![0u8; self.bits.len().div_ceil(8)];
            for (k, _) in self.bits.iter().enumerate().filter(|(_, b)| **b) {
                d[k / 8] |= 1 << (k % 8);
            }
            d.extend(self.values.iter().rev());
            d.extend([0xab, 0xcd]);
            d
        }
    }

    /// A base whose zone runs from `min` to `min + side` voxels, with one chunk at `corner` of the given bricks.
    pub fn base_with_chunk(min: [u32; 3], side: u32, corner: [u16; 3], bricks: &[Vec<u8>]) -> Vec<u8> {
        let mut d = vec![0x42u8; 16];
        for v in min.iter().chain(&min.map(|m| m + side)) {
            d.extend_from_slice(&v.to_le_bytes());
        }
        let mut block = vec![6u8];
        block.extend([0u8; 256 * 16]);
        for v in corner.iter().chain(&[6]) {
            block.extend_from_slice(&v.to_le_bytes());
        }
        for b in bricks {
            block.extend(b);
        }
        d.extend_from_slice(&(block.len() as u32).to_le_bytes());
        d.extend(block);
        d.extend([0x99; 12]);
        d
    }
}

#[cfg(test)]
mod tests {
    use super::testutil::*;
    use super::*;

    fn mixed(bytes: Vec<u8>) -> Vec<u8> {
        let mut b = vec![0xc0 | (bytes.len() >> 8) as u8, bytes.len() as u8];
        b.extend(bytes);
        b
    }

    #[test]
    fn decodes_terrain_and_building_runs() {
        // A row of wall (141) on a stone (40) floor with a partly filled surface and a dug-out voxel.
        let brick = BrickWriter::default()
            .material(64, Some(40))
            .material(8, Some(141))
            .material(440, Some(0))
            .fill(62, None, false)
            .fill(1, Some(120), false)
            .fill(1, Some(0), false)
            .fill(8, Some(0x77), true)
            .fill(440, None, false)
            .finish();
        let m = decode_brick(&brick[..brick.len() - MIXED_TRAILER]).unwrap();
        assert!(m[..64].iter().all(|&v| v == 40) && m[64..72].iter().all(|&v| v == 141) && m[72..].iter().all(|&v| v == 0));
        // A byte between the bitstream and the six values leaves the pointers apart.
        let mut gap = brick[..brick.len() - MIXED_TRAILER].to_vec();
        gap.insert(gap.len() - 6, 0);
        assert_eq!(decode_brick(&gap), None);

        let swapping =
            BrickWriter::default().material(4, Some(13)).material(4, Some(0)).material(504, None).fill(512, None, false).finish();
        let m = decode_brick(&swapping[..swapping.len() - MIXED_TRAILER]).unwrap();
        assert_eq!((m[3], m[4], m[8], m[511]), (13, 0, 13, 13));
    }

    #[test]
    fn finds_building_cells_in_the_zone() {
        let wall =
            BrickWriter::default().material(8, Some(141)).material(504, Some(0)).fill(8, Some(0x77), true).fill(504, None, false).finish();
        let mut bricks = vec![mixed(wall.clone())];
        bricks.extend((1..64).map(|b| vec![if b == 5 { 0x29 } else { 0x01 }]));
        // Brick 63 sits at x, height and z 24 to 31, outside a zone that ends at 24.
        bricks[63] = mixed(wall);
        let d = base_with_chunk([0, 0, 0], 24, [0, 0, 0], &bricks);
        // The zone's centre is voxel 12, so voxels 0 to 7 along x are cells -3 (0 to 3) and -2 (4 to 7).
        assert_eq!(built_cells(&d).unwrap(), [-3, -2].map(|x| BuiltCell { x, z: -3, top: 0.5 - 6.0 }).to_vec());

        assert_eq!(built_cells(&crate::world::testutil::base(1, [10, 10, 10], 80)).unwrap(), []);
        let mut cut = d.clone();
        cut.truncate(d.len() - 40);
        assert!(built_cells(&cut).is_err());
    }
}
