import type { ReactNode } from "react";
import { Link } from "react-router";
import { ChevronRight } from "lucide-react";
import { SAVES_PATH } from "../routes";

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return <section className="panel empty-state">
    <div className="empty-state__icon">{icon}</div>
    <span className="eyebrow">NO SAVE LOADED</span>
    <h2 className="empty-state__title">{title}</h2>
    <p className="empty-state__text">{children}</p>
    <Link className="button button--text" to={SAVES_PATH}>Open save manager <ChevronRight size={15} /></Link>
  </section>;
}
