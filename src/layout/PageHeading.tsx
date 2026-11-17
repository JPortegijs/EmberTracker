import { RefreshCw } from "lucide-react";
import { SAVES_PATH, useCurrentSection } from "../routes";
import { useSaves } from "../state/SavesContext";

export function PageHeading() {
  const section = useCurrentSection();
  const { report, busy, scanning, analysing, scanSaves, refresh } = useSaves();
  const refreshes = report !== null && section.path !== SAVES_PATH;

  return <div className="page-heading">
    <div>
      <div className="eyebrow gold">YOUR ADVENTURE, ACCOUNTED FOR</div>
      <h1>{section.title}</h1>
      <p>{section.intro}</p>
    </div>
    <button className="scan-button" onClick={refreshes ? refresh : scanSaves} disabled={busy}>
      <RefreshCw size={16} className={busy ? "spin" : ""} />
      {scanning ? "Scanning…" : analysing ? "Reading save…" : refreshes ? "Refresh progress" : "Scan save files"}
    </button>
  </div>;
}
