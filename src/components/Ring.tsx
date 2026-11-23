import { roundPercent } from "../lib/format";

const RADIUS = 85.5;

/** A circular progress chart; the arc length is set with SVG attributes so no inline style is needed. */
export function Ring({ percent, label }: { percent: number | null; label: string }) {
  const value = Math.min(100, Math.max(0, percent ?? 0));
  return <div className="ring">
    <svg className="ring__chart" viewBox="0 0 180 180" aria-hidden="true">
      <defs>
        <linearGradient id="ring-gradient" x1="0" y1="1" x2="1" y2="0">
          <stop className="ring__stop--start" offset="0" />
          <stop className="ring__stop--middle" offset=".55" />
          <stop className="ring__stop--end" offset="1" />
        </linearGradient>
      </defs>
      <circle className="ring__track" cx="90" cy="90" r={RADIUS} />
      <circle className="ring__arc" cx="90" cy="90" r={RADIUS} pathLength={100} strokeDasharray={`${value} 100`} transform="rotate(-90 90 90)" />
    </svg>
    <div className="ring__value">
      <strong className="ring__number">{percent === null ? "—" : roundPercent(percent)}<small className="ring__unit">%</small></strong>
      <span className="ring__label">{label}</span>
    </div>
  </div>;
}
