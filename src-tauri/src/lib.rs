use ember_save::{Report, SaveKind};
use serde::Serialize;
use std::{
    collections::HashSet,
    env,
    fs::{self, File},
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};
use walkdir::WalkDir;

const ENSHROUDED_APP_ID: &str = "1203620";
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

#[cfg(windows)]
fn registry_steam_path() -> Option<PathBuf> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    let key = RegKey::predef(HKEY_CURRENT_USER).open_subkey(r"Software\Valve\Steam").ok()?;
    let path: String = key.get_value("SteamPath").ok()?;
    Some(PathBuf::from(path.replace('/', "\\")))
}

#[cfg(not(windows))]
fn registry_steam_path() -> Option<PathBuf> {
    None
}

fn steam_roots() -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = registry_steam_path().into_iter().collect();
    if let Some(p) = env::var_os("ProgramFiles(x86)") { roots.push(PathBuf::from(p).join("Steam")); }
    if let Some(p) = env::var_os("ProgramFiles") { roots.push(PathBuf::from(p).join("Steam")); }
    if let Some(p) = env::var_os("LOCALAPPDATA") { roots.push(PathBuf::from(p).join("Programs").join("Steam")); }
    roots
}

fn candidate_dirs() -> Vec<(PathBuf, &'static str)> {
    let mut dirs = Vec::new();
    for root in steam_roots() {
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
    Some(SaveFile {
        path: path.display().to_string(),
        name: path.file_name()?.to_string_lossy().into_owned(),
        source: source.into(),
        kind,
        size: meta.len(),
        modified_ms: modified_ms(path),
        character_name: brief.as_ref().and_then(|b| b.name.clone()),
        level: brief.and_then(|b| b.level),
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

/// Saves are only ever opened for reading.
#[tauri::command(async)]
fn analyse_saves(character_path: String, world_path: Option<String>) -> Result<Report, String> {
    let character = fs::read(&character_path).map_err(|e| format!("Couldn't read {character_path}: {e}"))?;
    let world = match world_path.filter(|p| !p.is_empty()) {
        Some(p) => Some(fs::read(&p).map_err(|e| format!("Couldn't read {p}: {e}"))?),
        None => None,
    };
    ember_save::analyse(&character, world.as_deref()).map_err(|e| e.to_string())
}

#[tauri::command]
fn file_stamps(paths: Vec<String>) -> Vec<Option<u64>> {
    paths.iter().map(|p| modified_ms(Path::new(p))).collect()
}

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![scan_saves, analyse_saves, file_stamps])
        .run(tauri::generate_context!())
        .expect("error while running EmberTracker");
}
