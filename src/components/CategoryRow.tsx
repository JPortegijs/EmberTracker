import { countLabel, isFoundOnly } from "../lib/format";
import type { Category } from "../types/report";
import { ProgressBar } from "./ProgressBar";

export function CategoryRow({ c }: { c: Category }) {
  return <div className="stat-row">
    <span className="stat-row__title">{c.title}</span>
    <b className="stat-row__value">{countLabel(c)}</b>
    {c.measure !== "unknown" && !isFoundOnly(c) && <ProgressBar className="stat-row__bar" percent={c.percent} />}
  </div>;
}
