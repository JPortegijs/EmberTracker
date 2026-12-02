//! Builds EmberTracker's catalogue and item icons from the player's installed copy of Enshrouded,
//! so they match the game version the player has. Run [`refresh`] when [`needs_refresh`] says so.
//!
//! Layout of the data folder:
//! - `versions/<name>/catalog.json`, `versions/<name>/icons/<key>.png`,
//!   `versions/<name>/map/height.bin` (see [`Stored::terrain`]), `versions/<name>/map/detail/`
//!   (see [`Stored::detail`]) and `versions/<name>/data-version` (see [`DATA_VERSION`]): extracted data.
//! - `current`: the name of the version in use. Folders are never renamed, because Windows refuses
//!   while a virus scanner or file watcher has a file in them open.
//! - `tools/`: the downloaded EML tools. `work/`: scratch space during a refresh.

pub mod builder;
pub mod extract;
pub mod steam;
pub mod tools;

use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use ember_save::catalog::{self, Catalog, MarkerKind};
use serde::Serialize;

pub use steam::{find_game, GameInstall};
pub use tools::game_running;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Step {
    DownloadingTools,
    ReadingGameFiles,
    ExportingIcons,
    BuildingCatalogue,
    Saving,
}

/// Extracted data that's ready to use.
pub struct Stored {
    pub catalog: Catalog,
    pub icons: PathBuf,
    /// The in-game map's height map: one little-endian u16 per biome map cell, row by row from
    /// the north. None when the export didn't find it.
    pub terrain: Option<PathBuf>,
    /// The in-game map's detail height: `tiles` × `tiles` raw BC4 files named `<x>-<y>.bc4`, x
    /// from the west and y from the south, each square and stored row by row from the north. A
    /// value of 127 is the height map's own height. None when the export didn't find them.
    pub detail: Option<Detail>,
    /// The [`DATA_VERSION`] the data was extracted with; 0 for data from before there was one.
    pub data_version: u32,
}

#[derive(Debug, Clone)]
pub struct Detail {
    pub dir: PathBuf,
    pub tiles: usize,
}

impl Detail {
    /// The raw BC4 bytes of the tile at `x`, `y`.
    pub fn tile(&self, x: usize, y: usize) -> Option<PathBuf> {
        (x < self.tiles && y < self.tiles).then(|| self.dir.join(format!("{x}-{y}.bc4")))
    }
}

/// Goes up whenever the export gains data, so data extracted before is extracted again.
pub const DATA_VERSION: u32 = 4;
const DATA_VERSION_FILE: &str = "data-version";

const TERRAIN_FILE: [&str; 2] = ["map", "height.bin"];
const DETAIL_DIR: [&str; 2] = ["map", "detail"];

fn terrain_file(dir: &Path) -> Option<PathBuf> {
    let path = dir.join(TERRAIN_FILE[0]).join(TERRAIN_FILE[1]);
    path.is_file().then_some(path)
}

/// The tiles per side when `dir` holds a complete square of same-sized, square BC4 tiles.
fn detail_tiles(dir: &Path) -> Option<usize> {
    let mut sizes = Vec::new();
    for entry in fs::read_dir(dir).ok()?.flatten() {
        let name = entry.file_name().into_string().ok()?;
        let (x, y) = name.strip_suffix(".bc4")?.split_once('-')?;
        sizes.push(((x.parse::<usize>().ok()?, y.parse::<usize>().ok()?), entry.metadata().ok()?.len()));
    }
    let tiles = (sizes.len() as f64).sqrt() as usize;
    let len = sizes.first()?.1;
    // BC4 keeps 8 bytes per 4 × 4 pixels.
    let side = ((len * 2) as f64).sqrt() as u64;
    let square = side > 0 && side.is_multiple_of(4) && side * side == len * 2;
    let complete = tiles * tiles == sizes.len() && sizes.iter().all(|&((x, y), l)| x < tiles && y < tiles && l == len);
    (square && complete).then_some(tiles)
}

fn detail(dir: &Path) -> Option<Detail> {
    let dir = dir.join(DETAIL_DIR[0]).join(DETAIL_DIR[1]);
    detail_tiles(&dir).map(|tiles| Detail { dir, tiles })
}

