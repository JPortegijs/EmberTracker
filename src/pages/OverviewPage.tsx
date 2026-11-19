import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { ChevronRight, Clock, Compass, FolderSearch, Globe, House, Sparkles, Trophy, User, type LucideIcon } from "lucide-react";
import { BiomeRow } from "../components/BiomeCard";
import { CategoryRow } from "../components/CategoryRow";
import { Ring } from "../components/Ring";
import { pct } from "../lib/format";
import { BIOMES_PATH, SETTINGS_PATH, sectionForGroup } from "../routes";
import { useSaves } from "../state/SavesContext";
import type { Group } from "../types/report";

const groupOrder: Group[] = ["progression", "collections", "exploration"];

function QuickStat({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: ReactNode }) {
  return <div className="quick-stats__item"><Icon className="quick-stats__icon" /><span>{label}</span><b className="quick-stats__value">{value}</b></div>;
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
  const mapPercent = report?.categories.find(c => c.id === "map")?.percent ?? null;
  const savedAt = report?.world?.savedAt ? new Date(report.world.savedAt * 1000) : null;

  return <div className="overview">
    <div className="overview__hero">
      <section className="panel completion">
        <div className="panel__head"><div><span className="eyebrow">VERIFIED PROGRESS</span><h2 className="panel__title">Embervale, uncovered</h2></div><Sparkles size={19} className="panel__icon" /></div>
        <div className="completion__body">
          <Ring percent={overall} label={report ? "VERIFIED" : "NOT ANALYSED"} />
          <div>
            {report ? <>
              <h3 className="completion__title">{report.character.name ?? "Your character"}'s verified progress</h3>
              <p className="completion__text">
                {report.overall.included.length > 0
                  ? `Based on ${new Intl.ListFormat("en", { type: "conjunction" }).format(report.overall.included)}, the categories with exact totals.`
                  : "No categories with exact totals yet."}
                {unknownCount > 0 && ` ${unknownCount} ${unknownCount === 1 ? "category can't be verified from save data yet, so it's" : "categories can't be verified from save data yet, so they're"} left out rather than counted as zero.`}
              </p>
            </> : <>
              <h3 className="completion__title">Your story starts here.</h3>
              <p className="completion__text">Connect your character save (and optionally its world save) to calculate real progress. We won't guess at missing data.</p>
            </>}
            <Link className="button button--text" to={SETTINGS_PATH}>{report ? "Change save" : "Choose a save in Settings"} <ChevronRight size={15} /></Link>
          </div>
        </div>
      </section>
      <section className="panel quick-stats">
        <div className="panel__head panel__head--center"><div><span className="eyebrow">CHARACTER</span><h2 className="panel__title">{report ? report.character.name ?? "Unnamed" : "Awaiting your saves"}</h2></div><div className="icon-badge">{report ? <User size={20} /> : <FolderSearch size={20} />}</div></div>
        <div className="quick-stats__list">
          <QuickStat icon={Trophy} label="Level" value={report?.character.level ?? "—"} />
          <QuickStat icon={Sparkles} label="Skill ranks learned" value={report?.character.skillRanks ?? "—"} />
          <QuickStat icon={Compass} label="Map revealed" value={pct(mapPercent, 1)} />
          <QuickStat icon={Globe} label="World" value={report ? report.world ? report.world.name ?? "Unnamed world" : "Not selected" : "—"} />
          <QuickStat icon={House} label="Bases" value={report?.world?.bases ?? "—"} />
          <QuickStat icon={Clock} label="World last saved" value={savedAt ? savedAt.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—"} />
        </div>
      </section>
    </div>
    {report && <div className="overview__groups">
      {groupOrder.map(group => {
        const section = sectionForGroup(group);
        return <GroupPanel key={group} title={section.label} path={section.path}>
          {report.categories.filter(c => c.group === group).map(c => <CategoryRow key={c.id} c={c} />)}
        </GroupPanel>;
      })}
      {report.biomes.length > 0 && <GroupPanel title="Biomes" path={BIOMES_PATH}>
        {report.biomes.map(b => <BiomeRow key={b.name} b={b} />)}
      </GroupPanel>}
    </div>}
  </div>;
}
