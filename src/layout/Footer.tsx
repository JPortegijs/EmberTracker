import { useEffect, useState } from "react";
import { ArrowUpCircle, Shield } from "lucide-react";
import { version } from "../../package.json";
import { checkForUpdate, openReleasesPage } from "../api/updates";

export function Footer() {
  const [newer, setNewer] = useState<string | null>(null);
  useEffect(() => {
    checkForUpdate().then(setNewer).catch(() => {});
  }, []);

  return <footer className="app-shell__footer app-footer">
    <span>EMBERTRACKER <i className="app-footer__diamond">◆</i> BUILT FOR THE FLAMEBORN</span>
    <span className="app-footer__status">
      <span className="pulse-dot" /> LOCAL MODE
      <span className="app-footer__separator" />
      <Shield className="app-footer__icon" size={13} /> READ-ONLY · YOUR SAVES STAY ON THIS PC
      <span className="app-footer__separator" />
      <span className="app-footer__version">v{version}</span>
      {newer && <button className="app-footer__update" onClick={() => openReleasesPage().catch(() => {})}
        title="Open the release page to download it">
        <ArrowUpCircle size={13} /> v{newer} available
      </button>}
    </span>
  </footer>;
}
