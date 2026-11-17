import type { Measure } from "../types/report";

export function ProgressBar({ percent, measure }: { percent: number | null; measure: Measure }) {
  return <div className={`bar ${measure}`}><span style={{ width: `${Math.min(100, percent ?? 0)}%` }} /></div>;
}
