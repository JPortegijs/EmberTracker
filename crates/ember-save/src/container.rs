//! The Enshrouded 1.0 `.ksd` container ("SV2C").
//!
//! Layout (little endian):
//! - 48-byte header: `SV2C`, u16 version, u16 header size (48), u32 file size, 16-byte GUID,
//!   u32 revision, u64 timestamp, u32 table offset (relative to 0x28), u32 section count.
//! - Section blocks, each starting with a 14-byte `S2BH` header:
//!   u32 block version, u8 type id, u8 compression (0 raw, 1 zstd), u32 data version.
//! - Section table: 20-byte entries of u32 name offset (relative to the entry), u32 name length,
//!   u32 block offset, u32 block size, u32 checksum (low 32 bits of XXH3-64 over the whole block).
//! - Section names (UTF-8, not terminated).
//!
//! Pre-1.0 (early access) saves used a different container starting with `KSC1`; those are
//! detected but not parsed.

use std::io::{Read, Seek, SeekFrom};

use crate::SaveError;

pub const HEADER_SIZE: usize = 48;
const TABLE_FIELD: usize = 0x28;
const ENTRY_SIZE: usize = 20;
const BLOCK_HEADER_SIZE: usize = 14;
/// Guards against decompression bombs from corrupted sections.
const MAX_SECTION_BYTES: u64 = 256 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Sv2c,
    LegacyKsc1,
    Unknown,
}

pub fn sniff(bytes: &[u8]) -> Format {
    match bytes.get(..4) {
        Some(b"SV2C") => Format::Sv2c,
        Some(b"KSC1") => Format::LegacyKsc1,
        _ => Format::Unknown,
    }
}

#[derive(Debug, Clone)]
pub struct Section {
    pub name: String,
    pub offset: usize,
    pub size: usize,
    pub stored_hash: u32,
    pub hash_ok: bool,
    pub compressed: bool,
    pub type_id: u8,
    pub data_version: u32,
}

#[derive(Debug)]
pub struct Container<'a> {
    bytes: &'a [u8],
    pub version: u16,
    pub revision: u32,
    pub sections: Vec<Section>,
}

pub(crate) fn u16_at(b: &[u8], o: usize) -> Option<u16> {
    b.get(o..o + 2).map(|s| u16::from_le_bytes([s[0], s[1]]))
}

pub(crate) fn u32_at(b: &[u8], o: usize) -> Option<u32> {
    b.get(o..o + 4).map(|s| u32::from_le_bytes([s[0], s[1], s[2], s[3]]))
}

fn layout(msg: impl Into<String>) -> SaveError {
    SaveError::Layout(msg.into())
}

struct Header {
    version: u16,
    revision: u32,
    table_at: usize,
    count: usize,
}

fn parse_header(b: &[u8], actual_len: u64) -> Result<Header, SaveError> {
    if b.len() < HEADER_SIZE {
        return Err(SaveError::TooSmall);
    }
    match sniff(b) {
        Format::Sv2c => {}
        Format::LegacyKsc1 => return Err(SaveError::LegacyFormat),
        Format::Unknown => return Err(SaveError::NotASave),
    }
    let header_size = u16_at(b, 6).unwrap_or(0) as usize;
    if header_size != HEADER_SIZE {
        return Err(layout(format!("unsupported header size {header_size}")));
    }
    let file_size = u32_at(b, 8).unwrap_or(0) as u64;
    if file_size != actual_len {
        return Err(layout(format!(
            "header says {file_size} bytes but the file has {actual_len}; it may be truncated or still being written"
        )));
    }
    let table_at = TABLE_FIELD + u32_at(b, TABLE_FIELD).unwrap_or(0) as usize;
    let count = u32_at(b, TABLE_FIELD + 4).unwrap_or(0) as usize;
    let table_end = count
        .checked_mul(ENTRY_SIZE)
        .and_then(|n| n.checked_add(table_at))
        .ok_or_else(|| layout("section table is out of range"))?;
    if table_end as u64 > actual_len {
        return Err(layout("section table is out of range"));
    }
    Ok(Header {
        version: u16_at(b, 4).unwrap_or(0),
        revision: u32_at(b, 28).unwrap_or(0),
        table_at,
        count,
    })
}

/// One table entry, with `name_at` absolute in the file.
struct Entry {
    name_at: usize,
    name_len: usize,
    offset: usize,
    size: usize,
    hash: u32,
}

