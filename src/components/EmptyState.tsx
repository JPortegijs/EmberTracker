import type { ReactNode } from "react";
import { Link } from "react-router";
import { ChevronRight } from "lucide-react";
import { SAVES_PATH } from "../routes";

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return <section className="panel placeholder">
    <div className="placeholder-icon">{icon}</div>
    <span className="eyebrow">NO SAVE LOADED</span>
    <h2>{title}</h2>
    <p>{children}</p>
    <Link className="text-button" to={SAVES_PATH}>Open save manager <ChevronRight size={15} /></Link>
  </section>;
}
