import { Eye, EyeOff } from "lucide-react";
import { version } from "../../package.json";
import { GameDataPill } from "../components/GameDataPill";
import { cx } from "../lib/cx";
import { fmtTime } from "../lib/format";
import { useSaves } from "../state/SavesContext";

export function Footer() {
  const { report, watching, setWatching, analysedAt } = useSaves();

  return (
    <footer className="app-shell__footer app-footer">
      <GameDataPill
        idle={
          <span className="app-footer__tagline">
            EMBERTRACKER <i className="app-footer__diamond">◆</i> BUILT FOR THE FLAMEBORN
          </span>
        }
      />
      <span className="app-footer__status">
        {report && (
          <>
            <button
              className={cx("app-footer__watch", watching && "app-footer__watch--on")}
              onClick={() => setWatching(!watching)}
              title={
                watching
                  ? "Recalculating whenever the save changes; select to pause"
                  : "Paused; select to recalculate whenever the save changes"
              }
            >
              {watching ? <Eye size={13} /> : <EyeOff size={13} />}
              {watching ? "WATCHING SAVE" : "WATCH PAUSED"}
            </button>
            {analysedAt && <span>UPDATED {fmtTime(analysedAt)}</span>}
            <span className="app-footer__separator" />
          </>
        )}
        <span className="app-footer__version">v{version}</span>
      </span>
    </footer>
  );
}