/// Reads table entries from `tail`, which holds the file contents starting at `tail_start`.
fn parse_entries(tail: &[u8], tail_start: usize, h: &Header) -> Result<Vec<(String, Entry)>, SaveError> {
    let mut out = Vec::with_capacity(h.count);
    for i in 0..h.count {
        let at = h.table_at + ENTRY_SIZE * i;
        let rel = at - tail_start;
        let field = |k: usize| u32_at(tail, rel + 4 * k).map(|v| v as usize).ok_or_else(|| layout("section table is out of range"));
        let e = Entry {
            name_at: at + field(0)?,
            name_len: field(1)?,
            offset: field(2)?,
            size: field(3)?,
            hash: field(4)? as u32,
        };
        let name = e
            .name_at
            .checked_sub(tail_start)
            .and_then(|s| tail.get(s..s + e.name_len))
            .ok_or_else(|| layout(format!("section {i} has its name out of range")))?;
        out.push((String::from_utf8_lossy(name).into_owned(), e));
    }
    Ok(out)
}

impl<'a> Container<'a> {
    pub fn parse(bytes: &'a [u8]) -> Result<Self, SaveError> {
        let h = parse_header(bytes, bytes.len() as u64)?;
        let mut sections = Vec::with_capacity(h.count);
        for (name, e) in parse_entries(bytes, 0, &h)? {
            let block = e
                .offset
                .checked_add(e.size)
                .and_then(|end| bytes.get(e.offset..end))
                .ok_or_else(|| layout(format!("section {name} is out of range")))?;
            if block.len() < BLOCK_HEADER_SIZE || &block[..4] != b"S2BH" {
                return Err(layout(format!("section {name} has no S2BH block header")));
            }
            let compressed = match block[9] {
                0 => false,
                1 => true,
                other => return Err(layout(format!("section {name} uses unknown compression {other}"))),
            };
            sections.push(Section {
                hash_ok: xxhash_rust::xxh3::xxh3_64(block) as u32 == e.hash,
                type_id: block[8],
                data_version: u32_at(block, 10).unwrap_or(0),
                name,
                offset: e.offset,
                size: e.size,
                stored_hash: e.hash,
                compressed,
            });
        }
        Ok(Container { bytes, version: h.version, revision: h.revision, sections })
    }

    pub fn section(&self, name: &str) -> Option<&Section> {
        self.sections.iter().find(|s| s.name == name)
    }

    pub fn has(&self, name: &str) -> bool {
        self.section(name).is_some()
    }

    /// Returns the section payload, decompressed.
    pub fn read(&self, section: &Section) -> Result<Vec<u8>, SaveError> {
        let body = &self.bytes[section.offset + BLOCK_HEADER_SIZE..section.offset + section.size];
        if !section.compressed {
            return Ok(body.to_vec());
        }
        let decoder = ruzstd::decoding::StreamingDecoder::new(body)
            .map_err(|e| SaveError::Decompress(format!("{}: {e}", section.name)))?;
        let mut out = Vec::new();
        decoder
            .take(MAX_SECTION_BYTES)
            .read_to_end(&mut out)
            .map_err(|e| SaveError::Decompress(format!("{}: {e}", section.name)))?;
        Ok(out)
    }

    pub fn read_named(&self, name: &str) -> Result<Option<Vec<u8>>, SaveError> {
        self.section(name).map(|s| self.read(s)).transpose()
    }
}

/// Section names of an SV2C file, read without loading the section blocks.
/// Used by the scanner, where world saves can be large.
pub fn read_section_names<R: Read + Seek>(r: &mut R) -> Result<Vec<String>, SaveError> {
    let len = r.seek(SeekFrom::End(0))?;
    r.seek(SeekFrom::Start(0))?;
    let mut head = vec![0u8; HEADER_SIZE.min(len as usize)];
    r.read_exact(&mut head)?;
    let h = parse_header(&head, len)?;
    r.seek(SeekFrom::Start(h.table_at as u64))?;
    let mut tail = Vec::new();
    r.read_to_end(&mut tail)?;
    Ok(parse_entries(&tail, h.table_at, &h)?.into_iter().map(|(name, _)| name).collect())
}

#[cfg(test)]
pub(crate) mod testutil {
    /// Wraps data in a zstd frame made of raw (stored) blocks.
    pub fn zstd_stored(data: &[u8]) -> Vec<u8> {
        const MAX_BLOCK: usize = 128 * 1024;
        let mut out = vec![0x28, 0xb5, 0x2f, 0xfd, 0xA0];
        out.extend_from_slice(&(data.len() as u32).to_le_bytes());
        let chunks: Vec<&[u8]> = if data.is_empty() { vec![&[][..]] } else { data.chunks(MAX_BLOCK).collect() };
        for (i, chunk) in chunks.iter().enumerate() {
            let last = (i == chunks.len() - 1) as u32;
            let h = last | ((chunk.len() as u32) << 3);
            out.extend_from_slice(&h.to_le_bytes()[..3]);
            out.extend_from_slice(chunk);
        }
        out
    }

