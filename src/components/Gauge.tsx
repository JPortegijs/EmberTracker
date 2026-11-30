import { cx } from "../lib/cx";
import { pct } from "../lib/format";

/** A small circular progress chart with the percentage in the middle. */
export function Gauge({ percent }: { percent: number | null }) {
  const value = Math.min(100, Math.max(0, percent ?? 0));
  return (
    <svg className={cx("gauge", value >= 100 && "gauge--complete")} viewBox="0 0 92 92" aria-hidden="true">
      <circle className="gauge__track" cx="46" cy="46" r="38" />
      {value > 0 && (
        <circle
          className="gauge__arc"
          cx="46"
          cy="46"
          r="38"
          pathLength={100}
          strokeDasharray={`${value} 100`}
          transform="rotate(-90 46 46)"
        />
      )}
      <text className="gauge__value" x="46" y="46">
        {pct(percent)}
      </text>
    </svg>
  );
}
