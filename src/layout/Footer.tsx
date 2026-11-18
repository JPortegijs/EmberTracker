import { Shield } from "lucide-react";
import { version } from "../../package.json";

export function Footer() {
  return <footer className="app-shell__footer app-footer">
    <span>EMBERTRACKER <i className="app-footer__diamond">◆</i> BUILT FOR THE FLAMEBORN</span>
    <span className="app-footer__status">
      <span className="pulse-dot" /> LOCAL MODE
      <span className="app-footer__separator" />
      <Shield className="app-footer__icon" size={13} /> READ-ONLY · YOUR SAVES STAY ON THIS PC
      <span className="app-footer__separator" />
      <span className="app-footer__version">v{version}</span>
    </span>
  </footer>;
}
