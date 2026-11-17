import type { CSSProperties } from "react";
import { Link, useNavigate } from "react-router";
import { ChevronRight, Compass, FolderSearch, Globe, Sparkles, Trophy, User } from "lucide-react";
import { CategoryRow } from "../components/CategoryRow";
import { pct } from "../lib/format";
import { SAVES_PATH, sectionForGroup } from "../routes";
import { useSaves } from "../state/SavesContext";
import type { Group } from "../types/report";

const groupOrder: Group[] = ["progression", "collections", "exploration"];

export function OverviewPage() {
  const { report } = useSaves();
  const navigate = useNavigate();
  const overall = report?.overall.percent ?? null;
  const unknownCount = report?.categories.filter(c => c.measure === "unknown").length ?? 0;
  const mapPercent = report?.categories.find(c => c.id === "map")?.percent ?? null;

  return <>
    <div className="hero-grid">
      <section className="completion panel">
        <div className="panel-head"><div><span className="eyebrow">VERIFIED PROGRESS</span><h2>Embervale, uncovered</h2></div><Sparkles size={19} className="muted-icon" /></div>
        <div className="completion-body">
          <div className="ring" style={{ "--deg": `${(overall ?? 0) * 3.6}deg` } as CSSProperties}>
            <div className="ring-inner"><strong>{overall === null ? "—" : overall.toFixed(0)}<small>%</small></strong><span>{report ? "VERIFIED" : "NOT ANALYSED"}</span></div>
          </div>
          <div className="completion-copy">
            {report ? <>
              <h3>{report.character.name ?? "Your character"}'s verified progress</h3>
              <p>Based on {report.overall.included.join(" and ") || "no categories"}, the categories with exact totals. {unknownCount} categories can't be verified from save data yet, so they're left out rather than counted as zero.</p>
            </> : <>
              <h3>Your story starts here.</h3>
              <p>Connect your character save (and optionally its world save) to calculate real progress. We won't guess at missing data.</p>
            </>}
            <Link className="text-button" to={SAVES_PATH}>{report ? "Change save" : "Open save manager"} <ChevronRight size={15} /></Link>
          </div>
        </div>
      </section>
      <section className="panel quick">
        <div className="panel-head"><div><span className="eyebrow">CHARACTER</span><h2>{report ? report.character.name ?? "Unnamed" : "Awaiting your saves"}</h2></div><div className="status-icon">{report ? <User size={20} /> : <FolderSearch size={20} />}</div></div>
        <div className="quick-list">
          <div><Trophy /><span>Level</span><b>{report?.character.level ?? "—"}</b></div>
          <div><Sparkles /><span>Skill ranks learned</span><b>{report?.character.skillRanks ?? "—"}</b></div>
          <div><Compass /><span>Map revealed</span><b>{pct(mapPercent, 1)}</b></div>
          <div><Globe /><span>World save</span><b>{report ? report.world ? `${report.world.sectionCount} sections read` : "Not selected" : "—"}</b></div>
        </div>
      </section>
    </div>
    {report && <div className="group-grid">
      {groupOrder.map(group => {
        const section = sectionForGroup(group);
        return <section className="panel" key={group}>
          <div className="panel-head group-head" onClick={() => navigate(section.path)}><div><span className="eyebrow">{section.label.toUpperCase()}</span></div><ChevronRight size={16} className="muted-icon" /></div>
          <div className="cat-rows">{report.categories.filter(c => c.group === group).map(c => <CategoryRow key={c.id} c={c} />)}</div>
        </section>;
      })}
    </div>}
  </>;
}
