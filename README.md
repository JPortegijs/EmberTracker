# EmberTracker — Windows 11 (v0.17.3)

A local-first, read-only Enshrouded progress companion. It finds your saves, reads them without ever writing to them, and shows only the progress your saves can prove. Anything the save format doesn't expose is shown as **Unknown**, never as 0%.

## What v0.17.3 reads

Enshrouded 1.0 saves (`character0.ksd`, `world0.ksd`, …) use an **SV2C** container: a table of named sections, each with an `S2BH` block header, optional zstd compression and an XXH3 checksum. (Pre-1.0 saves used a different `KSC1` container; those are detected and reported as unsupported.)

| Category | Measured as | Source | Counts toward overall |
|---|---|---|---|
| Elixir Wells, Shroud Roots | Completed | character knowledge flags, exact totals per biome | Yes |
| Collectibles, weapons, armor, gems, tools, … | Collected (picked up at least once); event, DLC and Twitch-drop items only count toward the total once found | character knowledge flags vs. item catalog | No — catalog totals may include unobtainable items |
| Recipes | Discovered (seen or crafted) | character knowledge flags | No |
| Map revealed | Discovered, overall and per biome | character fog-of-war grid against the game's biome map | No — the grid includes unplayable area |
| Character level, XP, learned skills by name | Shown as stats | `player_character`, named from the skill tree | — |
| World name, bases, last saved | World name and bases shown as stats; last saved is read but not shown | world save `world_metadata` and its `base00`, `base01`, … sections | — |
| Flame Altars | Position and level of each base's altar, used by the build planner | each `baseNN` section: the base's GUID, then its build zone's lowest and highest corners as u32 voxel coordinates (x, height, z) at 0.5 m; the zone is a cube around the altar, 40 m a side per level. The altar's name comes from `custom_strings` (a u32 count, then a u64 id, u32 length and UTF-8 text per string), through the altar entity in an `entity_chunkNN` section: the base's GUID, a u8 level and the u64 id of its name, 0 when it hasn't been renamed | — |
| Buildings | The 2 m cells of each altar's zone with building blocks, and how high they reach, under the build planner's grid | each `baseNN` section's voxel block after the zone: a u32 size, a u8 (6), 256 material GUIDs, then 32³ voxel chunks of 8³ bricks. Mixed bricks are a bitstream of material and fill runs read from the front, with the values popped from the back (see `voxels.rs`); materials from 128 up are building blocks | — |
| Flame Shrines, Flame Sanctums, Ancient Spires, Ancient Obelisks | Discovered or completed, exact totals per biome | character knowledge flags | Yes |
| Rescued survivors | Completed, exact total | world save `world_knowledge` flags | No — needs a world save |
| Lore & notes (journal entries) | Discovered, exact total | character knowledge flags | No — some entries come from quests |
| Locations (named map places) | Discovered, exact total | character knowledge flags | No |
| Journal collections (the journal's item sets) | Collected, exact total | character knowledge flags | No — some sets hold event or store items |
| Quests (the journal's quests) | Completed, exact total; quests that share a name count once, and a quest whose goal was reached before it was given counts too. A region's own quests count toward its biome; survivor and Flame quests have no biome | character knowledge flags; world flags for some goals | No |
| Per biome (all eight) | Every category above that has a biome; each row opens the collections for that biome, and the percentage averages the rows. The share of the biome's map uncovered is shown beside it, not averaged in | the same flags, grouped by biome | — |

The **Collections** page (`/collections`) lists every entry of every category as a tile with its in-game icon, found or not, with a note on how each category is measured. It filters by category, biome, status and name. An item, and a recipe for it, only has a biome when the game places the item in the world or lists it in a journal set; the rest come from loot, crafting and terrain, and the page says so when a biome filter is active. The filters live in the URL, so biome rows and detail pages link straight to a filtered view. The old `/checklist`, `/progression` and `/exploration` routes redirect here.

Every tile opens a **detail page** (`/entry/<category>/<id>`) with what the game files say about it: an item's description, lore, "where to get it" hint, rarity, level, variants (picked up, used, inspected), the recipes that make it with their ingredients and station, the journal sets it belongs to and the recipes it's used in; a quest's giver, recommended level, description and steps; a lore entry's text and collection; a survivor's crafting station. Anything with a place in the world shows it on a small map. Ingredients and related entries link to their own pages.

The **Map** page (`/map`) draws the biome map, brightened where the character has cleared the fog, with a marker for every entry that has a place, found or not. Once the game data has been extracted from the installed game, the map also shows the terrain from the in-game map's height map: hill shading, contour lines and the sea. Zoomed in close, it switches to the in-game map's detail height, at 1 m per pixel, which shows paths, rocks, ruins and buildings. Biome names are written on the map when zoomed out, and marker names appear once you've zoomed in far enough that they don't crowd. Landmarks help you find your way whatever the filters show: Ancient Spires, Flame Sanctums, Flame Shrines and obelisks are always shown with the game's own map marker icons, and named places get their in-game icon once you zoom in and their name when you zoom in close (without extracted game data they're drawn as plain symbols); the side panel can hide them. The small map on detail pages shows them too. The page filters by category, status and name ("Find a place" zooms to the matches), zooms with the mouse wheel and opens an entry's page when you select its marker. Items whose debug name marks them as event, DLC, Twitch-drop or test items (`TwitchDrop`, `DLC`, `Halloween`, `Christmas`, `_Debug_`, `UNUSED`, `Test_…`, `…_TEST`) are tagged and left out of "To find" until found; a name only counts as one when all its variants are.

The **Character** page (`/character`) opens from the character card at the top of the sidebar. It shows the character's level, experience, bases and when the world was last saved, the skills learned with their ranks, and the plans kept for it. The sidebar collapses to icons with the button on its edge; the choice is remembered, and narrow windows start collapsed. The **storage plan** (`/character/storage`) is one of them: numbered chests shown in colored rows that scroll sideways, each chest split into sections. Every storable item (materials, gear, ammunition, food, building pieces, seedlings, instruments, collectibles, gems and tools) has exactly one chest. It searches by item, section or chest name and dims the items this character hasn't picked up yet. The plan is your own: the first visit offers a ready-made plan, an empty plan, or an exported file. The ready-made plan, Mixed chest sizes, is in `src/lib/storageTemplate.ts`: a small chest per kind of material, from Wood & Plants to Overflow & Unsorted, where no sorted chest needs more than the 72 slots of an Enormous Magic Chest to hold one of everything it takes (only Building Blocks is a few over; a test checks this against the game's item list). Weapons, armor, accessories (rings and backpacks) and decor go in a Gear & Overflow row. **Edit plan** works on a copy, kept only when saved, and can also load the ready-made plan or an export in place of the current one. Its overview changes rows (name, icon, color) and orders, adds and deletes chests, each shown as a summary card; selecting a chest opens it on a page of its own. There its sections, their items and rules are laid out in full beside an item list to search by name or debug name, filter by category and narrow to the items no chest takes yet; selecting an item names it in the chosen section, moving it out of any other. Sections name items as the game shows them, and rules take the items of one category whose debug name (sent as `code` on item entries) matches a case-insensitive regular expression, sorted by tier; each rule shows what it matches in the loaded save. An item goes into the first chest that names it, then the first rule that takes it; anything left goes into the chest marked as the catch-all, or into a "Not in a chest yet" list when there's none. **Export** saves the plan as a file to share or import elsewhere. The plan is kept in `localStorage` for all characters (`src/lib/storagePlan.ts`).

The **build planner** (`/character/build`) is the other plan: a top-down grid of a Flame Altar's build zone, with the altar in the middle and north up. The altar level (1 to 4) sets the zone to 40, 80, 120 or 160 m a side, and each cell is 2 m, the size of the game's foundations and walls. Home, path, farmland, water and garden tiles are painted with a brush or a rectangle; the eraser, or dragging with the right button, clears them. Survivors are dragged from the side panel onto a cell to mark their home, shown with the portrait from the game data, and dragged again to move them or off the grid (or right-clicked) to take them out; a survivor housed at another altar says so. Plans from before the floor and workspace tiles were dropped have those cells turned into homes; wall and door cells are removed. Strokes can be undone, the side panel shows the area of each tile and where the pointer is from the altar, and cells outside a lowered zone are kept for when it's raised again. With a world save selected, the page opens on a map that shows only the world's Flame Altars, read from the save with their levels and the names you gave them; unnamed altars are named after the closest landmark. Each altar opens its own plan (`/character/build/<base GUID>`), which starts at the altar's level and has the terrain around it behind the grid: the in-game map's detail height where the game data has been extracted, with the area outside the zone dimmed and the zones of other altars nearby drawn as dashed squares. The terrain can be shown faint, clear or not at all. What you've built in the zone is drawn under the tiles too, read from the save's voxels: every 2 m cell with building blocks in it, lighter the higher it reaches, with the height under the pointer in the side panel; it can be hidden. A free plan (`/character/build/free`), not tied to an altar, is what the page shows without a world save. Plans are kept in `localStorage`, one per world and altar; Export saves the open plan as a JSON file in the downloads folder, and Import replaces the open plan with one (undoably), so a plan can move to another PC; the model lives in `src/lib/buildPlan.ts` and the altar names in `src/lib/altars.ts`.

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
npm run tauri build      # installer in target/release/bundle/

npm test                 # interface tests (Vitest)
npm run lint             # ESLint
npm run format           # Prettier; `cargo fmt --all` for the Rust code

cargo test --workspace   # parser, game data and app tests
cargo clippy --workspace --all-targets
cargo run -p ember-save --example inspect -- "C:\path\to\character0.ksd" "C:\path\to\world0.ksd"
```

The three crates (`src-tauri`, `crates/ember-save`, `crates/ember-gamedata`) form one Cargo workspace with a shared `Cargo.lock`, `target/` folder and version. `inspect` prints every section (compression, sizes, checksum) and the full progress report as JSON. It's the quickest way to check the parser against a real save.

Every push to `main` and every pull request runs `.github/workflows/ci.yml`: Prettier and rustfmt checks, ESLint and Clippy (warnings fail the build), the type check and interface build, and the Vitest and Cargo tests. Pushing a `v*` tag runs `release.yml`, which runs the same checks and then publishes the installer as a GitHub release.

To release, run `npm run version:set X.Y.Z`. It sets the version in `package.json`, `package-lock.json`, the workspace `Cargo.toml` (which the crates and the installer take it from) and the two version lines at the top of this README, and updates `Cargo.lock`. Commit it as "Release vX.Y.Z", tag it `vX.Y.Z` and push the commit and the tag.

## Architecture

- `src/` — React UI with routes `/`, `/collections`, `/biomes`, `/map`, `/entry/:category/:id`, `/character`, `/character/storage`, `/character/build` and `/settings` (save files; `/saves` redirects there) (Vite and Tauri both serve `index.html` for unknown paths):
  - `App.tsx` router and providers, `routes.ts` navigation sections and page titles
  - `api/` typed wrappers around the Tauri commands
  - `state/SavesContext.tsx` scanning, analysis, save selection and the change watcher, shared through `useSaves()`
  - `state/GameDataContext.tsx` follows the game data job, re-analyzes when a new catalog arrives and serves icon URLs
  - `layout/` app shell: sidebar, page heading, and footer (with game data progress and the save watcher)
  - `pages/` one component per route
  - `components/` reusable UI (the overview's ember dial and gauges, biome cards, entry tiles, the zoomable map, badges, progress bars, save file rows, empty state)
  - `lib/` formatting and `localStorage` helpers, the map image, the storage plan and the build planner's model (`buildPlan.ts`) and undo history (`buildHistory.ts`), `types/` report types. The map's pixels (`mapRender.ts`) are drawn in a Web Worker (`mapWorker.ts`): the terrain twice, uncovered and in the fog, once per game data generation, and the save's fog as a mask between the two, so a new save only redraws the mask. `mapImage.ts` caches both and hands them to the map. Pure logic has Vitest tests next to it (`*.test.ts`)
  - `styles/` plain CSS with BEM class names (`.block__element--modifier`), imported through `main.css` in layers: `settings/` (tokens), `generic/` (reset, scrollbar, keyframes), `base/` (document defaults), `components/`, `layout/` (app shell), `pages/` (one block per route) and `utilities/` (`u-` prefix). `boot.css` styles the loader in `index.html` that shows until React mounts. No inline styles: dynamic values go through element attributes (`<progress value>`, SVG `stroke-dasharray`, the map's `viewBox`).
- `src-tauri/src/lib.rs` — Tauri commands: `scan_saves` (Steam via registry and default paths, local saves, custom folder), `analyze_saves`, `entry_detail` and `map_grid` (both from the flags of the last analysis; the map is sent as raw bytes), `map_terrain` (the stored height map as raw bytes), `map_detail` (one stored detail height tile as raw BC4), `file_stamps` (change detection), `game_data_status`, `retry_game_data`, and `time_format`, the Windows regional format (`regional.rs`), which dates and times follow because the WebView uses the display language.
- Pages render inside an error boundary (`components/ErrorBoundary.tsx`), so a page that fails shows the error with a way back instead of a blank window.
- `crates/ember-save/` — standalone, read-only parser:
  - `container.rs` SV2C container, checksums, zstd sections
  - `character.rs` name, level/XP/skills, knowledge flags, fog of war
  - `world.rs` world name, last-saved time, bases and their Flame Altars
  - `voxels.rs` the voxels of a base's build zone, decoded into the cells the player has built on
  - `progress.rs` categories and the Collected / Discovered / Completed / Unknown model
  - `detail.rs` one entry's detail page; `map.rs` the fog grid against the biome map
  - `catalog.rs` + `catalog/catalog.json` catalog of items, recipes, wells, roots, places, survivors and lore, with descriptions, recipe ingredients, positions, skills and the biome map

- `crates/ember-gamedata/` — builds the catalog and item icons from the player's installed game:
  - `steam.rs` finds Steam, its libraries, the game and its Steam build
  - `tools.rs` downloads the EML tools, checked against fixed checksums
  - `extract.rs` streams the needed resources from `kfc-parser` and runs the export mod in `eml-mod/`
  - `builder.rs` turns the resources into `catalog.json`
- `src-tauri/src/gamedata.rs` — the background job that keeps that data in step with the game.

## Game data

The catalog and item icons come from the player's own copy of Enshrouded, so they always match the installed version and the game's artwork never ships with the app. Nothing needs to be run by hand. On start, and every ten minutes, the app compares the game's Steam build with the stored data. When they differ, or there's no data yet, it rebuilds it in the background. This takes about a minute and the footer shows progress. If the game is running it waits until it's closed, because EML needs the game files unlocked. Until the first run finishes, and on PCs without the game, the app uses the catalog embedded in `ember-save` and shows generic icons.

A refresh:

1. Downloads `kfc-parser.exe` and `emm.exe` from [Enshrouded Mod Loader](https://github.com/Brabb3l/kfc-parser) (EML) v0.2.0 once, checking both checksums.
2. Streams the eleven resource types the catalog needs from `kfc-parser unpack --stdout`, without writing them to disk.
3. Runs the read-only export mod (`crates/ember-gamedata/eml-mod`) with `emm.exe`. It writes the English text table (text IDs are the FNV-1a hash of a text GUID's bytes) and item icons: the 64 px mip of each item's BC7 `UiTextureResource`, which has the same GUID as `ItemInfo.objectId`, and the map marker icons named in the `MapMarkerRegistryResource` (uncompressed RGBA, 32 to 128 px). It also writes the in-game map's height map (`map/height.bin`), which is drawn as the map's terrain, and its detail height tiles (`map/detail/<x>-<y>.bc4`), drawn when zoomed in close.
4. Builds and checks the catalog, then stores it with the icons it uses, the height map and the detail tiles in `%LOCALAPPDATA%\com.embertracker.desktop\gamedata\versions\<build>-<time>\`. The `current` file names the version in use, and older versions are removed. A version's `data-version` file records what the export produced; when the app expects more (`DATA_VERSION` in `crates/ember-gamedata/src/lib.rs`), the data is extracted again.

Neither tool changes game data; `emm.exe` runs without `--patch`. EML adds `enshrouded.kfc.bak`, `.cache\` and `mods\` to the game folder; the refresh removes whatever it added, and only removes the `.bak` copy when it's identical to the game's file.

The embedded fallback catalog (`crates/ember-save/catalog/catalog.json`) is regenerated the same way. With Enshrouded installed and closed:

```powershell
cargo run --release --manifest-path crates\ember-gamedata\Cargo.toml --example update-catalog   # add -- "<Enshrouded folder>" if Steam can't find it
cargo test -p ember-save
```

It prints totals per kind and biome and how many IDs from the previous catalog are still present; check both before committing.

Where things live (Steam build 26430625):

- `GameKnowledgeResource`: every knowledge flag (`playerKnowledge`, `worldKnowledge`) and the skill-point flags of roots and wells (`skillPoints`).
- `SceneResource` (`509feadb…`): `questEntities` are placed objects (shrines, sanctums, roots, wells, obelisks, lore notes, survivors) with their position, the flags they unlock and their `TemplateResource`, whose `name` says what the object is. `questItems` are placed items.
- `BiomeMapResource`: a 1280 × 1280 grid of biomes at 8 m per cell, row r covering z from 8r m; positions are fixed-point at 2³² per meter, with x growing eastwards and z northwards. The character's `fogofwar` section (a 13-byte header, then 1280 × 1280 cells, revealed above 127) is the same grid stored north first, so fog row r is biome row 1279 − r; every discovered location sits on a revealed cell. The internal biome names map to the in-game ones as follows: Grassland is Springlands, Deepforest is Revelwood, TallTrees is Blackmire, Steppes is Nomad Highlands, Desert is Kindlewastes, ColdHeights is Albaneve Summits, Wetland is Veilwater Basin and AncientLand is Cinder's Cradle.
- `UiMapResource` (`01bcbd07…`): the in-game map, drawn by a shader. Its `UiTextureResource` part `_map_shader_parameters_baseHeight` is a 1280 × 1280 R16 height map on the same grid, stored north first (values about 8,400 to 38,700). The sea is the most common height (9,098) and everything below it. The 10 × 10 `DetailHeight(x,y)` tiles (BC4 without mips, 1024 × 1024, 1 m per pixel; x from the west, y from the south, pixels north first) are the fine relief on top of it: 127 is the height map's own height. The scale isn't known; EmberTracker draws each step as 6 height map units, chosen by eye. The `FogZone` tiles (BC5) aren't used.
- `MapMarkerRegistryResource`: map marker types keyed by the FNV-1a hash of a marker type GUID (the same hash as text IDs), each with an `icon.image` `UiTextureResource`. A template's `keen::ecs::MapMarker` component names its `markerType`, so spires, shrines, sanctums and locations get their icon from their own template. Obelisks have no marker of their own and take the icon of the marked object within 40 m.
- `ItemInfo`, `ItemKnowledgeResource` and `RecipeRegistryResource` hold items and recipes. `NpcCollection` holds survivors with their rescue flag, and `JournalRegistryResource` holds quests, lore entries (`collections`) and collection sets. Completing a quest sets a character knowledge flag whose id is the quest's `entryId`. A quest whose goal was reached before it was given never gets that flag, and the game won't give it any more. Its last step's completion condition, a `GameKnowledgeQueryResourceDb` query, is usually an AND of knowledge flags that includes the quest's own "started" flag. Without that flag, the rest is the quest's `objective` in the catalog, which counts the quest as done when all of it is set in either save. Queries that read anything other than flags (world state, counts, NPC actions) give no objective; that's 75 of the 186 quests in build 27063612.
- `ItemInfo` also has the item's `description`, `lore` and `acquisitionHint` texts, `rarity` (unless `generateRarity` rolls it on loot) and `itemLevelRange`. Recipes list `input` item stacks and a `workshopId`, which matches the `workshopId` of the survivor who brings that station. `SkillTreeResource` names every skill node; the node ids are the ones in `player_character`.
- `world_metadata` holds the world's last-saved time as unix seconds right after the signature, before the name.
- Not read yet: the Flame level (quest steps raise it through game queries rather than a flag), total playtime (a counter in the character save looks like it, but isn't verified) and inventory contents.

How the builder recognizes things:

- Wells and roots share one object; `skillPoints` gives 3 points for a well and 1 for a root. Their biome comes from the biome map.
- Flame Shrines are `8kMapLabel_general_FlameShrine*` templates and Flame Sanctums are `8kMapLabel_<biome>_FlameTemple_*`. Obelisks are `prop_ancient_obelisk_*`. These take their biome from the template name, because a few sit just across a biome border.
- Ancient Spires are the `MapMarker_Tower_*_FastTravel` markers. Their "top reached" flag is the last character-only flag that the spire's `MapLabel_general_Tower_*` doesn't also set.
- Lore entries are journal collection entries with a simple flag requirement, placed by the object that sets the flag.
- Locations are `8kMapLabel_*` objects with a display name (their `LocaTagComponent`), minus the kinds above and the Shroud Root and Elixir Well labels (`FogWellPlant`, `ElixirWell`), which duplicate the roots and wells.
- Places without a name of their own (shrines, sanctums, wells, roots) and locations that share a name ("Cave Passage") are named after the nearest landmark in their biome, a location whose name is unique: "Flame Shrine near Rookmore". Names that still repeat get "(1)", "(2)" from south to north. Obelisks take the title of the lore entry whose flag they set.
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
3. Report checksum mismatches and unrecognized layouts instead of guessing.
4. Version the catalog against game builds.

Network use: the game data refresh downloads EML once (see Game data); nothing else goes online. No save data ever leaves the PC.

## License

EmberTracker is released under the [MIT license](LICENSE).

## Credits

Save-format research comes from two MIT-licensed community projects: [Enshrouded-Save-Editor](https://github.com/nicolasferreiraxn/Enshrouded-Save-Editor) by Nicolas Ferreira and [Enshrouded Save Editor](https://codeberg.org/Kimikozi/enshrouded-save-editor) by Kimikozi. Catalog data is extracted with [Enshrouded Mod Loader](https://github.com/Brabb3l/kfc-parser) by Brabb3l. Game data belongs to Keen Games.

Unofficial fan-made project; not affiliated with Keen Games or Enshrouded.
