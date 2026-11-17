import { Archive, CircleHelp } from "lucide-react";
import { MeasureBadge } from "../components/MeasureBadge";
import { OtherSaveRow, SelectableSaveRow } from "../components/SaveFileRow";
import { useSaves } from "../state/SavesContext";

export function SaveManagerPage() {
  const { scan, busy, customPath, setCustomPath, scanSaves, characterPath, worldPath, pick, report } = useSaves();
  const characters = scan?.files.filter(f => f.kind === "character") ?? [];
  const worlds = scan?.files.filter(f => f.kind === "world") ?? [];
  const other = scan?.files.filter(f => f.kind !== "character" && f.kind !== "world") ?? [];

  return <>
    <section className="panel save-panel">
      <div className="panel-head"><div><span className="eyebrow">SAVE FILE DISCOVERY</span><h2>Your Enshrouded saves</h2><p className="subtext">Saves are opened read-only and never uploaded. Close the game or wait for it to finish saving for the most accurate read.</p></div><div className="file-icon"><Archive size={21} /></div></div>
      <div className="path-box"><div className="path-label">OPTIONAL — CUSTOM SAVE FOLDER</div><div className="path-input"><input value={customPath} onChange={e => setCustomPath(e.target.value)} placeholder="Paste a folder path, e.g. a copy of your saves from another PC…" /><button onClick={scanSaves} disabled={busy}>Scan folder</button></div></div>
      <div className="path-hints"><div><span className="path-dot cloud" /> Steam Cloud <code>…\Steam\userdata\&lt;id&gt;\1203620\remote</code></div><div><span className="path-dot local" /> Local <code>%USERPROFILE%\Saved Games\keen games\Enshrouded\default</code></div></div>
      {scan && <>
        <div className="scan-results">
          <div className="results-head"><b>Character saves</b><span>{characters.length} found</span></div>
          {characters.length
            ? characters.map(f => <SelectableSaveRow key={f.path} file={f} selected={f.path === characterPath} onSelect={() => pick(f.path, worldPath)} />)
            : <p className="subtext">No character saves found.</p>}
        </div>
        <div className="scan-results">
          <div className="results-head"><b>World saves</b><span>Optional · progression is split between character and world</span></div>
          <label className={`file-row selectable ${worldPath === "" ? "chosen" : ""}`}><input type="radio" checked={worldPath === ""} onChange={() => pick(characterPath, "")} /><div className="file-info"><b>No world save</b><small>Analyse the character on its own</small></div></label>
          {worlds.map(f => <SelectableSaveRow key={f.path} file={f} selected={f.path === worldPath} onSelect={() => pick(characterPath, f.path)} />)}
        </div>
        {other.length > 0 && <div className="scan-results">
          <div className="results-head"><b>Other files</b><span>Not used for progress</span></div>
          {other.map(f => <OtherSaveRow key={f.path} file={f} />)}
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
