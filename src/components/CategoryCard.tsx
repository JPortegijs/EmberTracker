import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, Circle, CircleHelp } from "lucide-react";
import { countLabel, pct } from "../lib/format";
import type { Category } from "../types/report";
import { MeasureBadge } from "./MeasureBadge";
import { ProgressBar } from "./ProgressBar";

export function CategoryCard({ c }: { c: Category }) {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const missing = c.entries.filter(e => !e.done).length;
  const entries = showAll ? c.entries : c.entries.filter(e => !e.done);
  const regions = [...new Set(entries.map(e => e.detail))];

  return <section className="panel cat-card">
    <div className="cat-head">
      <div>
        <div className="cat-title-line"><h2>{c.title}</h2><MeasureBadge measure={c.measure} /></div>
        <p className="subtext">{c.note}</p>
      </div>
      <div className="cat-figure">
        <strong>{c.measure === "unknown" ? <CircleHelp size={26} /> : pct(c.percent, c.found === null ? 1 : 0)}</strong>
        <span>{countLabel(c)}</span>
      </div>
    </div>
    {c.measure !== "unknown" && <ProgressBar percent={c.percent} measure={c.measure} />}
    {!c.exactTotal && c.measure !== "unknown" && c.total !== null && <p className="fine">≈ total may include items that can't be obtained, so 100% may not be reachable.</p>}
    {c.entries.length > 0 && <>
      <button className="text-button entry-toggle" onClick={() => setOpen(!open)}>
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        {missing ? `${missing} still to find` : "All found"}
      </button>
      {open && <div className="entries">
        <label className="show-all"><input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} /> Show found entries too</label>
        {regions.map(region => <div key={region} className="entry-group">
          {region && <div className="eyebrow">{region.toUpperCase()}</div>}
          <div className="entry-list">
            {entries.filter(e => e.detail === region).map(e => <span key={e.name} className={e.done ? "entry done" : "entry"}>
              {e.done ? <CheckCircle2 size={12} /> : <Circle size={12} />}{e.name}
            </span>)}
          </div>
        </div>)}
        {entries.length === 0 && <p className="subtext">Nothing left here.</p>}
      </div>}
    </>}
  </section>;
}
