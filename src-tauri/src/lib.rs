mod gamedata;
mod regional;
mod updates;

use ember_gamedata::steam::{self, ENSHROUDED_APP_ID};
use ember_save::{detail::Detail, Flags, Report, SaveKind};
use gamedata::GameData;
use serde::Serialize;
use std::{
    collections::HashSet,
    env,
    fs::{self, File},
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::UNIX_EPOCH,
};
use tauri::{ipc::Response, Manager, State};
use walkdir::WalkDir;

const MAX_FILES_PER_FOLDER: usize = 2000;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SaveFile {
    path: String,
    name: String,
    source: String,
    kind: SaveKind,
    size: u64,
    modified_ms: Option<u64>,
    character_name: Option<String>,
    level: Option<u32>,
    world_name: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SearchedFolder {
    path: String,
    source: String,
    exists: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ScanResult {
    files: Vec<SaveFile>,
    searched: Vec<SearchedFolder>,
    warnings: Vec<String>,
}

fn candidate_dirs() -> Vec<(PathBuf, &'static str)> {
    let mut dirs = Vec::new();
    for root in steam::steam_roots() {
        if let Ok(entries) = fs::read_dir(root.join("userdata")) {
            for entry in entries.flatten() {
                dirs.push((entry.path().join(ENSHROUDED_APP_ID).join("remote"), "Steam Cloud"));
            }
        }
    }
    if let Some(profile) = env::var_os("USERPROFILE") {
        let p = PathBuf::from(profile).join("Saved Games");
        dirs.push((p.join("keen games").join("Enshrouded").join("default"), "Local"));
        dirs.push((p.join("Enshrouded"), "Local (pre-1.0)"));
    }
    dirs
}

fn modified_ms(path: &Path) -> Option<u64> {
    let modified = fs::metadata(path).ok()?.modified().ok()?;
    Some(modified.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64)
}

/// Opens the file once: the header tells the kind, and only character and world saves are read in full.
fn inspect_file(path: &Path, source: &str) -> Option<SaveFile> {
    let mut file = File::open(path).ok()?;
    let meta = file.metadata().ok()?;
    let kind = ember_save::identify(&mut file);
    if kind == SaveKind::Unknown {
        return None;
    }
    let mut read_all = || -> Option<Vec<u8>> {
        file.seek(SeekFrom::Start(0)).ok()?;
        let mut bytes = Vec::with_capacity(meta.len() as usize);
        file.read_to_end(&mut bytes).ok()?;
        Some(bytes)
    };
    let (brief, world_name) = match kind {
        SaveKind::Character => (read_all().and_then(|b| ember_save::character_brief(&b).ok()), None),
        SaveKind::World => (None, read_all().and_then(|b| ember_save::world_brief(&b).ok().flatten())),
        _ => (None, None),
    };
    let modified_ms = meta.modified().ok().and_then(|m| m.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64);
    Some(SaveFile {
        path: path.display().to_string(),
        name: path.file_name()?.to_string_lossy().into_owned(),
        source: source.into(),
        kind,
        size: meta.len(),
        modified_ms,
        character_name: brief.as_ref().and_then(|b| b.name.clone()),
        level: brief.and_then(|b| b.level),
        world_name,
    })
}

#[tauri::command(async)]
fn scan_saves(custom_path: Option<String>) -> ScanResult {
    let mut dirs = candidate_dirs();
    if let Some(p) = custom_path.filter(|p| !p.trim().is_empty()) {
        dirs.insert(0, (PathBuf::from(p.trim()), "Custom"));
    }
    let mut seen_dirs = HashSet::new();
    let mut seen_files = HashSet::new();
    let mut searched = Vec::new();
    let mut files = Vec::new();
    let mut warnings = Vec::new();
    for (dir, source) in dirs {
        if !seen_dirs.insert(dir.to_string_lossy().to_lowercase()) {
            continue;
        }
        let exists = dir.is_dir();
        searched.push(SearchedFolder { path: dir.display().to_string(), source: source.into(), exists });
        if !exists {
            continue;
        }
        let walker = WalkDir::new(&dir).max_depth(3).follow_links(false).into_iter().filter_map(Result::ok);
        for entry in walker.filter(|e| e.file_type().is_file()).take(MAX_FILES_PER_FOLDER) {
            let p = entry.path();
            if !seen_files.insert(p.to_string_lossy().to_lowercase()) {
                continue;
            }
            if let Some(f) = inspect_file(p, source) {
                files.push(f);
            }
        }
    }
    let rank = |k: SaveKind| match k {
        SaveKind::Character => 0,
        SaveKind::World => 1,
        SaveKind::Global => 2,
        _ => 3,
    };
    files.sort_by(|a, b| rank(a.kind).cmp(&rank(b.kind)).then(b.modified_ms.cmp(&a.modified_ms)));
    if files.is_empty() {
        warnings.push(
            "No Enshrouded saves were found. If you play on another PC or keep Steam somewhere unusual, paste the save folder above."
                .into(),
        );
    }
    if files.iter().any(|f| f.kind == SaveKind::Legacy) {
        warnings.push("Some saves are from before Enshrouded 1.0. EmberTracker only reads 1.0 saves.".into());
    }
    ScanResult { files, searched, warnings }
}

/// Locks `mutex` even when a thread panicked while holding it: the data is replaced whole, never left half-written.
pub(crate) fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The flags of the last analysis, for entry details and the map.
#[derive(Default)]
struct Analysed(Mutex<Flags>);

/// Saves are only ever opened for reading.
#[tauri::command(async)]
fn analyse_saves(character_path: String, world_path: Option<String>, analysed: State<Analysed>) -> Result<Report, String> {
    let character = fs::read(&character_path).map_err(|e| format!("Couldn't read {character_path}: {e}"))?;
    let world = match world_path.filter(|p| !p.is_empty()) {
        Some(p) => Some(fs::read(&p).map_err(|e| format!("Couldn't read {p}: {e}"))?),
        None => None,
    };
    let a = ember_save::analyse_with_flags(&character, world.as_deref()).map_err(|e| e.to_string())?;
    *lock(&analysed.0) = a.flags;
    Ok(a.report)
}

/// None when the entry doesn't exist in the last analysis.
#[tauri::command(async)]
fn entry_detail(category: String, id: u32, analysed: State<Analysed>) -> Option<Detail> {
    ember_save::detail::detail(&category, id, &lock(&analysed.0))
}

/// The map as raw bytes, row by row from the north (see `ember_save::map::north_up`); empty
/// when the catalogue has no biome map.
#[tauri::command(async)]
fn map_grid(analysed: State<Analysed>) -> Response {
    Response::new(ember_save::map::north_up(lock(&analysed.0).fog.as_deref()))
}

/// The in-game map's height map: a little-endian u16 per map cell, row by row from the north;
/// empty when the game data has none.
#[tauri::command(async)]
fn map_terrain(game_data: State<Arc<GameData>>) -> Response {
    Response::new(game_data.terrain().unwrap_or_default())
}

/// A tile of the in-game map's detail height as raw BC4, x from the west and y from the south;
/// empty when the game data has none.
#[tauri::command(async)]
fn map_detail(game_data: State<Arc<GameData>>, x: usize, y: usize) -> Response {
    Response::new(game_data.detail_tile(x, y).unwrap_or_default())
}

#[tauri::command(async)]
fn file_stamps(paths: Vec<String>) -> Vec<Option<u64>> {
    paths.iter().map(|p| modified_ms(Path::new(p))).collect()
}

#[tauri::command]
fn game_data_status(game_data: State<Arc<GameData>>) -> gamedata::Status {
    game_data.status()
}

#[tauri::command]
fn retry_game_data(game_data: State<Arc<GameData>>) {
    game_data.retry();
}

#[tauri::command(async)]
fn time_format() -> regional::TimeFormat {
    regional::time_format()
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updates::Pending::default())
        .setup(|app| {
            let game_data = GameData::load(app.path().app_local_data_dir()?.join("gamedata"));
            game_data.start();
            app.manage(game_data);
            app.manage(Analysed::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            scan_saves,
            analyse_saves,
            entry_detail,
            map_grid,
            map_terrain,
            map_detail,
            file_stamps,
            game_data_status,
            retry_game_data,
            time_format,
            updates::check_update,
            updates::install_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running EmberTracker");
}
