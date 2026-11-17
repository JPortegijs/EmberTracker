import type { Measure } from "../types/report";

const MEASURE_LABEL: Record<Measure, string> = {
  collected: "Collected",
  discovered: "Discovered",
  completed: "Completed",
  unknown: "Unknown",
};

export function MeasureBadge({ measure }: { measure: Measure }) {
  return <span className={`badge ${measure}`}>{MEASURE_LABEL[measure]}</span>;
}
