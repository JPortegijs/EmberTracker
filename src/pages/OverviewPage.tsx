import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { ChevronRight, Globe, House, Sparkles, Trophy, type LucideIcon } from "lucide-react";
import { BiomeRow } from "../components/BiomeCard";
import { CategoryRow } from "../components/CategoryRow";
import { Ring } from "../components/Ring";
import { BIOMES_PATH, COLLECTIONS_PATH, SETTINGS_PATH } from "../routes";
import { useSaves } from "../state/SavesContext";
import type { Group } from "../types/report";

const groups: { group: Group; title: string }[] = [
  { group: "progression", title: "Progression" },
  { group: "collections", title: "Collections" },
  { group: "exploration", title: "Exploration" },
];

function SummaryStat({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: ReactNode }) {
  return <div className="summary__stat">
    <Icon size={18} className="summary__stat-icon" />
    <b className="summary__stat-value">{value}</b>
    <span className="summary__stat-label">{label}</span>
  </div>;
}

function GroupPanel({ title, path, children }: { title: string; path: string; children: ReactNode }) {
  const navigate = useNavigate();
  return <section className="panel overview__group">
    <div className="panel__head panel__head--center overview__group-head" onClick={() => navigate(path)}>
      <span className="eyebrow overview__group-title">{title.toUpperCase()}</span>
      <ChevronRight size={16} className="panel__icon overview__group-chevron" />
    </div>
    <div className="overview__group-rows">{children}</div>
  </section>;
}

export function OverviewPage() {
  const { report } = useSaves();
  const overall = report?.overall.percent ?? null;
  const unknownCount = report?.categories.filter(c => c.measure === "unknown").length ?? 0;
  return <div className="overview">
    <section className="panel summary">
      <Ring percent={overall} label={report ? "VERIFIED" : "NOT ANALYSED"} />
      <div className="summary__intro">
        <span className="eyebrow">{report ? "VERIFIED PROGRESS" : "EMBERVALE, UNCOVERED"}</span>
        {report ? <>
          <div className="summary__name">
            <h2 className="panel__title">{report.character.name ?? "Unnamed character"}</h2>
            <span className="summary__world" title="World"><Globe size={16} className="summary__world-icon" />{report.world ? report.world.name ?? "Unnamed world" : "No world selected"}</span>
          </div>
          <p className="summary__text">
            {report.overall.included.length > 0
              ? `Based on ${new Intl.ListFormat("en", { type: "conjunction" }).format(report.overall.included)}, the categories with exact totals.`
              : "No categories with exact totals yet."}
            {unknownCount > 0 && ` ${unknownCount} ${unknownCount === 1 ? "category can't be verified from save data yet, so it's" : "categories can't be verified from save data yet, so they're"} left out rather than counted as zero.`}
          </p>
        </> : <>
          <h2 className="panel__title">Your story starts here.</h2>
          <p className="summary__text">Connect your character save (and optionally its world save) to calculate real progress. We won't guess at missing data.</p>
        </>}
        <Link className="button button--text" to={SETTINGS_PATH}>{report ? "Change save" : "Choose a save in Settings"} <ChevronRight size={15} /></Link>
      </div>
      {report && <div className="summary__stats">
        <SummaryStat icon={Trophy} label="Level" value={report.character.level ?? "—"} />
        <SummaryStat icon={Sparkles} label="Skill ranks" value={report.character.skillRanks ?? "—"} />
        <SummaryStat icon={House} label="Bases" value={report.world?.bases ?? "—"} />
      </div>}
    </section>
    {report && <div className="overview__groups">
      {groups.map(({ group, title }) => <GroupPanel key={group} title={title} path={COLLECTIONS_PATH}>
        {report.categories.filter(c => c.group === group).map(c => <CategoryRow key={c.id} c={c} />)}
      </GroupPanel>)}
      {report.biomes.length > 0 && <GroupPanel title="Biomes" path={BIOMES_PATH}>
        {report.biomes.map(b => <BiomeRow key={b.name} b={b} />)}
      </GroupPanel>}
    </div>}
  </div>;
}
