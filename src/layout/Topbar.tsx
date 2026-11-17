import { ChevronRight, Eye, EyeOff } from "lucide-react";
import { useCurrentSection } from "../routes";
import { useSaves } from "../state/SavesContext";

export function Topbar() {
  const section = useCurrentSection();
  const { report, watching, setWatching, analysedAt } = useSaves();

  return <header className="topbar">
    <div className="crumb">EMBERTRACKER <ChevronRight size={13} /> <b>{section.label.toUpperCase()}</b></div>
    <div className="top-right">
      {report && <button className={`watch ${watching ? "on" : ""}`} onClick={() => setWatching(!watching)} title="Recalculate when the save changes">
        {watching ? <Eye size={14} /> : <EyeOff size={14} />}{watching ? "WATCHING SAVE" : "WATCH PAUSED"}
      </button>}
      {analysedAt && <span className="steam">UPDATED {analysedAt.toLocaleTimeString()}</span>}
    </div>
  </header>;
}
