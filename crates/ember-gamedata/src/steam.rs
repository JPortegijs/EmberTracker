//! Finding Steam, its libraries and the installed Enshrouded.

use std::{
    env, fs,
    path::{Path, PathBuf},
};

pub const ENSHROUDED_APP_ID: &str = "1203620";

/// An installed copy of the game.
#[derive(Debug, Clone)]
pub struct GameInstall {
    pub dir: PathBuf,
    /// Steam's build id, which changes with every game update; "unknown" if Steam doesn't say.
    pub build: String,
}

#[cfg(windows)]
fn registry_steam_paths() -> Vec<PathBuf> {
    use winreg::{
        enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE},
        RegKey,
    };
    let read = |hive, key: &str, value: &str| -> Option<PathBuf> {
        let path: String = RegKey::predef(hive).open_subkey(key).ok()?.get_value(value).ok()?;
        Some(PathBuf::from(path.replace('/', "\\")))
    };
    [
        read(HKEY_CURRENT_USER, r"Software\Valve\Steam", "SteamPath"),
        read(HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath"),
    ]
    .into_iter()
    .flatten()
    .collect()
}

#[cfg(not(windows))]
fn registry_steam_paths() -> Vec<PathBuf> {
    Vec::new()
}

/// Steam install folders: the registry first, then the usual locations.
pub fn steam_roots() -> Vec<PathBuf> {
    let mut roots = registry_steam_paths();
    for (var, sub) in [("ProgramFiles(x86)", "Steam"), ("ProgramFiles", "Steam"), ("LOCALAPPDATA", r"Programs\Steam")] {
        if let Some(p) = env::var_os(var) {
            roots.push(PathBuf::from(p).join(sub));
        }
    }
    let mut seen = Vec::new();
    roots.retain(|r| {
        let key = r.to_string_lossy().to_lowercase();
        !seen.contains(&key) && {
            seen.push(key);
            true
        }
    });
    roots
}

/// A Steam root plus the extra libraries listed in its `libraryfolders.vdf`.
fn libraries(root: &Path) -> Vec<PathBuf> {
    let mut libs = vec![root.to_path_buf()];
    if let Ok(vdf) = fs::read_to_string(root.join("steamapps").join("libraryfolders.vdf")) {
        for line in vdf.lines() {
            let parts: Vec<&str> = line.split('"').collect();
            // A path line looks like: "path"		"D:\\SteamLibrary"
            if parts.len() >= 4 && parts[1] == "path" {
                libs.push(PathBuf::from(parts[3].replace("\\\\", "\\")));
            }
        }
    }
    libs
}

fn manifest_value(manifest: &str, key: &str) -> Option<String> {
    manifest.lines().find_map(|line| {
        let parts: Vec<&str> = line.split('"').collect();
        (parts.len() >= 4 && parts[1] == key).then(|| parts[3].to_string())
    })
}

pub fn find_game() -> Option<GameInstall> {
    for root in steam_roots() {
        for library in libraries(&root) {
            let dir = library.join("steamapps").join("common").join("Enshrouded");
            if !dir.join("enshrouded.kfc").is_file() {
                continue;
            }
            let manifest = fs::read_to_string(library.join("steamapps").join(format!("appmanifest_{ENSHROUDED_APP_ID}.acf")));
            let build = manifest.ok().and_then(|m| manifest_value(&m, "buildid")).unwrap_or_else(|| "unknown".into());
            return Some(GameInstall { dir, build });
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_manifest_values() {
        let acf = "\"AppState\"\n{\n\t\"appid\"\t\t\"1203620\"\n\t\"buildid\"\t\t\"26430625\"\n}";
        assert_eq!(manifest_value(acf, "buildid").as_deref(), Some("26430625"));
        assert_eq!(manifest_value(acf, "missing"), None);
    }
}
