//! Builds EmberTracker's catalogue and item icons from the player's installed copy of Enshrouded,
//! so they match the game version the player has. Run [`refresh`] when [`needs_refresh`] says so.
//!
//! Layout of the data folder:
//! - `versions/<name>/catalog.json`, `versions/<name>/icons/<key>.png` and
//!   `versions/<name>/map/height.bin` (see [`Stored::terrain`]): extracted data.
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
}

const TERRAIN_FILE: [&str; 2] = ["map", "height.bin"];

fn terrain_file(dir: &Path) -> Option<PathBuf> {
    let path = dir.join(TERRAIN_FILE[0]).join(TERRAIN_FILE[1]);
    path.is_file().then_some(path)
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
    Some(Stored { catalog, icons: dir.join("icons"), terrain: terrain_file(&dir) })
}

/// Whether the stored data is missing or was built from another game version.
pub fn needs_refresh(stored: Option<&Stored>, game: &GameInstall) -> bool {
    stored.is_none_or(|s| s.catalog.game_build != game.build || !s.icons.is_dir())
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
        let catalog_path = dir.join("catalog.json");
        fs::write(&catalog_path, &build.json).map_err(io_err("write", &catalog_path))?;
        let pointer = data_dir.join("current");
        fs::write(&pointer, &name).map_err(io_err("write", &pointer))?;
        remove_old_versions(&versions, &name);
        Ok(Refreshed { stored: Stored { catalog, icons: icons_dir, terrain: terrain_file(&dir) }, build })
    })();
    let _ = fs::remove_dir_all(&work);
    result
}