fn data_version(dir: &Path) -> u32 {
    fs::read_to_string(dir.join(DATA_VERSION_FILE)).ok().and_then(|s| s.trim().parse().ok()).unwrap_or(0)
}

/// The folder of the version in use.
fn current_dir(data_dir: &Path) -> Option<PathBuf> {
    let name = fs::read_to_string(data_dir.join("current")).ok()?;
    let dir = data_dir.join("versions").join(name.trim());
    dir.is_dir().then_some(dir)
}

/// The stored data, if there is a version this build of the app can read.
pub fn stored(data_dir: &Path) -> Option<Stored> {
    let dir = current_dir(data_dir)?;
    let catalog = catalog::parse(&fs::read_to_string(dir.join("catalog.json")).ok()?).ok()?;
    Some(Stored { catalog, icons: dir.join("icons"), terrain: terrain_file(&dir), detail: detail(&dir), data_version: data_version(&dir) })
}

/// Whether the stored data is missing, was built from another game version or by an older export.
pub fn needs_refresh(stored: Option<&Stored>, game: &GameInstall) -> bool {
    stored.is_none_or(|s| s.catalog.game_build != game.build || !s.icons.is_dir() || s.data_version != DATA_VERSION)
}

/// Rejects a catalogue that parsed but is clearly incomplete, e.g. after a game update moved things.
fn check(catalog: &Catalog) -> Result<(), String> {
    if catalog.knowledge.len() < 1000 {
        return Err(format!("only {} items and recipes were found", catalog.knowledge.len()));
    }
    if catalog.rewards.is_empty() {
        return Err("no Elixir Wells or Shroud Roots were found".into());
    }
    use MarkerKind::*;
    for kind in [Survivor, Shrine, Sanctum, Spire, Obelisk, Lore, Location, Collectible, Quest] {
        if !catalog.markers.iter().any(|m| m.kind == kind) {
            return Err(format!("no {kind:?} entries were found").to_lowercase());
        }
    }
    Ok(())
}

/// The exported icons by key: the item's objectId as lowercase hex without dashes.
fn exported_icons(dir: &Path) -> Vec<(String, PathBuf)> {
    let Ok(entries) = fs::read_dir(dir) else { return Vec::new() };
    entries
        .flatten()
        .filter_map(|e| {
            let path = e.path();
            let stem = path.file_stem()?.to_str()?;
            (path.extension()? == "png").then(|| (stem.replace('-', "").to_lowercase(), path.clone()))
        })
        .collect()
}

fn io_err<'a>(what: &'a str, path: &'a Path) -> impl Fn(std::io::Error) -> String + 'a {
    move |e| format!("couldn't {what} {}: {e}", path.display())
}

/// Removes versions other than `keep`; ones still in use are left for next time.
fn remove_old_versions(versions: &Path, keep: &str) {
    for entry in fs::read_dir(versions).into_iter().flatten().flatten() {
        if entry.file_name() != keep {
            let _ = fs::remove_dir_all(entry.path());
        }
    }
}

/// The result of a refresh.
pub struct Refreshed {
    pub stored: Stored,
    pub build: builder::Built,
}

