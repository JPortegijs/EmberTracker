import { useMemo, type ReactNode } from "react";
import { Link } from "react-router";
import {
  BookOpen,
  ChevronRight,
  Clock,
  Globe,
  House,
  Sparkle,
  Sparkles,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { EmptyState } from "../components/EmptyState";
import { fmtDate } from "../lib/format";
import { namedAltars } from "../lib/altars";
import { altarSize, CELL_METRES, homesInZone, loadPlan, paintedCells } from "../lib/buildPlan";
import { fillPlan } from "../lib/storagePlan";
import { BUILD_PATH, characterSections, STORAGE_PATH } from "../routes";
import { useSaves } from "../state/SavesContext";
import type { Report, SkillRank } from "../types/report";

export function CharacterPage() {
  const { report } = useSaves();
  if (!report) {
    return (
      <EmptyState icon={<UserRound />} title="Your character">
        Select a character save in Settings to see this character and the plans you keep for it.
      </EmptyState>
    );
  }
  return <Character report={report} />;
}

function Character({ report }: { report: Report }) {
  const { character, world } = report;
  return (
    <div className="character">
      <section className="panel hero">
        <div className="hero__top">
          <div className="hero__crest" title="Character level">
            <div className="hero__crest-inner">
              <div className="hero__crest-text">
                <span className="hero__crest-label">LEVEL</span>
                <strong className="hero__crest-value">{character.level ?? "?"}</strong>
              </div>
            </div>
          </div>
          <div className="hero__identity">
            <span className="eyebrow eyebrow--gold">ACTIVE CHARACTER</span>
            <h2 className="hero__name">{character.name ?? "Unnamed Flameborn"}</h2>
            <div className="hero__meta">
              <span className="hero__meta-item">
                <Globe size={15} />
                {world ? (world.name ?? "Unnamed world") : "No world save selected"}
              </span>
              {world?.savedAt && (
                <span className="hero__meta-item">
                  <Clock size={15} />
                  Saved {fmtDate(world.savedAt * 1000)}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="hero__stats">
          <Fact icon={Sparkle} label="Experience" value={character.xp?.toLocaleString() ?? "—"} />
          <Fact icon={Sparkles} label="Skill ranks" value={character.skillRanks ?? "—"} />
          <Fact icon={BookOpen} label="Skills learned" value={character.skills.length} />
          <Fact icon={House} label="Bases" value={world?.bases ?? "—"} />
        </div>
      </section>

      {character.skills.length > 0 && <Skills skills={character.skills} />}

      <div className="eyebrow character__heading">YOUR PLANS</div>
      <div className="character__plans">
        <StoragePlanCard report={report} />
        <BuildPlanCard report={report} />
      </div>
    </div>
  );
}

function Fact({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: ReactNode }) {
  return (
    <div className="hero__stat">
      <Icon size={18} className="hero__stat-icon" />
      <strong className="hero__stat-value">{value}</strong>
      <span className="eyebrow hero__stat-label">{label}</span>
    </div>
  );
}

function Skills({ skills }: { skills: SkillRank[] }) {
  const ranks = skills.reduce((n, s) => n + s.rank, 0);
  return (
    <section className="panel stat-card">
      <div className="stat-card__head">
        <div>
          <h2 className="panel__title panel__title--flush">Learned skills</h2>
          <p className="copy stat-card__note">
            Skills this character has put points into, by name. Attribute nodes that share a name, like Dexterity, are
            added together.
          </p>
        </div>
        <div className="stat-card__figure">
          <strong className="stat-card__value">{skills.length}</strong>
          <span className="stat-card__caption">{ranks} ranks</span>
        </div>
      </div>
      <div className="skills">
        {skills.map(s => (
          <div key={s.name} className="skills__item" title={s.description}>
            <span className="skills__name">{s.name}</span>
            <b className="skills__rank">
              {s.rank} / {s.max}
            </b>
          </div>
        ))}
      </div>
    </section>
  );
}

function StoragePlanCard({ report }: { report: Report }) {
  const section = characterSections.find(s => s.path === STORAGE_PATH)!;
  const { chests, items, found } = useMemo(() => {
    const chests = fillPlan(report.categories).flatMap(g => g.chests);
    const items = chests.flatMap(c => c.sections.flatMap(s => s.items));
    return { chests: chests.length, items: items.length, found: items.filter(i => i.entry.done).length };
  }, [report]);

  return (
    <Link className="panel plan-card" to={STORAGE_PATH}>
      <div className="plan-card__head">
        <div className="icon-badge">
          <section.icon size={22} />
        </div>
        <div>
          <h3 className="plan-card__title">{section.title}</h3>
          <p className="copy plan-card__text">{section.intro}</p>
        </div>
      </div>
      <div className="plan-card__facts">
        <span>
          <b>{chests}</b> chests
        </span>
        <span>
          <b>{items.toLocaleString()}</b> items
        </span>
        <span>
          <b>{found.toLocaleString()}</b> picked up
        </span>
      </div>
      <span className="plan-card__open">
        Open {section.title.toLowerCase()} <ChevronRight size={15} />
      </span>
    </Link>
  );
}

/** The free plan, or with a world save the plans of its altars. */
function BuildPlanCard({ report }: { report: Report }) {
  const section = characterSections.find(s => s.path === BUILD_PATH)!;
  const altars = namedAltars(report);
  const { level, painted, homes, planned } = useMemo(() => {
    const plans = altars.length > 0 ? altars.map(a => loadPlan(a.planKey, a.planLevel)) : [loadPlan()];
    return {
      level: plans[0].level,
      painted: plans.reduce((n, p) => n + paintedCells(p), 0),
      homes: new Set(plans.flatMap(p => homesInZone(p).map(h => h.survivor))).size,
      planned: plans.filter(p => paintedCells(p) > 0).length,
    };
  }, [altars]);
  const size = altarSize(level);

  return (
    <Link className="panel plan-card" to={BUILD_PATH}>
      <div className="plan-card__head">
        <div className="icon-badge">
          <section.icon size={22} />
        </div>
        <div>
          <h3 className="plan-card__title">{section.title}</h3>
          <p className="copy plan-card__text">{section.intro}</p>
        </div>
      </div>
      <div className="plan-card__facts">
        {altars.length > 0 ? (
          <span>
            <b>{planned}</b> of {altars.length} altars planned
          </span>
        ) : (
          <>
            <span>
              Altar level <b>{level}</b>
            </span>
            <span>
              <b>
                {size} × {size}
              </b>{" "}
              m
            </span>
          </>
        )}
        <span>
          <b>{(painted * CELL_METRES * CELL_METRES).toLocaleString()}</b> m² planned
        </span>
        <span>
          <b>{homes}</b> {homes === 1 ? "survivor" : "survivors"} housed
        </span>
      </div>
      <span className="plan-card__open">
        Open {section.title.toLowerCase()} <ChevronRight size={15} />
      </span>
    </Link>
  );
}