    /// Builds an SV2C file from (name, payload, compress) triples.
    pub fn build_sv2c(sections: &[(&str, &[u8], bool)]) -> Vec<u8> {
        let blocks: Vec<Vec<u8>> = sections
            .iter()
            .map(|(_, data, compress)| {
                let mut block = b"S2BH".to_vec();
                block.extend_from_slice(&1u32.to_le_bytes());
                block.push(0);
                block.push(*compress as u8);
                block.extend_from_slice(&1u32.to_le_bytes());
                if *compress { block.extend(zstd_stored(data)) } else { block.extend_from_slice(data) }
                block
            })
            .collect();
        let mut out = vec![0u8; super::HEADER_SIZE];
        out[..4].copy_from_slice(b"SV2C");
        out[4..6].copy_from_slice(&1u16.to_le_bytes());
        out[6..8].copy_from_slice(&(super::HEADER_SIZE as u16).to_le_bytes());
        out[28..32].copy_from_slice(&7u32.to_le_bytes());
        let mut offsets = Vec::new();
        for b in &blocks {
            offsets.push(out.len());
            out.extend_from_slice(b);
        }
        while out.len() % 16 != 0 {
            out.push(0);
        }
        let table_at = out.len();
        let mut name_at = table_at + super::ENTRY_SIZE * blocks.len();
        for (i, b) in blocks.iter().enumerate() {
            let at = table_at + super::ENTRY_SIZE * i;
            let name = sections[i].0.as_bytes();
            for v in [
                (name_at - at) as u32,
                name.len() as u32,
                offsets[i] as u32,
                b.len() as u32,
                xxhash_rust::xxh3::xxh3_64(b) as u32,
            ] {
                out.extend_from_slice(&v.to_le_bytes());
            }
            name_at += name.len();
        }
        for (name, _, _) in sections {
            out.extend_from_slice(name.as_bytes());
        }
        let total = out.len() as u32;
        out[8..12].copy_from_slice(&total.to_le_bytes());
        out[0x28..0x2c].copy_from_slice(&((table_at - 0x28) as u32).to_le_bytes());
        out[0x2c..0x30].copy_from_slice(&(blocks.len() as u32).to_le_bytes());
        out
    }
}

#[cfg(test)]
mod tests {
    use super::testutil::build_sv2c;
    use super::*;

    #[test]
    fn parses_raw_and_zstd_sections() {
        let big: Vec<u8> = (0..300_000u32).map(|i| (i % 251) as u8).collect();
        let file = build_sv2c(&[("character_data", b"hello", false), ("player_knowledge", &big, true)]);
        let c = Container::parse(&file).unwrap();
        assert_eq!(c.revision, 7);
        assert_eq!(c.sections.len(), 2);
        assert!(c.sections.iter().all(|s| s.hash_ok));
        assert_eq!(c.read_named("character_data").unwrap().unwrap(), b"hello");
        assert_eq!(c.read_named("player_knowledge").unwrap().unwrap(), big);
        assert!(c.read_named("missing").unwrap().is_none());
    }

    #[test]
    fn flags_checksum_mismatch_without_failing() {
        let mut file = build_sv2c(&[("fogofwar", b"abcdef", false)]);
        file[HEADER_SIZE + BLOCK_HEADER_SIZE] ^= 0xff;
        let c = Container::parse(&file).unwrap();
        assert!(!c.sections[0].hash_ok);
    }

    #[test]
    fn rejects_truncated_and_foreign_files() {
        let file = build_sv2c(&[("a", b"xyz", false)]);
        assert!(matches!(Container::parse(&file[..file.len() - 1]), Err(SaveError::Layout(_))));
        assert!(matches!(Container::parse(&file[..10]), Err(SaveError::TooSmall)));
        let mut legacy = file.clone();
        legacy[..4].copy_from_slice(b"KSC1");
        assert!(matches!(Container::parse(&legacy), Err(SaveError::LegacyFormat)));
        let mut junk = file;
        junk[..4].copy_from_slice(b"ABCD");
        assert!(matches!(Container::parse(&junk), Err(SaveError::NotASave)));
    }

    #[test]
    fn reads_names_from_index_only() {
        let file = build_sv2c(&[("character_data", b"x", false), ("player_character", b"y", true)]);
        let names = read_section_names(&mut std::io::Cursor::new(&file)).unwrap();
        assert_eq!(names, ["character_data", "player_character"]);
    }
}
