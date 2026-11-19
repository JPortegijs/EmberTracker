import { NavLink } from "react-router";
import { Flame } from "lucide-react";
import { cx } from "../lib/cx";
import { OVERVIEW_PATH, sections, type Section } from "../routes";
import { useSaves } from "../state/SavesContext";

function NavItem({ s }: { s: Section }) {
  return <NavLink to={s.path} end={s.path === OVERVIEW_PATH} className={({ isActive }) => cx("nav__item", isActive && "nav__item--active")}>
    <s.icon className="nav__icon" size={20} /><span>{s.label}</span><small className="nav__hint">{s.hint}</small>
  </NavLink>;
}

export function Sidebar() {
  const { report } = useSaves();

  return <aside className="app-shell__sidebar sidebar">
    <div className="brand">
      <div className="brand__mark"><Flame className="brand__flame" size={22} /></div>
      <div><div className="brand__name">EMBER<span className="brand__accent">TRACKER</span></div><div className="brand__tagline">FLAMEBORN COMPANION</div></div>
    </div>
    <div className="world-card">
      <div className="world-card__top"><span className="eyebrow world-card__label">ACTIVE CHARACTER</span>{report && <span className="pulse-dot" />}</div>
      {report ? <>
        <div className="world-card__name">{report.character.name ?? "Unnamed Flameborn"}</div>
        <div className="world-card__note">Level {report.character.level ?? "?"} · {report.world ? report.world.name ?? "with world save" : "no world save"}</div>
      </> : <div className="world-card__note">No save loaded yet</div>}
    </div>
    <nav className="nav">
      <div className="nav__label">YOUR JOURNEY</div>
      <div className="nav__list">
        {sections.filter(s => !s.utility).map(s => <NavItem key={s.path} s={s} />)}
      </div>
    </nav>
    <nav className="nav nav--utility">
      <div className="nav__list">
        {sections.filter(s => s.utility).map(s => <NavItem key={s.path} s={s} />)}
      </div>
    </nav>
  </aside>;
}
