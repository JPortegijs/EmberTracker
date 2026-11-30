import { NavLink } from "react-router";
import { ChevronLeft, ChevronRight, Flame } from "lucide-react";
import { cx } from "../lib/cx";
import { CHARACTER_PATH, characterSections, OVERVIEW_PATH, sections, type Section } from "../routes";
import { useSaves } from "../state/SavesContext";

function NavItem({ s, title }: { s: Section; title?: string }) {
  return (
    <NavLink
      to={s.path}
      end={s.path === OVERVIEW_PATH}
      title={title}
      className={({ isActive }) => cx("nav__item", isActive && "nav__item--active")}
    >
      <s.icon className="nav__icon" size={20} />
      <span className="nav__text">{s.label}</span>
      {s.hint && <small className="nav__hint">{s.hint}</small>}
    </NavLink>
  );
}

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { report } = useSaves();
  // Labels are hidden while collapsed, so the icons carry them as tooltips.
  const tip = (s: Section) => (collapsed ? s.label : undefined);
  const characterName = report ? (report.character.name ?? "Unnamed Flameborn") : null;

  return (
    <>
      <aside className={cx("app-shell__sidebar sidebar", collapsed && "sidebar--collapsed")}>
        <div className="brand">
          <div className="brand__mark">
            <Flame className="brand__flame" size={22} />
          </div>
          <div className="brand__text">
            <div className="brand__name">
              EMBER<span className="brand__accent">TRACKER</span>
            </div>
            <div className="brand__tagline">FLAMEBORN COMPANION</div>
          </div>
        </div>
        {collapsed ? (
          <div className="nav__list sidebar__character">
            <NavItem
              s={characterSections[0]}
              title={characterName ? `${characterName}: character & plans` : "Character & plans"}
            />
          </div>
        ) : (
          <NavLink
            to={CHARACTER_PATH}
            className={({ isActive }) => cx("world-card", isActive && "world-card--active")}
            title="Open your character page"
          >
            <div className="world-card__top">
              <span className="eyebrow world-card__label">ACTIVE CHARACTER</span>
              {report && <span className="pulse-dot" />}
            </div>
            {report ? (
              <>
                <div className="world-card__name">{characterName}</div>
                <div className="world-card__note">
                  Level {report.character.level ?? "?"} ·{" "}
                  {report.world ? (report.world.name ?? "with world save") : "no world save"}
                </div>
              </>
            ) : (
              <div className="world-card__note">No save loaded yet</div>
            )}
            <div className="world-card__open">
              Character &amp; plans <ChevronRight size={14} />
            </div>
          </NavLink>
        )}
        <nav className="nav">
          <div className="nav__label">YOUR JOURNEY</div>
          <div className="nav__list">
            {sections
              .filter(s => !s.utility)
              .map(s => (
                <NavItem key={s.path} s={s} title={tip(s)} />
              ))}
          </div>
        </nav>
        <nav className="nav nav--utility">
          <div className="nav__list">
            {sections
              .filter(s => s.utility)
              .map(s => (
                <NavItem key={s.path} s={s} title={tip(s)} />
              ))}
          </div>
        </nav>
      </aside>
      <button
        className="app-shell__collapse"
        onClick={onToggle}
        aria-expanded={!collapsed}
        title={`${collapsed ? "Expand" : "Collapse"} the sidebar (Ctrl+B)`}
        aria-keyshortcuts="Control+B"
        aria-label={collapsed ? "Expand the sidebar" : "Collapse the sidebar"}
      >
        {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
      </button>
    </>
  );
}
