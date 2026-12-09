import { Archive, CircleHelp } from "lucide-react";
import { PathHint } from "../components/PathHint";
import { OtherSaveRow, SelectableRow, SelectableSaveRow } from "../components/SaveFileRow";
import { useSaves } from "../state/SavesContext";

/** The save files settings: finding saves, choosing the character and world, and how they're read. */
export function SaveFilesSection() {
  const { scan, characterPath, worldPath, pick, report } = useSaves();
  const characters = scan?.files.filter(f => f.kind === "character") ?? [];
  const worlds = scan?.files.filter(f => f.kind === "world") ?? [];
  const other = scan?.files.filter(f => f.kind !== "character" && f.kind !== "world") ?? [];

  return (
    <div className="save-files">
      <section className="panel">
        <div className="panel__head panel__head--center">
          <div>
            <span className="eyebrow">SAVE FILE DISCOVERY</span>
            <h2 className="panel__title">Your saves</h2>
            <p className="copy">
              Saves are opened read-only and never uploaded. Close the game or wait for it to finish saving for the most
              accurate read.
            </p>
          </div>
          <div className="icon-badge">
            <Archive size={21} />
          </div>
        </div>
        <div className="save-files__hints">
          <div className="save-files__hint">
            <span className="path-dot path-dot--cloud" /> Steam Cloud
            <PathHint path="…\Steam\userdata\<id>\1203620\remote" />
          </div>
          <div className="save-files__hint">
            <span className="path-dot path-dot--local" /> Local
            <PathHint path="%USERPROFILE%\Saved Games\keen games\Enshrouded\default" />
          </div>
        </div>
        {scan && (
          <>
            <div className="save-files__results">
              <div className="save-files__results-head">
                <b className="save-files__results-title">Character saves</b>
                <span className="save-files__results-meta">{characters.length} found</span>
              </div>
              {characters.length ? (
                characters.map(f => (
                  <SelectableSaveRow
                    key={f.path}
                    file={f}
                    selected={f.path === characterPath}
                    onSelect={() => pick(f.path, worldPath)}
                  />
                ))
              ) : (
                <p className="copy">No character saves found.</p>
              )}
            </div>
            <div className="save-files__results">
              <div className="save-files__results-head">
                <b className="save-files__results-title">World saves</b>
                <span className="save-files__results-meta">
                  Optional · progression is split between character and world
                </span>
              </div>
              <SelectableRow selected={worldPath === ""} onSelect={() => pick(characterPath, "")}>
                <div className="file-row__info">
                  <b className="file-row__name">No world save</b>
                  <small className="file-row__meta">Analyse the character on its own</small>
                </div>
              </SelectableRow>
              {worlds.map(f => (
                <SelectableSaveRow
                  key={f.path}
                  file={f}
                  selected={f.path === worldPath}
                  onSelect={() => pick(characterPath, f.path)}
                />
              ))}
            </div>
            {other.length > 0 && (
              <div className="save-files__results">
                <div className="save-files__results-head">
                  <b className="save-files__results-title">Other files</b>
                  <span className="save-files__results-meta">Not used for progress</span>
                </div>
                {other.map(f => (
                  <OtherSaveRow key={f.path} file={f} />
                ))}
              </div>
            )}
            {scan.warnings.map((w, i) => (
              <p className="notice notice--warning" key={i}>
                {w}
              </p>
            ))}
          </>
        )}
      </section>
      <section className="panel save-files__legend">
        <div className="panel__head">
          <div>
            <span className="eyebrow">HOW PROGRESS IS MEASURED</span>
            <h2 className="panel__title">Only what your save proves</h2>
            <p className="copy">
              Each category counts only what your save confirms, and its card explains what is counted. Bars turn green
              at 100%. Categories the save format doesn't expose are shown as not verifiable, never as zero.
            </p>
          </div>
          <CircleHelp size={19} className="panel__icon" />
        </div>
        {report && (
          <p className="copy copy--fine">
            Catalogue: {report.catalogue.entries.toLocaleString()} entries · {report.catalogue.gameData}.{" "}
            {report.catalogue.source}.
          </p>
        )}
      </section>
    </div>
  );
}