/// Extracts the game data into a new version and switches to it once everything succeeded.
/// Enshrouded must not be running. Takes about a minute; `progress` hears each step.
pub fn refresh(game: &GameInstall, data_dir: &Path, progress: &dyn Fn(Step)) -> Result<Refreshed, String> {
    progress(Step::DownloadingTools);
    let tools = tools::ensure(&data_dir.join("tools"))?;

    let work = data_dir.join("work");
    let _ = fs::remove_dir_all(&work);
    fs::create_dir_all(&work).map_err(io_err("create", &work))?;
    let result = (|| {
        progress(Step::ReadingGameFiles);
        let mut resources = builder::Resources::default();
        extract::unpack(&tools, &game.dir, &work, |ty, line| resources.add(ty, line))?;

        progress(Step::ExportingIcons);
        let export = work.join("export");
        extract::export(&tools, &game.dir, &export)?;

        progress(Step::BuildingCatalogue);
        let texts_path = export.join("translations-en.json");
        let texts = fs::read_to_string(&texts_path).map_err(io_err("read", &texts_path))?;
        let texts = builder::Texts::from_json(texts.trim_start_matches('\u{feff}'))?;
        let icons = exported_icons(&export.join("icons"));
        let keys: HashSet<String> = icons.iter().map(|(k, _)| k.clone()).collect();
        let build = builder::build(&resources, &texts, &keys, &game.build)?;
        drop(resources);
        let catalog = catalog::parse(&build.json)?;
        check(&catalog)?;

        progress(Step::Saving);
        let versions = data_dir.join("versions");
        let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
        let name = format!("{}-{stamp}", game.build);
        let dir = versions.join(&name);
        let icons_dir = dir.join("icons");
        fs::create_dir_all(&icons_dir).map_err(io_err("create", &icons_dir))?;
        let used: HashSet<&String> = build.used_icons.iter().collect();
        for (key, path) in icons.iter().filter(|(k, _)| used.contains(k)) {
            fs::copy(path, icons_dir.join(format!("{key}.png"))).map_err(io_err("copy", path))?;
        }
        // The map still works without terrain, so a missing or odd height map isn't an error.
        let height = export.join(TERRAIN_FILE[0]).join(TERRAIN_FILE[1]);
        let cells = catalog.map.size * catalog.map.size;
        if fs::metadata(&height).is_ok_and(|m| cells > 0 && m.len() == cells as u64 * 2) {
            let map_dir = dir.join(TERRAIN_FILE[0]);
            fs::create_dir_all(&map_dir).map_err(io_err("create", &map_dir))?;
            fs::copy(&height, map_dir.join(TERRAIN_FILE[1])).map_err(io_err("copy", &height))?;
        }
        // Detail only makes sense on top of the height map, and only as a complete set of tiles.
        let exported_detail = export.join(DETAIL_DIR[0]).join(DETAIL_DIR[1]);
        if terrain_file(&dir).is_some() && detail_tiles(&exported_detail).is_some() {
            let detail_dir = dir.join(DETAIL_DIR[0]).join(DETAIL_DIR[1]);
            fs::create_dir_all(&detail_dir).map_err(io_err("create", &detail_dir))?;
            for entry in fs::read_dir(&exported_detail).map_err(io_err("read", &exported_detail))?.flatten() {
                fs::copy(entry.path(), detail_dir.join(entry.file_name())).map_err(io_err("copy", &entry.path()))?;
            }
        }
        let version_path = dir.join(DATA_VERSION_FILE);
        fs::write(&version_path, DATA_VERSION.to_string()).map_err(io_err("write", &version_path))?;
        let catalog_path = dir.join("catalog.json");
        fs::write(&catalog_path, &build.json).map_err(io_err("write", &catalog_path))?;
        let pointer = data_dir.join("current");
        fs::write(&pointer, &name).map_err(io_err("write", &pointer))?;
        remove_old_versions(&versions, &name);
        let stored = Stored { catalog, icons: icons_dir, terrain: terrain_file(&dir), detail: detail(&dir), data_version: DATA_VERSION };
        Ok(Refreshed { stored, build })
    })();
    let _ = fs::remove_dir_all(&work);
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_a_complete_square_of_detail_tiles() {
        let dir = std::env::temp_dir().join(format!("embertracker-detail-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        // One BC4 block: 4 × 4 pixels.
        for (x, y) in [(0, 0), (1, 0), (0, 1)] {
            fs::write(dir.join(format!("{x}-{y}.bc4")), [0u8; 8]).unwrap();
        }
        assert_eq!(detail_tiles(&dir), None);
        fs::write(dir.join("1-1.bc4"), [0u8; 6]).unwrap();
        assert_eq!(detail_tiles(&dir), None);
        fs::write(dir.join("1-1.bc4"), [0u8; 8]).unwrap();
        assert_eq!(detail_tiles(&dir), Some(2));
        let tile = Detail { dir: dir.clone(), tiles: 2 }.tile(1, 0).unwrap();
        assert!(tile.ends_with("1-0.bc4") && Detail { dir: dir.clone(), tiles: 2 }.tile(2, 0).is_none());
        let _ = fs::remove_dir_all(&dir);
    }
}
