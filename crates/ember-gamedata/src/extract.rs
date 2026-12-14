//! Running the EML tools against the game folder.

use std::{
    fs,
    io::{BufRead, BufReader, Read},
    path::{Path, PathBuf},
    process::Stdio,
    thread,
};

use crate::tools::{hidden_command, Tools};

/// The resource types the catalogue is built from.
pub const RESOURCE_TYPES: [&str; 14] = [
    "keen::SkillTreeResource",
    "keen::ItemInfo",
    "keen::ItemKnowledgeResource",
    "keen::RecipeRegistryResource",
    "keen::GameKnowledgeResource",
    "keen::BiomeMapResource",
    "keen::ecs::TemplateResource",
    "keen::ecs::DefaultInventoryResource",
    "keen::SceneResource",
    "keen::SceneEntityChunkResource",
    "keen::NpcCollection",
    "keen::JournalRegistryResource",
    "keen::GameKnowledgeQueryResourceDb",
    "keen::MapMarkerRegistryResource",
];

const MOD_ID: &str = "embertracker_export";
const MOD_JSON: &str = include_str!("../eml-mod/mod.json");
const MOD_LUA: &str = include_str!("../eml-mod/mod.lua");

/// The type of a resource line from `kfc-parser unpack --stdout`. Nested components carry a
/// `$type` too, but the resource's own comes last.
fn resource_type(line: &str) -> Option<&str> {
    const KEY: &str = "\"$type\":\"";
    let start = line.rfind(KEY)? + KEY.len();
    let len = line[start..].find('"')?;
    Some(&line[start..start + len])
}

fn tail(bytes: &[u8]) -> String {
    let text = String::from_utf8_lossy(bytes);
    let lines: Vec<&str> = text.lines().filter(|l| !l.trim().is_empty()).collect();
    lines[lines.len().saturating_sub(5)..].join(" / ")
}

/// Streams every resource of [`RESOURCE_TYPES`] to `on_resource` as (type, JSON) without writing
/// them to disk. `work` is the working directory, where kfc-parser keeps its type cache.
pub fn unpack(
    tools: &Tools,
    game: &Path,
    work: &Path,
    mut on_resource: impl FnMut(&str, &str) -> Result<(), String>,
) -> Result<(), String> {
    let filter = RESOURCE_TYPES.iter().map(|t| format!("t{t}")).collect::<Vec<_>>().join(",");
    let mut child = hidden_command(&tools.kfc_parser)
        .args(["unpack", "-g"])
        .arg(game)
        .args(["-f", &filter, "-s"])
        .current_dir(work)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("couldn't start kfc-parser: {e}"))?;
    let mut stderr = child.stderr.take().expect("stderr is piped");
    let errors = thread::spawn(move || {
        let mut bytes = Vec::new();
        let _ = stderr.read_to_end(&mut bytes);
        bytes
    });

    let mut result = Ok(());
    for line in BufReader::new(child.stdout.take().expect("stdout is piped")).lines() {
        let line = match line {
            Ok(l) => l,
            Err(e) => {
                result = Err(format!("couldn't read kfc-parser output: {e}"));
                break;
            }
        };
        if let Some(ty) = resource_type(&line) {
            if let Err(e) = on_resource(ty, &line) {
                result = Err(e);
                break;
            }
        }
    }
    if result.is_err() {
        let _ = child.kill();
    }
    let status = child.wait().map_err(|e| e.to_string())?;
    let errors = errors.join().unwrap_or_default();
    result?;
    if !status.success() {
        return Err(format!("kfc-parser failed ({status}): {}", tail(&errors)));
    }
    Ok(())
}

/// What existed in the game folder before EML ran, so only what it added is removed afterwards.
struct Footprint {
    game: PathBuf,
    cache: bool,
    mods: bool,
    backup: bool,
}

impl Footprint {
    fn take(game: &Path) -> Self {
        Footprint {
            game: game.to_path_buf(),
            cache: game.join(".cache").exists(),
            mods: game.join("mods").exists(),
            backup: game.join("enshrouded.kfc.bak").exists(),
        }
    }

    /// Removes the mod and whatever EML created. The `.kfc.bak` copy is only removed when it's
    /// identical to the game's file, so a real backup is never lost.
    fn restore(&self) {
        let mods = self.game.join("mods");
        let _ = fs::remove_dir_all(mods.join(MOD_ID));
        if !self.mods && fs::read_dir(&mods).is_ok_and(|mut d| d.next().is_none()) {
            let _ = fs::remove_dir(&mods);
        }
        if !self.cache {
            let _ = fs::remove_dir_all(self.game.join(".cache"));
        }
        let backup = self.game.join("enshrouded.kfc.bak");
        if !self.backup {
            if let (Ok(a), Ok(b)) = (fs::read(&backup), fs::read(self.game.join("enshrouded.kfc"))) {
                if a == b {
                    let _ = fs::remove_file(&backup);
                }
            }
        }
    }
}

/// Runs the export mod, which writes `translations-en.json` and `icons/<objectId>.png` to `out`.
/// The game folder is left as it was found.
pub fn export(tools: &Tools, game: &Path, out: &Path) -> Result<(), String> {
    fs::create_dir_all(out).map_err(|e| format!("couldn't create {}: {e}", out.display()))?;
    let footprint = Footprint::take(game);
    let result = (|| {
        let mod_dir = game.join("mods").join(MOD_ID);
        let _ = fs::remove_dir_all(&mod_dir);
        fs::create_dir_all(mod_dir.join("src")).map_err(|e| format!("couldn't install the export mod: {e}"))?;
        fs::write(mod_dir.join("mod.json"), MOD_JSON).map_err(|e| format!("couldn't install the export mod: {e}"))?;
        fs::write(mod_dir.join("src").join("mod.lua"), MOD_LUA).map_err(|e| format!("couldn't install the export mod: {e}"))?;
        let output = hidden_command(&tools.emm)
            .args(["run", "-g"])
            .arg(game)
            .args(["--export", "--force"])
            .arg("--export-directory")
            .arg(out)
            .current_dir(out)
            .output()
            .map_err(|e| format!("couldn't start emm: {e}"))?;
        if !output.status.success() {
            return Err(format!("the export failed ({}): {}", output.status, tail(&[output.stdout, output.stderr].concat())));
        }
        if !out.join("translations-en.json").is_file() {
            return Err(format!("the export wrote no text table: {}", tail(&output.stdout)));
        }
        Ok(())
    })();
    footprint.restore();
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_resource_type_after_nested_ones() {
        let line = r#"{"components":[{"$type":"keen::ecs::CurrentTransform"}],"$type":"keen::ecs::TemplateResource","$guid":"x"}"#;
        assert_eq!(resource_type(line), Some("keen::ecs::TemplateResource"));
        assert_eq!(resource_type("{}"), None);
    }
}
