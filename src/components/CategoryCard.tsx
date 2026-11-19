import { Link } from "react-router";
import { ChevronRight, CircleHelp } from "lucide-react";
import { countLabel, isCounted, isFoundOnly, pct } from "../lib/format";
import { checklistLink } from "../routes";
import type { Category } from "../types/report";
import { ProgressBar } from "./ProgressBar";

export function CategoryCard({ c }: { c: Category }) {
  const foundOnly = isFoundOnly(c);
  const missing = c.entries.filter(e => !e.done && isCounted(e)).length;
  const linkLabel = foundOnly ? `Show ${c.entries.length} found` : missing ? `${missing} still to find` : "All found";

  return <section className="panel stat-card">
    <div className="stat-card__head">
      <div>
        <h2 className="panel__title panel__title--flush">{c.title}</h2>
        <p className="copy stat-card__note">{c.note}</p>
      </div>
      <div className="stat-card__figure">
        <strong className="stat-card__value">
          {c.measure === "unknown" ? <CircleHelp className="stat-card__value-icon" size={26} /> : foundOnly ? c.found!.toLocaleString() : pct(c.percent, c.found === null ? 1 : 0)}
        </strong>
        <span className="stat-card__caption">{foundOnly ? "found" : countLabel(c)}</span>
      </div>
    </div>
    {c.measure !== "unknown" && !foundOnly && <ProgressBar percent={c.percent} />}
    {!c.exactTotal && c.measure !== "unknown" && c.total !== null && <p className="copy copy--fine">≈ total may include items that can't be obtained, so 100% may not be reachable.</p>}
    {c.entries.length > 0 && <Link className="button button--text stat-card__link" to={`${checklistLink(c.id)}${foundOnly || !missing ? "&status=all" : ""}`}>
      {linkLabel}
      <ChevronRight size={14} />
    </Link>}
  </section>;
}
