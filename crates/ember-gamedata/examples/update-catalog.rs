//! Rebuilds the catalogue bundled with the app (crates/ember-save/catalog/catalog.json) from the
//! installed game, and compares it with the previous one. Close Enshrouded first.
//!
//! cargo run --release --example update-catalog [-- <game folder>]

use std::{collections::HashSet, env, fs, path::PathBuf};

use ember_gamedata::{find_game, refresh, GameInstall};

fn main() -> Result<(), String> {
    let repo = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("..");
    let game = match env::args().nth(1) {
        Some(dir) => GameInstall { dir: dir.into(), build: "unknown".into() },
        None => find_game().ok_or("Enshrouded not found; pass the game folder")?,
    };
    if ember_gamedata::game_running() {
        return Err("close Enshrouded first".into());
    }
    println!("Game: {} (build {})", game.dir.display(), game.build);

    let data_dir = repo.join(".gamedata");
    let refreshed = refresh(&game, &data_dir, &|step| println!("{step:?}"))?;
    let built = &refreshed.build;

    let out = repo.join("crates").join("ember-save").join("catalog").join("catalog.json");
    let previous: Option<serde_json::Value> = fs::read_to_string(&out).ok().and_then(|s| serde_json::from_str(&s).ok());
    fs::write(&out, &built.json).map_err(|e| e.to_string())?;

    for (kind, biomes) in &built.counts {
        let total: usize = biomes.values().sum();
        let parts: Vec<String> = biomes.iter().map(|(b, n)| format!("{b} {n}")).collect();
        println!("{kind:>12} {total:>5}  {}", parts.join(", "));
    }
    let c = &refreshed.stored.catalog;
    println!(
        "Wrote {} knowledge entries, {} rewards and {} markers ({} icons) to {}",
        c.knowledge.len(),
        c.rewards.len(),
        c.markers.len(),
        built.used_icons.len(),
        out.display()
    );

    if let Some(prev) = previous {
        let ids = |key: &str, field: &dyn Fn(&serde_json::Value) -> Option<u64>| -> Vec<u64> {
            prev[key].as_array().map_or(Vec::new(), |a| a.iter().filter_map(field).collect())
        };
        let old: Vec<u64> =
            [ids("knowledge", &|k| k[0].as_u64()), ids("rewards", &|r| r["id"].as_u64()), ids("markers", &|m| m["id"].as_u64())].concat();
        let gone: Vec<u64> = old.iter().copied().filter(|id| !built.ids.contains(&(*id as u32))).collect();
        let unique: HashSet<_> = gone.iter().collect();
        println!(
            "Previous catalogue: {} of {} ids are still present{}",
            old.len() - gone.len(),
            old.len(),
            if unique.is_empty() { String::new() } else { format!("; missing {gone:?}") }
        );
    }
    Ok(())
}
