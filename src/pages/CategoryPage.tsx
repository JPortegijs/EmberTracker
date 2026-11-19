import { CategoryCard } from "../components/CategoryCard";
import { EmptyState } from "../components/EmptyState";
import { sectionForGroup } from "../routes";
import { useSaves } from "../state/SavesContext";
import type { Group, SkillRank } from "../types/report";

export function CategoryPage({ group }: { group: Group }) {
  const { report } = useSaves();
  const section = sectionForGroup(group);

  if (!report) {
    return <EmptyState icon={<section.icon />} title={`${section.label} tracking`}>
      Select a character save in Settings to see verified progress for this section.
    </EmptyState>;
  }

  return <div className="category-page">
    {report.categories.filter(c => c.group === group).map(c => <CategoryCard key={c.id} c={c} />)}
    {group === "progression" && report.character.skills.length > 0 && <Skills skills={report.character.skills} />}
  </div>;
}

function Skills({ skills }: { skills: SkillRank[] }) {
  const ranks = skills.reduce((n, s) => n + s.rank, 0);
  return <section className="panel stat-card category-page__wide">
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
      {skills.map(s => <div key={s.name} className="skills__item" title={s.description}>
        <span className="skills__name">{s.name}</span>
        <b className="skills__rank">{s.rank} / {s.max}</b>
      </div>)}
    </div>
  </section>;
}
