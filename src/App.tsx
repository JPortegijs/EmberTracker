import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Activity, Archive, Boxes, ChevronRight, CircleHelp, Compass, Database, Eye, EyeOff, Flame, FolderSearch, Globe, RefreshCw, Shield, Sparkles, Trophy, User } from "lucide-react";
import type { Category, Group, Report, SaveFile, ScanResult } from "./types";
import { CategoryCard, CategoryRow, MeasureBadge, pct } from "./components";

type SectionName = "Overview" | "Collections" | "Progression" | "Exploration" | "Save manager";

const sections: { name: SectionName; icon: typeof Activity; count: string; group?: Group }[] = [
  { name: "Overview", icon: Activity, count: "Dashboard" },
  { name: "Collections", icon: Boxes, count: "Items & gear", group: "collections" },
  { name: "Progression", icon: Trophy, count: "Wells, roots & quests", group: "progression" },
  { name: "Exploration", icon: Compass, count: "Map & lore", group: "exploration" },
  { name: "Save manager", icon: Database, count: "Local save files" },
];

const SELECTION_KEY = "embertracker.selection";
const CUSTOM_PATH_KEY = "embertracker.customPath";
const WATCH_INTERVAL_MS = 5000;

const fmtSize = (n: number) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;
const fmtDate = (ms: number | null) => ms === null ? "Unknown date" : new Date(ms).toLocaleString();

