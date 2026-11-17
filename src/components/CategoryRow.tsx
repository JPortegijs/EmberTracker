import { countLabel } from "../lib/format";
import type { Category } from "../types/report";
import { MeasureBadge } from "./MeasureBadge";
import { ProgressBar } from "./ProgressBar";

export function CategoryRow({ c }: { c: Category }) {
  return <div className="cat-row">
    <span className="cat-row-title">{c.title}</span>
    <MeasureBadge measure={c.measure} />
    <ProgressBar percent={c.percent} measure={c.measure} />
    <b>{countLabel(c)}</b>
  </div>;
}
