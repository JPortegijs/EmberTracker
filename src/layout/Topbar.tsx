import { ChevronRight, Eye, EyeOff } from "lucide-react";
import { GameDataPill } from "../components/GameDataPill";
import { cx } from "../lib/cx";
import { fmtTime } from "../lib/format";
import { useCurrentSection } from "../routes";
import { useSaves } from "../state/SavesContext";

export function Topbar() {
  const section = useCurrentSection();
  const { report, watching, setWatching, analysedAt } = useSaves();

  return <header className="app-shell__topbar topbar">
    <div className="topbar__crumb">EMBERTRACKER <ChevronRight className="topbar__crumb-icon" size={13} /> <b className="topbar__crumb-current">{section.label.toUpperCase()}</b></div>
    <div className="topbar__actions">
      <GameDataPill />
      {report && <button className={cx("watch-toggle", watching && "watch-toggle--on")} onClick={() => setWatching(!watching)} title="Recalculate when the save changes">
        {watching ? <Eye size={14} /> : <EyeOff size={14} />}{watching ? "WATCHING SAVE" : "WATCH PAUSED"}
      </button>}
      {analysedAt && <span className="topbar__updated">UPDATED {fmtTime(analysedAt)}</span>}
    </div>
  </header>;
}
