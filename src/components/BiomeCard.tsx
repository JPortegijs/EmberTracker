import { Link } from "react-router";
import { ChevronRight } from "lucide-react";
import { cx } from "../lib/cx";
import { pct } from "../lib/format";
import { collectionsLink, MAP_PATH } from "../routes";
import type { Biome, BiomePart } from "../types/report";
import { ProgressBar } from "./ProgressBar";

/** Everything with a readable save and a total in this biome, added up. */
export const biomeTally = (b: Biome) => {
  const parts = b.parts.filter(p => p.found !== null);
  return { found: parts.reduce((n, p) => n + p.found!, 0), total: parts.reduce((n, p) => n + p.total, 0) };
};

function PartRow({ p, biome }: { p: BiomePart; biome: string }) {
  const complete = p.total > 0 && p.found === p.total;
  const value =
    p.total === 0 ? "None here" : p.found === null ? `Needs world save · ${p.total}` : `${p.found} / ${p.total}`;
  const content = (
    <>
      <span className="biome-parts__label">
        {p.title}
        {p.total > 0 && <ChevronRight className="biome-parts__chevron" size={14} />}
      </span>
      <b className={cx("biome-parts__value", complete && "biome-parts__value--done")}>{value}</b>
    </>
  );
  return p.total === 0 ? (
    <div className="biome-parts__row">{content}</div>
  ) : (
    <Link className="biome-parts__row biome-parts__row--link" to={collectionsLink(p.id, biome)}>
      {content}
    </Link>
  );
}

export function BiomeCard({ b }: { b: Biome }) {
  const t = biomeTally(b);
  return (
    <section
      className={cx("panel stat-card biome-card", b.percent !== null && b.percent >= 100 && "stat-card--complete")}
    >
      <div className="stat-card__head">
        <h2 className="panel__title panel__title--flush">{b.name}</h2>
        <div className="stat-card__figure">
          <strong className="stat-card__value">{pct(b.percent)}</strong>
          <span className="stat-card__caption">
            {t.found.toLocaleString()} / {t.total.toLocaleString()} found
          </span>
        </div>
      </div>
      <ProgressBar percent={b.percent} />
      <div className="biome-parts">
        {b.parts.map(p => (
          <PartRow key={p.id} p={p} biome={b.name} />
        ))}
        {b.revealed !== null && (
          <Link className="biome-parts__row biome-parts__row--link" to={MAP_PATH}>
            <span className="biome-parts__label">
              Map uncovered
              <ChevronRight className="biome-parts__chevron" size={14} />
            </span>
            <b className={cx("biome-parts__value", b.revealed >= 100 && "biome-parts__value--done")}>
              {pct(b.revealed)}
            </b>
          </Link>
        )}
      </div>
    </section>
  );
}
