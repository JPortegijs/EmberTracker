import { NavLink } from "react-router";
import { Flame, Shield } from "lucide-react";
import { version } from "../../package.json";
import { OVERVIEW_PATH, sections } from "../routes";
import { useSaves } from "../state/SavesContext";

export function Sidebar() {
  const { report } = useSaves();

  return <aside className="sidebar">
    <div className="brand">
      <div className="brand-mark"><Flame size={22} /></div>
      <div><div className="brand-name">EMBER<span>TRACKER</span></div><div className="brand-sub">FLAMEBORN COMPANION</div></div>
    </div>
    <div className="world-card">
      <div className="world-top"><span className="eyebrow">ACTIVE CHARACTER</span>{report && <span className="live-dot" />}</div>
      {report ? <>
        <div className="world-name">{report.character.name ?? "Unnamed Flameborn"}</div>
        <div className="world-note">Level {report.character.level ?? "?"} · {report.world ? "with world save" : "no world save"}</div>
        <div className="world-line"><span style={{ width: `${report.overall.percent ?? 0}%` }} /></div>
      </> : <div className="world-note">No save loaded yet</div>}
    </div>
    <div className="nav-label">YOUR JOURNEY</div>
    <nav>
      {sections.map(s => <NavLink key={s.path} to={s.path} end={s.path === OVERVIEW_PATH} className={({ isActive }) => `nav-item ${isActive ? "selected" : ""}`}>
        <s.icon size={20} /><span>{s.label}</span><small>{s.hint}</small>
      </NavLink>)}
    </nav>
    <div className="sidebar-bottom">
      <div className="version"><span className="status-dot" /> LOCAL MODE <span>v{version}</span></div>
      <div className="privacy"><Shield size={14} /> Read-only · your saves stay on this PC</div>
    </div>
  </aside>;
}