function App() {
  const [active, setActive] = useState<SectionName>("Overview");
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [customPath, setCustomPath] = useState(() => localStorage.getItem(CUSTOM_PATH_KEY) ?? "");
  const [characterPath, setCharacterPath] = useState("");
  const [worldPath, setWorldPath] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [analysing, setAnalysing] = useState(false);
  const [analysedAt, setAnalysedAt] = useState<Date | null>(null);
  const [error, setError] = useState("");
  const [watching, setWatching] = useState(true);
  const stamps = useRef<(number | null)[]>([]);
  const analysedPaths = useRef<[string, string]>(["", ""]);
  const started = useRef(false);

  async function analyse(character: string, world: string, quiet = false) {
    if (!character) return;
    setAnalysing(true);
    try {
      const result = await invoke<Report>("analyse_saves", { characterPath: character, worldPath: world || null });
      setReport(result);
      setAnalysedAt(new Date());
      setError("");
      stamps.current = await invoke<(number | null)[]>("file_stamps", { paths: [character, world] });
      analysedPaths.current = [character, world];
      localStorage.setItem(SELECTION_KEY, JSON.stringify({ character, world }));
    } catch (e) {
      setError(quiet ? `The save changed but couldn't be read yet (${e}). Retrying shortly.` : String(e));
    } finally {
      setAnalysing(false);
    }
  }

  async function scanSaves() {
    setScanning(true);
    setError("");
    localStorage.setItem(CUSTOM_PATH_KEY, customPath.trim());
    try {
      const result = await invoke<ScanResult>("scan_saves", { customPath: customPath.trim() || null });
      setScan(result);
      const saved = JSON.parse(localStorage.getItem(SELECTION_KEY) ?? "{}") as { character?: string; world?: string };
      const characters = result.files.filter(f => f.kind === "character");
      const worlds = result.files.filter(f => f.kind === "world");
      const character = characters.find(f => f.path === saved.character) ?? characters[0];
      const world = saved.world === "" ? undefined : worlds.find(f => f.path === saved.world) ?? worlds[0];
      setCharacterPath(character?.path ?? "");
      setWorldPath(world?.path ?? "");
      if (character) await analyse(character.path, world?.path ?? "");
    } catch (e) {
      setError(String(e));
    } finally {
      setScanning(false);
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    scanSaves();
  }, []);

  useEffect(() => {
    if (!watching || !report) return;
    const id = setInterval(async () => {
      const [character, world] = analysedPaths.current;
      const now = await invoke<(number | null)[]>("file_stamps", { paths: [character, world] });
      if (now.some((s, i) => s !== stamps.current[i])) analyse(character, world, true);
    }, WATCH_INTERVAL_MS);
    return () => clearInterval(id);
  }, [watching, report]);

  const pick = (character: string, world: string) => {
    setCharacterPath(character);
    setWorldPath(world);
    analyse(character, world);
  };

  const busy = scanning || analysing;
  const overall = report?.overall.percent ?? null;
  const unknownCount = report?.categories.filter(c => c.measure === "unknown").length ?? 0;
  const map = report?.categories.find(c => c.id === "map");
  const group = sections.find(s => s.name === active)?.group;
  const characterName = report?.character.name ?? "Unnamed Flameborn";

  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Flame size={23} /></div><div><div className="brand-name">EMBER<span>TRACKER</span></div><div className="brand-sub">THE FLAMEBORNE COMPANION</div></div></div>
      <div className="world-card">
        <div className="world-top"><span className="eyebrow">ACTIVE CHARACTER</span>{report && <span className="live-dot" />}</div>
        <div className="world-name">{report ? characterName : "Embervale"}</div>
        <div className="world-note">{report ? `Level ${report.character.level ?? "?"} · ${report.world ? "with world save" : "no world save"}` : "No save loaded yet"}</div>
        <div className="world-line"><span style={{ width: `${overall ?? 0}%` }} /></div>
      </div>
      <div className="nav-label">YOUR JOURNEY</div>
      <nav>{sections.map(s => <button key={s.name} className={`nav-item ${active === s.name ? "selected" : ""}`} onClick={() => setActive(s.name)}><s.icon size={17} /><span>{s.name}</span><small>{s.count}</small></button>)}</nav>
      <div className="sidebar-bottom">
        <div className="version"><span className="status-dot" /> LOCAL MODE <span>v0.1.0</span></div>
        <div className="privacy"><Shield size={14} /> Read-only · your saves stay on this PC</div>
      </div>
    </aside>
    <main className="main">
      <header className="topbar">
        <div className="crumb">EMBERTRACKER <ChevronRight size={13} /> <b>{active.toUpperCase()}</b></div>
        <div className="top-right">
          {report && <button className={`watch ${watching ? "on" : ""}`} onClick={() => setWatching(!watching)} title="Recalculate when the save changes">
            {watching ? <Eye size={14} /> : <EyeOff size={14} />}{watching ? "WATCHING SAVE" : "WATCH PAUSED"}
          </button>}
          {analysedAt && <span className="steam">UPDATED {analysedAt.toLocaleTimeString()}</span>}
          <span className="avatar">{report ? characterName.charAt(0).toUpperCase() : "E"}</span>
        </div>
      </header>
      <div className="content">
        <div className="page-heading">
          <div>
            <div className="eyebrow gold">YOUR ADVENTURE, ACCOUNTED FOR</div>
            <h1>{active === "Overview" ? "The road to 100%" : active}</h1>
            <p>{active === "Overview" ? "Only what your saves can prove. Everything else is marked unknown, not missing." : "Your Enshrouded journey, gathered in one place."}</p>
          </div>
          <button className="scan-button" onClick={() => report && active !== "Save manager" ? analyse(characterPath, worldPath) : scanSaves()} disabled={busy}>
            <RefreshCw size={16} className={busy ? "spin" : ""} />
            {scanning ? "Scanning…" : analysing ? "Reading save…" : report && active !== "Save manager" ? "Refresh progress" : "Scan save files"}
          </button>
        </div>

        {error && <div className="error">{error}</div>}
        {report?.warnings.map((w, i) => <p className="warning" key={i}>{w}</p>)}

        {active === "Overview" && <Overview report={report} overall={overall} unknownCount={unknownCount} mapPercent={map?.percent ?? null} goTo={setActive} />}

        {group && (report
          ? <div className="cat-grid">{report.categories.filter(c => c.group === group).map(c => <CategoryCard key={c.id} c={c} />)}</div>
          : <section className="panel placeholder"><div className="placeholder-icon">{group === "collections" ? <Boxes /> : group === "progression" ? <Trophy /> : <Compass />}</div><span className="eyebrow">NO SAVE LOADED</span><h2>{active} tracking</h2><p>Select a character save in the save manager to see verified progress for this section.</p><button className="text-button" onClick={() => setActive("Save manager")}>Open save manager <ChevronRight size={15} /></button></section>)}

        {active === "Save manager" && <SaveManager scan={scan} busy={busy} customPath={customPath} setCustomPath={setCustomPath} scanSaves={scanSaves} characterPath={characterPath} worldPath={worldPath} pick={pick} report={report} />}

        <footer><span>EMBERTRACKER <i>◆</i> BUILT FOR THE FLAMEBORNE</span><span>LOCAL-FIRST · READ-ONLY · UNOFFICIAL FAN PROJECT</span></footer>
      </div>
    </main>
  </div>;
}

