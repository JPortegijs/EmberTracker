# EmberTracker — Windows 11 (v0.4.0)

A local-first, read-only Enshrouded progress companion. It finds your saves, reads them without ever writing to them, and shows only the progress your saves can prove. Anything the save format doesn't expose is shown as **Unknown**, never as 0%.

## What v0.4.0 reads

Enshrouded 1.0 saves (`character0.ksd`, `world0.ksd`, …) use an **SV2C** container: a table of named sections, each with an `S2BH` block header, optional zstd compression and an XXH3 checksum. (Pre-1.0 saves used a different `KSC1` container; those are detected and reported as unsupported.)

| Category | Measured as | Source | Counts toward overall |
|---|---|---|---|
| Elixir Wells, Shroud Roots | Completed | character knowledge flags, exact totals per biome | Yes |
| Collectibles, weapons, armour, gems, tools, … | Collected (picked up at least once) | character knowledge flags vs. item catalogue | No — catalogue totals may include unobtainable items |
| Recipes | Discovered (seen or crafted) | character knowledge flags | No |
| Map revealed | Discovered | character fog-of-war grid | No — the grid includes unplayable area |
| Character level, XP, skill ranks | Shown as stats | `player_character` | — |
| Flame Shrines, Flame Sanctums, Ancient Spires, Ancient Obelisks | Discovered or completed, exact totals per biome | character knowledge flags | Yes |
| Rescued survivors | Completed, exact total | world save `world_knowledge` flags | No — needs a world save |
| Lore & notes (journal entries) | Discovered, exact total | character knowledge flags | No — some entries come from quests |
| Locations (named map places) | Discovered, exact total | character knowledge flags | No |
| Journal collections (the journal's item sets) | Collected, exact total | character knowledge flags | No — some sets hold event or store items |
| Quests (the journal's quests) | Completed, exact total; quests that share a name count once. A region's own quests count toward its biome; survivor and Flame quests have no biome | character knowledge flags | No |
| Per biome (all eight) | Every category above that has a biome; each row opens the checklist for that biome, and the percentage averages the rows | the same flags, grouped by biome | — |

The **Still to find** page (`/checklist`) lists every entry of every category as a tile with its in-game icon, found or not. It filters by category, biome, status and name. Item categories (weapons, materials and so on) have no biome in the game data, because items come from loot, crafting and terrain; the page says so when a biome filter is active, and the filters live in the URL, so category cards and biome rows link straight to a filtered view.

The overall percentage averages only the categories that count toward it and lists which ones it used. The world save's `world_knowledge` section uses the same layout as the character's knowledge; its other sections are validated and listed. All totals, names and biomes come from the game files (see below).

The app rescans the selected saves every 5 seconds and recalculates when the game writes a new save. A save caught mid-write is retried automatically.

## Prerequisites

- Windows 11, Node.js 20+, WebView2 Runtime (included with Windows 11)
- Rust stable with the MSVC toolchain, plus **Visual Studio Build Tools → Desktop development with C++**

If Rust was installed with the GNU toolchain, switch after installing the Build Tools:

```powershell
rustup toolchain install stable-x86_64-pc-windows-msvc
rustup default stable-msvc
```

## Run, test, build

```powershell
npm install
npm run tauri dev        # desktop app with hot reload
npm run tauri build      # installer in src-tauri/target/release/bundle/

cd crates/ember-save
cargo test               # parser tests (no Tauri or Visual Studio needed)
cargo run --example inspect -- "C:\path\to\character0.ksd" "C:\path\to\world0.ksd"
```

`inspect` prints every section (compression, sizes, checksum) and the full progress report as JSON. It's the quickest way to check the parser against a real save.

## Architecture

- `src/` — React UI with routes `/`, `/collections`, `/progression`, `/exploration`, `/biomes`, `/checklist` and `/saves` (Vite and Tauri both serve `index.html` for unknown paths):
  - `App.tsx` router and providers, `routes.ts` navigation sections and page titles
  - `api/` typed wrappers around the Tauri commands
  - `state/SavesContext.tsx` scanning, analysis, save selection and the change watcher, shared through `useSaves()`
  - `state/GameDataContext.tsx` follows the game data job, re-analyses when a new catalogue arrives and serves icon URLs
  - `layout/` app shell: sidebar, top bar, page heading
  - `pages/` one component per route
  - `components/` reusable UI (category cards and rows, badges, progress bars, save file rows, empty state)
  - `lib/` formatting and `localStorage` helpers, `types/` report types
  - `styles/` plain CSS with BEM class names (`.block__element--modifier`), imported through `main.css` in layers: `settings/` (tokens), `generic/` (reset, scrollbar, keyframes), `base/` (document defaults), `components/`, `layout/` (app shell), `pages/` (one block per route) and `utilities/` (`u-` prefix). `boot.css` styles the loader in `index.html` that shows until React mounts. No inline styles: dynamic values go through element attributes (`<progress value>`, SVG `stroke-dasharray`).
- `src-tauri/src/lib.rs` — Tauri commands: `scan_saves` (Steam via registry and default paths, local saves, custom folder), `analyse_saves`, `file_stamps` (change detection), `game_data_status` and `retry_game_data`.
- `crates/ember-save/` — standalone, read-only parser:
  - `container.rs` SV2C container, checksums, zstd sections
  - `character.rs` name, level/XP/skills, knowledge flags, fog of war
  - `progress.rs` categories and the Collected / Discovered / Completed / Unknown model
  - `catalog.rs` + `catalog/catalog.json` catalogue of items, recipes, wells, roots, places, survivors and lore

- `crates/ember-gamedata/` — builds the catalogue and item icons from the player's installed game:
  - `steam.rs` finds Steam, its libraries, the game and its Steam build
  - `tools.rs` downloads the EML tools, checked against fixed checksums
  - `extract.rs` streams the needed resources from `kfc-parser` and runs the export mod in `eml-mod/`
  - `builder.rs` turns the resources into `catalog.json`
- `src-tauri/src/gamedata.rs` — the background job that keeps that data in step with the game.

## Game data

The catalogue and item icons come from the player's own copy of Enshrouded, so they always match the installed version and the game's artwork never ships with the app. Nothing needs to be run by hand. On start, and every ten minutes, the app compares the game's Steam build with the stored data. When they differ, or there's no data yet, it rebuilds it in the background. This takes about a minute and the top bar shows progress. If the game is running it waits until it's closed, because EML needs the game files unlocked. Until the first run finishes, and on PCs without the game, the app uses the catalogue embedded in `ember-save` and shows generic icons.

A refresh:

1. Downloads `kfc-parser.exe` and `emm.exe` from [Enshrouded Mod Loader](https://github.com/Brabb3l/kfc-parser) (EML) v0.2.0 once, checking both checksums.
2. Streams the nine resource types the catalogue needs from `kfc-parser unpack --stdout`, without writing them to disk.
3. Runs the read-only export mod (`crates/ember-gamedata/eml-mod`) with `emm.exe`. It writes the English text table (text IDs are the FNV-1a hash of a text GUID's bytes) and item icons: the 64 px mip of each item's BC7 `UiTextureResource`, which has the same GUID as `ItemInfo.objectId`.
4. Builds and checks the catalogue, then stores it with the icons it uses in `%LOCALAPPDATA%\com.embertracker.desktop\gamedata\versions\<build>-<time>\`. The `current` file names the version in use, and older versions are removed.

Neither tool changes game data; `emm.exe` runs without `--patch`. EML adds `enshrouded.kfc.bak`, `.cache\` and `mods\` to the game folder; the refresh removes whatever it added, and only removes the `.bak` copy when it's identical to the game's file.

The embedded fallback catalogue (`crates/ember-save/catalog/catalog.json`) is regenerated the same way. With Enshrouded installed and closed:

```powershell
cargo run --release --manifest-path crates\ember-gamedata\Cargo.toml --example update-catalog   # add -- "<Enshrouded folder>" if Steam can't find it
cd crates\ember-save; cargo test
```

It prints totals per kind and biome and how many IDs from the previous catalogue are still present; check both before committing.

Where things live (Steam build 26430625):

- `GameKnowledgeResource`: every knowledge flag (`playerKnowledge`, `worldKnowledge`) and the skill-point flags of roots and wells (`skillPoints`).
- `SceneResource` (`509feadb…`): `questEntities` are placed objects (shrines, sanctums, roots, wells, obelisks, lore notes, survivors) with their position, the flags they unlock and their `TemplateResource`, whose `name` says what the object is. `questItems` are placed items.
- `BiomeMapResource`: a 1280 × 1280 grid of biomes at 8 m per cell; positions are fixed-point at 2³² per metre. The internal biome names map to the in-game ones as follows: Grassland is Springlands, Deepforest is Revelwood, TallTrees is Blackmire, Steppes is Nomad Highlands, Desert is Kindlewastes, ColdHeights is Albaneve Summits, Wetland is Veilwater Basin and AncientLand is Cinder's Cradle.
- `ItemInfo`, `ItemKnowledgeResource` and `RecipeRegistryResource` hold items and recipes. `NpcCollection` holds survivors with their rescue flag, and `JournalRegistryResource` holds quests, lore entries (`collections`) and collection sets. Completing a quest sets a character knowledge flag whose id is the quest's `entryId`, so quests don't need the step conditions (`GameKnowledgeQueryResourceDb` queries, some of which read world state) to be evaluated.

How the builder recognises things:

- Wells and roots share one object; `skillPoints` gives 3 points for a well and 1 for a root. Their biome comes from the biome map.
- Flame Shrines are `8kMapLabel_general_FlameShrine*` templates and Flame Sanctums are `8kMapLabel_<biome>_FlameTemple_*`. Obelisks are `prop_ancient_obelisk_*`. These take their biome from the template name, because a few sit just across a biome border.
- Ancient Spires are the `MapMarker_Tower_*_FastTravel` markers. Their "top reached" flag is the last character-only flag that the spire's `MapLabel_general_Tower_*` doesn't also set.
- Lore entries are journal collection entries with a simple flag requirement, placed by the object that sets the flag.
- Locations are `8kMapLabel_*` objects with a display name (their `LocaTagComponent`), minus the kinds above.
- Journal collection items come from `itemSetCategories`. Biome sets are named after their biome, and clothes categories carry it in the category name ("Clothes - Revelwood"). Entries whose completion is a game query are skipped.
- Each marker records whether its flag lives in the character save, the world save, or both (`scope`).

## Save locations

- Steam Cloud: `<Steam>\userdata\<SteamID>\1203620\remote` (Steam's folder is read from the registry)
- Local: `%USERPROFILE%\Saved Games\keen games\Enshrouded\default`
- Legacy pre-1.0: `%USERPROFILE%\Saved Games\Enshrouded`
- Any other folder via the custom folder field (for example, copies from another PC)

## Safety principles

1. Never modify original saves; files are only opened for reading.
2. Treat unknown fields as unknown, not incomplete.
3. Report checksum mismatches and unrecognised layouts instead of guessing.
4. Version the catalogue against game builds.

## Credits

Save-format research comes from two MIT-licensed community projects: [Enshrouded-Save-Editor](https://github.com/nicolasferreiraxn/Enshrouded-Save-Editor) by Nicolas Ferreira and [Enshrouded Save Editor](https://codeberg.org/Kimikozi/enshrouded-save-editor) by Kimikozi. Catalogue data is extracted with [Enshrouded Mod Loader](https://github.com/Brabb3l/kfc-parser) by Brabb3l. Game data belongs to Keen Games.

Unofficial fan-made project; not affiliated with Keen Games or Enshrouded.
