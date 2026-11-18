import { CategoryCard } from "../components/CategoryCard";
import { EmptyState } from "../components/EmptyState";
import { sectionForGroup } from "../routes";
import { useSaves } from "../state/SavesContext";
import type { Group } from "../types/report";

export function CategoryPage({ group }: { group: Group }) {
  const { report } = useSaves();
  const section = sectionForGroup(group);

  if (!report) {
    return <EmptyState icon={<section.icon />} title={`${section.label} tracking`}>
      Select a character save in the save manager to see verified progress for this section.
    </EmptyState>;
  }

  return <div className="category-page">
    {report.categories.filter(c => c.group === group).map(c => <CategoryCard key={c.id} c={c} />)}
  </div>;
}
