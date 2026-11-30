import { useLocation, useNavigate } from "react-router";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { OVERVIEW_PATH, SETTINGS_PATH, useCurrentSection } from "../routes";
import { useSaves } from "../state/SavesContext";

export function PageHeading() {
  const section = useCurrentSection();
  const navigate = useNavigate();
  const isOverview = section.path === OVERVIEW_PATH;
  // The first history entry has the "default" key, so there is nothing in the app to go back to.
  const canGoBack = useLocation().key !== "default" && !isOverview;
  const { report, busy, scanning, analysing, scanSaves, refresh } = useSaves();
  const refreshes = report !== null && section.path !== SETTINGS_PATH;

  return (
    <div className="page-heading">
      <div>
        <div className="page-heading__lead">
          {isOverview && (
            <div className="eyebrow eyebrow--gold page-heading__eyebrow">YOUR ADVENTURE, ACCOUNTED FOR</div>
          )}
          {canGoBack && (
            <button className="button button--text page-heading__back" onClick={() => navigate(-1)}>
              <ArrowLeft size={14} /> Back
            </button>
          )}
        </div>
        <h1 className="page-heading__title">{section.title}</h1>
        <p className="page-heading__intro">{section.intro}</p>
      </div>
      <button className="button button--primary" onClick={refreshes ? refresh : scanSaves} disabled={busy}>
        <RefreshCw size={16} className={busy ? "u-spin" : undefined} />
        {scanning ? "Scanning…" : analysing ? "Reading save…" : refreshes ? "Refresh progress" : "Scan save files"}
      </button>
    </div>
  );
}
