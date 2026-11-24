mod gamedata;
mod package;
mod regional;
mod update;

use ember_gamedata::steam::{self, ENSHROUDED_APP_ID};
use ember_save::{detail::Detail, Flags, Report, SaveKind};
use gamedata::GameData;
use serde::Serialize;
use std::{
    collections::HashSet,
    env,
    fs::{self, File},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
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

fn inspect_file(path: &Path, source: &str) -> Option<SaveFile> {
    let meta = fs::metadata(path).ok()?;
    let kind = ember_save::identify(&mut File::open(path).ok()?);
    if kind == SaveKind::Unknown {
        return None;
    }
    let brief = if kind == SaveKind::Character {
        fs::read(path).ok().and_then(|b| ember_save::character_brief(&b).ok())
    } else {
        None
    };
    let world_name = if kind == SaveKind::World {
        fs::read(path).ok().and_then(|b| ember_save::world_brief(&b).ok().flatten())
    } else {
        None
    };
    Some(SaveFile {
        path: path.display().to_string(),
        name: path.file_name()?.to_string_lossy().into_owned(),
        source: source.into(),
        kind,
        size: meta.len(),
        modified_ms: modified_ms(path),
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
        warnings.push("No Enshrouded saves were found. If you play on another PC or keep Steam somewhere unusual, paste the save folder above.".into());
    }
    if files.iter().any(|f| f.kind == SaveKind::Legacy) {
        warnings.push("Some saves are from before Enshrouded 1.0. EmberTracker only reads 1.0 saves.".into());
    }
    ScanResult { files, searched, warnings }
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
    *analysed.0.lock().unwrap_or_else(|e| e.into_inner()) = a.flags;
    Ok(a.report)
}

/// None when the entry doesn't exist in the last analysis.
#[tauri::command(async)]
fn entry_detail(category: String, id: u32, analysed: State<Analysed>) -> Option<Detail> {
    ember_save::detail::detail(&category, id, &analysed.0.lock().unwrap_or_else(|e| e.into_inner()))
}

/// The map as raw bytes, row by row from the north (see `ember_save::map::north_up`); empty
/// when the catalogue has no biome map.
#[tauri::command(async)]
fn map_grid(analysed: State<Analysed>) -> Response {
    let flags = analysed.0.lock().unwrap_or_else(|e| e.into_inner());
    Response::new(ember_save::map::north_up(flags.fog.as_deref()))
}

/// The in-game map's height map: a little-endian u16 per map cell, row by row from the north;
/// empty when the game data has none.
#[tauri::command(async)]
fn map_terrain(game_data: State<Arc<GameData>>) -> Response {
    Response::new(game_data.terrain().unwrap_or_default())
}

#[tauri::command]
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

/// The version of a newer release, if there is one.
#[tauri::command(async)]
fn check_for_update() -> Option<String> {
    update::newer_than(env!("CARGO_PKG_VERSION"))
}

#[tauri::command]
fn time_format() -> regional::TimeFormat {
    regional::time_format()
}

/// Opens the latest release in the default browser. Takes no URL so the interface can't open anything else.
#[tauri::command]
fn open_releases_page() -> Result<(), String> {
    let opener = if cfg!(windows) { "explorer" } else if cfg!(target_os = "macos") { "open" } else { "xdg-open" };
    std::process::Command::new(opener).arg(update::RELEASES_PAGE).spawn().map(drop).map_err(|e| e.to_string())
}

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let data_dir = match package::local_data_dir(&app.config().identifier) {
                Some(dir) => {
                    app.asset_protocol_scope().allow_directory(dir.join("gamedata"), true)?;
                    dir
                }
                None => app.path().app_local_data_dir()?,
            };
            let game_data = GameData::load(data_dir.join("gamedata"));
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
            file_stamps,
            game_data_status,
            retry_game_data,
            check_for_update,
            open_releases_page,
            time_format
        ])
        .run(tauri::generate_context!())
        .expect("error while running EmberTracker");
}