function Overview({ report, overall, unknownCount, mapPercent, goTo }: { report: Report | null; overall: number | null; unknownCount: number; mapPercent: number | null; goTo: (s: SectionName) => void }) {
  const groups: { name: SectionName; group: Group }[] = [
    { name: "Progression", group: "progression" },
    { name: "Collections", group: "collections" },
    { name: "Exploration", group: "exploration" },
  ];
  return <>
    <div className="hero-grid">
      <section className="completion panel">
        <div className="panel-head"><div><span className="eyebrow">VERIFIED PROGRESS</span><h2>Embervale, uncovered</h2></div><Sparkles size={19} className="muted-icon" /></div>
        <div className="completion-body">
          <div className="ring" style={{ background: `conic-gradient(#c3a35c ${(overall ?? 0) * 3.6}deg,#343b2e 0deg)` }}>
            <div className="ring-inner"><strong>{overall === null ? "—" : overall.toFixed(0)}<small>%</small></strong><span>{report ? "VERIFIED" : "NOT ANALYSED"}</span></div>
          </div>
          <div className="completion-copy">
            {report ? <>
              <h3>{report.character.name ?? "Your character"}'s verified progress</h3>
              <p>Based on {report.overall.included.join(" and ") || "no categories"}, the categories with exact totals. {unknownCount} categories can't be verified from save data yet, so they're left out rather than counted as zero.</p>
            </> : <>
              <h3>Your story starts here.</h3>
              <p>Connect your character save (and optionally its world save) to calculate real progress. We won't guess at missing data.</p>
            </>}
            <button className="text-button" onClick={() => goTo("Save manager")}>{report ? "Change save" : "Open save manager"} <ChevronRight size={15} /></button>
          </div>
        </div>
      </section>
      <section className="panel quick">
        <div className="panel-head"><div><span className="eyebrow">CHARACTER</span><h2>{report ? report.character.name ?? "Unnamed" : "Awaiting your saves"}</h2></div><div className="status-icon">{report ? <User size={20} /> : <FolderSearch size={20} />}</div></div>
        <div className="quick-list">
          <div><Trophy /><span>Level</span><b>{report?.character.level ?? "—"}</b></div>
          <div><Sparkles /><span>Skill ranks learned</span><b>{report?.character.skillRanks ?? "—"}</b></div>
          <div><Compass /><span>Map revealed</span><b>{pct(mapPercent, 1)}</b></div>
          <div><Globe /><span>World save</span><b>{report ? report.world ? `${report.world.sectionCount} sections read` : "Not selected" : "—"}</b></div>
        </div>
      </section>
    </div>
    {report && <div className="group-grid">
      {groups.map(g => <section className="panel" key={g.group}>
        <div className="panel-head group-head" onClick={() => goTo(g.name)}><div><span className="eyebrow">{g.name.toUpperCase()}</span></div><ChevronRight size={16} className="muted-icon" /></div>
        <div className="cat-rows">{report.categories.filter((c: Category) => c.group === g.group).map(c => <CategoryRow key={c.id} c={c} />)}</div>
      </section>)}
    </div>}
  </>;
}

type SaveManagerProps = {
  scan: ScanResult | null; busy: boolean; customPath: string; setCustomPath: (s: string) => void; scanSaves: () => void;
  characterPath: string; worldPath: string; pick: (character: string, world: string) => void; report: Report | null;
};

