import { cx } from "../lib/cx";
import { roundPercent } from "../lib/format";
import { ROMAN } from "../lib/roman";
import type { Biome } from "../types/report";

const CENTER = 165;
const CORE_RADIUS = 104;
const CROWN_RADIUS = 136;
const NUMERAL_RADIUS = 157;
/** Degrees per biome arc and the gap between arcs; eight arcs of 41° and gaps of 4° close the circle. */
const ARC = 41;
const GAP = 4;
const SLOTS = 8;

const clamp = (n: number | null) => Math.min(100, Math.max(0, n ?? 0));

/**
 * The overall percentage as a ring, crowned by one arc per biome in the order they're explored. Arc lengths are set
 * with SVG attributes so no inline style is needed.
 */
export function EmberDial({ percent, biomes, label }: { percent: number | null; biomes: Biome[]; label: string }) {
  return (
    <div className="ember-dial">
      <svg className="ember-dial__chart" viewBox="0 0 330 330" aria-hidden="true">
        <defs>
          <linearGradient id="ember-dial-gradient" x1="0" y1="1" x2="1" y2="0">
            <stop className="ember-dial__stop--start" offset="0" />
            <stop className="ember-dial__stop--middle" offset=".55" />
            <stop className="ember-dial__stop--end" offset="1" />
          </linearGradient>
        </defs>
        <circle className="ember-dial__track ember-dial__track--core" cx={CENTER} cy={CENTER} r={CORE_RADIUS} />
        {percent !== null && percent > 0 && (
          <circle
            className="ember-dial__core"
            cx={CENTER}
            cy={CENTER}
            r={CORE_RADIUS}
            pathLength={100}
            strokeDasharray={`${clamp(percent)} 100`}
            transform={`rotate(-90 ${CENTER} ${CENTER})`}
          />
        )}
        {Array.from({ length: SLOTS }, (_, i) => {
          const b = biomes[i];
          const value = clamp(b?.percent ?? null);
          const start = -90 + i * (ARC + GAP) + GAP / 2;
          const angle = ((start + ARC / 2) * Math.PI) / 180;
          const rotate = `rotate(${start} ${CENTER} ${CENTER})`;
          return (
            <g key={i}>
              <circle
                className="ember-dial__track"
                cx={CENTER}
                cy={CENTER}
                r={CROWN_RADIUS}
                pathLength={360}
                strokeDasharray={`${ARC} 360`}
                transform={rotate}
              />
              {value > 0 && (
                <circle
                  className={cx("ember-dial__arc", value >= 100 && "ember-dial__arc--complete")}
                  cx={CENTER}
                  cy={CENTER}
                  r={CROWN_RADIUS}
                  pathLength={360}
                  strokeDasharray={`${(ARC * value) / 100} 360`}
                  transform={rotate}
                />
              )}
              {b && (
                <text
                  className={cx("ember-dial__numeral", value > 0 && "ember-dial__numeral--lit")}
                  x={CENTER + NUMERAL_RADIUS * Math.cos(angle)}
                  y={CENTER + NUMERAL_RADIUS * Math.sin(angle)}
                >
                  {ROMAN[i]}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="ember-dial__value">
        <strong className="ember-dial__number">
          {percent === null ? "—" : roundPercent(percent)}
          <small className="ember-dial__unit">%</small>
        </strong>
        <span className="ember-dial__label">{label}</span>
      </div>
    </div>
  );
}
