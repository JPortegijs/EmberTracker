# EmberTracker — Windows 11 (v0.2.0)

A local-first, read-only Enshrouded progress companion. It finds your saves, reads them without ever writing to them, and shows only the progress your saves can prove. Anything the save format doesn't expose is shown as **Unknown**, never as 0%.

## What v0.2.0 reads

Enshrouded 1.0 saves (`character0.ksd`, `world0.ksd`, …) use an **SV2C** container: a table of named sections, each with an `S2BH` block header, optional zstd compression and an XXH3 checksum. (Pre-1.0 saves used a different `KSC1` container; those are detected and reported as unsupported.)

| Category | Measured as | Source | Counts toward overall |
|---|---|---|---|
| Elixir Wells, Shroud Roots | Completed | character knowledge flags, exact totals per region | Yes |
| Collectibles, weapons, armour, gems, tools, … | Collected (picked up at least once) | character knowledge flags vs. item catalogue | No — catalogue totals may include unobtainable items |
| Recipes | Discovered (seen or crafted) | character knowledge flags | No |
| Map revealed | Discovered | character fog-of-war grid | No — the grid includes unplayable area |
| Character level, XP, skill ranks | Shown as stats | `player_character` | — |
| Quests, rescued survivors, lore notes, locations | Unknown | generic flags / undecoded world save | No |

The overall percentage averages only the categories with exact totals and lists which ones it used. World saves are validated and their sections listed; decoding their contents (survivors, quests) is the next milestone.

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

- `src/` — React UI with routes `/`, `/collections`, `/progression`, `/exploration` and `/saves` (Vite and Tauri both serve `index.html` for unknown paths):
  - `App.tsx` router and providers, `routes.ts` navigation sections and page titles
  - `api/` typed wrappers around the Tauri commands
  - `state/SavesContext.tsx` scanning, analysis, save selection and the change watcher, shared through `useSaves()`
  - `layout/` app shell: sidebar, top bar, page heading
  - `pages/` one component per route
  - `components/` reusable UI (category cards and rows, badges, progress bars, save file rows, empty state)
  - `lib/` formatting and `localStorage` helpers, `types/` report types
  - `styles/` design tokens and base, layout, components and page styles
- `src-tauri/src/lib.rs` — Tauri commands: `scan_saves` (Steam via registry and default paths, local saves, custom folder), `analyse_saves`, `file_stamps` (change detection).
- `crates/ember-save/` — standalone, read-only parser:
  - `container.rs` SV2C container, checksums, zstd sections
  - `character.rs` name, level/XP/skills, knowledge flags, fog of war
  - `progress.rs` categories and the Collected / Discovered / Completed / Unknown model
  - `catalog.rs` + `catalog/catalog.json` item, recipe, well and root catalogue

## Updating the catalogue after a game update

`catalog/catalog.json` is generated from community data extracted from the game's resources:

```powershell
git clone https://github.com/nicolasferreiraxn/Enshrouded-Save-Editor
git clone https://codeberg.org/Kimikozi/enshrouded-save-editor
node scripts/build-catalog.mjs Enshrouded-Save-Editor enshrouded-save-editor
```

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

Save-format research and catalogue data come from two MIT-licensed community projects: [Enshrouded-Save-Editor](https://github.com/nicolasferreiraxn/Enshrouded-Save-Editor) by Nicolas Ferreira and [Enshrouded Save Editor](https://codeberg.org/Kimikozi/enshrouded-save-editor) by Kimikozi. Game data belongs to Keen Games.

Unofficial fan-made project; not affiliated with Keen Games or Enshrouded.