function SaveManager({ scan, busy, customPath, setCustomPath, scanSaves, characterPath, worldPath, pick, report }: SaveManagerProps) {
  const characters = scan?.files.filter(f => f.kind === "character") ?? [];
  const worlds = scan?.files.filter(f => f.kind === "world") ?? [];
  const other = scan?.files.filter(f => f.kind !== "character" && f.kind !== "world") ?? [];

  const row = (f: SaveFile, selected: boolean, onSelect: () => void) => <label className={`file-row selectable ${selected ? "chosen" : ""}`} key={f.path}>
    <input type="radio" checked={selected} onChange={onSelect} />
    <div className="file-type">{f.kind === "character" ? <User size={16} /> : <Globe size={16} />}</div>
    <div className="file-info">
      <b>{f.kind === "character" ? `${f.characterName ?? "Unnamed character"}${f.level ? ` · level ${f.level}` : ""}` : f.name}</b>
      <small>{f.source} · {f.name} · saved {fmtDate(f.modifiedMs)}</small>
      <code>{f.path}</code>
    </div>
    <span className="file-size">{fmtSize(f.size)}</span>
  </label>;

  return <>
    <section className="panel save-panel">
      <div className="panel-head"><div><span className="eyebrow">SAVE FILE DISCOVERY</span><h2>Your Enshrouded saves</h2><p className="subtext">Saves are opened read-only and never uploaded. Close the game or wait for it to finish saving for the most accurate read.</p></div><div className="file-icon"><Archive size={21} /></div></div>
      <div className="path-box"><div className="path-label">OPTIONAL — CUSTOM SAVE FOLDER</div><div className="path-input"><input value={customPath} onChange={e => setCustomPath(e.target.value)} placeholder="Paste a folder path, e.g. a copy of your saves from another PC…" /><button onClick={scanSaves} disabled={busy}>Scan folder</button></div></div>
      <div className="path-hints"><div><span className="path-dot cloud" /> Steam Cloud <code>…\Steam\userdata\&lt;id&gt;\1203620\remote</code></div><div><span className="path-dot local" /> Local <code>%USERPROFILE%\Saved Games\keen games\Enshrouded\default</code></div></div>
      {scan && <>
        <div className="scan-results">
          <div className="results-head"><b>Character saves</b><span>{characters.length} found</span></div>
          {characters.length ? characters.map(f => row(f, f.path === characterPath, () => pick(f.path, worldPath))) : <p className="subtext">No character saves found.</p>}
        </div>
        <div className="scan-results">
          <div className="results-head"><b>World saves</b><span>Optional · progression is split between character and world</span></div>
          <label className={`file-row selectable ${worldPath === "" ? "chosen" : ""}`}><input type="radio" checked={worldPath === ""} onChange={() => pick(characterPath, "")} /><div className="file-info"><b>No world save</b><small>Analyse the character on its own</small></div></label>
          {worlds.map(f => row(f, f.path === worldPath, () => pick(characterPath, f.path)))}
        </div>
        {other.length > 0 && <div className="scan-results">
          <div className="results-head"><b>Other files</b><span>Not used for progress</span></div>
          {other.map(f => <div className="file-row" key={f.path}><div className="file-type"><Database size={16} /></div><div className="file-info"><b>{f.name}</b><small>{f.kind === "global" ? "Account settings" : f.kind === "legacy" ? "Pre-1.0 save (not supported)" : f.kind} · {f.source}</small><code>{f.path}</code></div><span className="file-size">{fmtSize(f.size)}</span></div>)}
        </div>}
        {scan.warnings.map((w, i) => <p className="warning" key={i}>{w}</p>)}
        <details className="searched"><summary>Searched folders</summary>{scan.searched.map(s => <div key={s.path}><span className={`path-dot ${s.exists ? "local" : "missing"}`} /> {s.source} <code>{s.path}</code>{!s.exists && <em> not found</em>}</div>)}</details>
      </>}
    </section>
    <section className="panel legend">
      <div className="panel-head"><div><span className="eyebrow">HOW PROGRESS IS MEASURED</span><h2>Four kinds of certainty</h2></div><CircleHelp size={19} className="muted-icon" /></div>
      <div className="legend-grid">
        <div><MeasureBadge measure="collected" /><p>Confirmed in your save: the character picked the item up at least once.</p></div>
        <div><MeasureBadge measure="discovered" /><p>Confirmed as found, seen or uncovered, such as recipes and map areas.</p></div>
        <div><MeasureBadge measure="completed" /><p>Confirmed as finished, such as cleansed Elixir Wells and destroyed Shroud Roots.</p></div>
        <div><MeasureBadge measure="unknown" /><p>The save format doesn't expose enough to verify this yet. Never counted as zero.</p></div>
      </div>
      {report && <p className="fine">Catalogue: {report.catalogue.entries.toLocaleString()} entries · {report.catalogue.gameData}. {report.catalogue.source}.</p>}
    </section>
  </>;
}

export default App;
