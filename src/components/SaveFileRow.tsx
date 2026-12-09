import type { ReactNode } from "react";
import { Database, Globe, User } from "lucide-react";
import { cx } from "../lib/cx";
import { fmtDate, fmtSize } from "../lib/format";
import type { SaveFile } from "../types/report";
import { PathHint } from "./PathHint";

const otherKindLabel = (f: SaveFile) =>
  f.kind === "global" ? "Account settings" : f.kind === "legacy" ? "Pre-1.0 save (not supported)" : f.kind;

/** A radio row; `children` is the row's content after the radio button. */
export function SelectableRow({
  selected,
  onSelect,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <label className={cx("file-row", "file-row--selectable", selected && "file-row--chosen")}>
      <input className="file-row__radio" type="radio" checked={selected} onChange={onSelect} />
      {children}
    </label>
  );
}

export function SelectableSaveRow({
  file,
  selected,
  onSelect,
}: {
  file: SaveFile;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <SelectableRow selected={selected} onSelect={onSelect}>
      <div className="file-row__type">{file.kind === "character" ? <User size={16} /> : <Globe size={16} />}</div>
      <div className="file-row__info">
        <b className="file-row__name">
          {file.kind === "character"
            ? `${file.characterName ?? "Unnamed character"}${file.level ? ` · level ${file.level}` : ""}`
            : (file.worldName ?? file.name)}
        </b>
        <small className="file-row__meta">
          {file.source} · {file.name} · saved {fmtDate(file.modifiedMs)}
          <PathHint path={file.path} className="file-row__path" />
        </small>
      </div>
      <span className="file-row__size">{fmtSize(file.size)}</span>
    </SelectableRow>
  );
}

export function OtherSaveRow({ file }: { file: SaveFile }) {
  return (
    <div className="file-row">
      <div className="file-row__type">
        <Database size={16} />
      </div>
      <div className="file-row__info">
        <b className="file-row__name">{file.name}</b>
        <small className="file-row__meta">
          {otherKindLabel(file)} · {file.source}
          <PathHint path={file.path} className="file-row__path" />
        </small>
      </div>
      <span className="file-row__size">{fmtSize(file.size)}</span>
    </div>
  );
}
