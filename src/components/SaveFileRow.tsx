import { Database, Globe, User } from "lucide-react";
import { fmtDate, fmtSize } from "../lib/format";
import type { SaveFile } from "../types/report";

const otherKindLabel = (f: SaveFile) =>
  f.kind === "global" ? "Account settings" : f.kind === "legacy" ? "Pre-1.0 save (not supported)" : f.kind;

export function SelectableSaveRow({ file, selected, onSelect }: { file: SaveFile; selected: boolean; onSelect: () => void }) {
  return <label className={`file-row selectable ${selected ? "chosen" : ""}`}>
    <input type="radio" checked={selected} onChange={onSelect} />
    <div className="file-type">{file.kind === "character" ? <User size={16} /> : <Globe size={16} />}</div>
    <div className="file-info">
      <b>{file.kind === "character" ? `${file.characterName ?? "Unnamed character"}${file.level ? ` · level ${file.level}` : ""}` : file.name}</b>
      <small>{file.source} · {file.name} · saved {fmtDate(file.modifiedMs)}</small>
      <code>{file.path}</code>
    </div>
    <span className="file-size">{fmtSize(file.size)}</span>
  </label>;
}

export function OtherSaveRow({ file }: { file: SaveFile }) {
  return <div className="file-row">
    <div className="file-type"><Database size={16} /></div>
    <div className="file-info"><b>{file.name}</b><small>{otherKindLabel(file)} · {file.source}</small><code>{file.path}</code></div>
    <span className="file-size">{fmtSize(file.size)}</span>
  </div>;
}
