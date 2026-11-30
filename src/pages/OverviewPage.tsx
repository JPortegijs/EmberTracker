import type { ReactNode } from "react";
import { Link } from "react-router";
import { ChevronRight, Globe } from "lucide-react";
import { biomeTally } from "../components/BiomeCard";
import { Contours } from "../components/Contours";
import { EmberDial } from "../components/EmberDial";
import { Gauge } from "../components/Gauge";
import { ProgressBar } from "../components/ProgressBar";
import { cx } from "../lib/cx";
import { countLabel, isFoundOnly, pct } from "../lib/format";
import { ROMAN } from "../lib/roman";
import { BIOMES_PATH, COLLECTIONS_PATH, collectionsLink, MAP_PATH, SETTINGS_PATH } from "../routes";
import { useSaves } from "../state/SavesContext";
import type { Biome, BiomePart, Category } from "../types/report";

/** How many of the closest-to-complete biome categories "Within reach" lists. */
const REACH_COUNT = 6;
/** The most pips a "Within reach" row draws; larger totals are scaled down to this. */
const MAX_PIPS = 8;

const categoryPath = (c: Category) => (c.id === "map" ? MAP_PATH : collectionsLink(c.id));

/** Biome categories that are started or not, but not finished, fewest left first. */
function withinReach(biomes: Biome[]) {
  return biomes
    .flatMap((b, index) =>
      b.parts
        .filter((p): p is BiomePart & { found: number } => p.found !== null && p.total > 0 && p.found < p.total)
        .map(p => ({ biome: b.name, index, part: p, left: p.total - p.found })),
    )
    .sort((a, b) => a.left - b.left || b.part.found / b.part.total - a.part.found / a.part.total || a.index - b.index)
    .slice(0, REACH_COUNT);
}

function Pips({ found, total }: { found: number; total: number }) {
  const count = Math.min(total, MAX_PIPS);
  const lit = total <= MAX_PIPS ? found : Math.min(count - 1, Math.round((found / total) * count));
  return (
    <span className="reach__pips" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} className={cx("reach__pip", i < lit && "reach__pip--found")} />
      ))}
    </span>
  );
}

function Figure({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flame-banner__figure">
      <b className="flame-banner__figure-value">{value}</b>
      <span className="flame-banner__figure-label">{label}</span>
    </div>
  );
}

function Road({ biomes }: { biomes: Biome[] }) {
  return (
    <ol className="road">
      {biomes.map((b, i) => {
        const value = Math.min(100, Math.max(0, b.percent ?? 0));
        const t = biomeTally(b);
        return (
          <li
            key={b.name}
            className={cx("road__stop", value >= 100 ? "road__stop--complete" : value > 0 && "road__stop--started")}
          >
            <Link
              className="road__link"
              to={collectionsLink(undefined, b.name)}
              title={`${t.found.toLocaleString()} / ${t.total.toLocaleString()} found`}
            >
              <span className="road__node">
                <svg className="road__chart" viewBox="0 0 48 48" aria-hidden="true">
                  <circle className="road__track" cx="24" cy="24" r="21" />
                  {value > 0 && (
                    <circle
                      className="road__arc"
                      cx="24"
                      cy="24"
                      r="21"
                      pathLength={100}
                      strokeDasharray={`${value} 100`}
                      transform="rotate(-90 24 24)"
                    />
                  )}
                </svg>
                <span className="road__numeral">{ROMAN[i]}</span>
              </span>
              <span className="road__name">{b.name}</span>
              <b className="road__percent">{pct(b.percent)}</b>
              {b.revealed !== null && <span className="road__map">map {pct(b.revealed)}</span>}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

function PanelHead({ eyebrow, title, path, more }: { eyebrow: string; title: string; path: string; more: string }) {
  return (
    <div className="overview__panel-head">
      <div>
        <span className="eyebrow overview__panel-eyebrow">{eyebrow}</span>
        <h2 className="panel__title overview__panel-title">{title}</h2>
      </div>
      <Link className="button button--text overview__more" to={path}>
        {more}
        <ChevronRight size={14} />
      </Link>
    </div>
  );
}

function LedgerRow({ c }: { c: Category }) {
  return (
    <Link className="ledger__row" to={categoryPath(c)}>
      <span className="ledger__title">{c.title}</span>
      <b className="ledger__value">{countLabel(c)}</b>
      {c.measure !== "unknown" && !isFoundOnly(c) && <ProgressBar className="ledger__bar" percent={c.percent} />}
    </Link>
  );
}

export function OverviewPage() {
  const { report } = useSaves();
  const overall = report?.overall.percent ?? null;
  const unknownCount = report?.categories.filter(c => c.measure === "unknown").length ?? 0;
  const counted = report?.categories.filter(c => c.countsTowardOverall) ?? [];
  const collections = report?.categories.filter(c => !c.countsTowardOverall && c.group === "collections") ?? [];
  const journey = report?.categories.filter(c => !c.countsTowardOverall && c.group !== "collections") ?? [];
  const reach = report ? withinReach(report.biomes) : [];
  const hasRoad = report !== null && report.biomes.length > 0;

  return (
    <div className="overview">
      <section className={cx("panel flame-banner", hasRoad && "flame-banner--road")}>
        <Contours />
        <div className="flame-banner__dial">
          <EmberDial percent={overall} biomes={report?.biomes ?? []} label={report ? "VERIFIED" : "NOT ANALYSED"} />
        </div>
        <div className="flame-banner__body">
          <div className="flame-banner__top">
            <span className="eyebrow">{report ? "VERIFIED PROGRESS" : "EMBERVALE, UNCOVERED"}</span>
            <Link className="button button--text" to={SETTINGS_PATH}>
              {report ? "Change save" : "Choose a save in Settings"} <ChevronRight size={15} />
            </Link>
          </div>
          {report ? (
            <>
              <div className="flame-banner__name">
                <h2 className="flame-banner__title">{report.character.name ?? "Unnamed character"}</h2>
                <span className="flame-banner__world" title="World">
                  <Globe size={16} className="flame-banner__world-icon" />
                  {report.world ? (report.world.name ?? "Unnamed world") : "No world selected"}
                </span>
              </div>
              <p className="flame-banner__text">
                {report.overall.included.length > 0
                  ? `Based on ${new Intl.ListFormat("en", { type: "conjunction" }).format(report.overall.included)}, the categories with exact totals.`
                  : "No categories with exact totals yet."}
                {unknownCount > 0 &&
                  ` ${unknownCount} ${unknownCount === 1 ? "category can't be verified from save data yet, so it's" : "categories can't be verified from save data yet, so they're"} left out rather than counted as zero.`}
              </p>
              <div className="flame-banner__figures">
                <Figure label="Level" value={report.character.level ?? "—"} />
                <Figure label="Skill ranks" value={report.character.skillRanks ?? "—"} />
                <Figure label="Bases" value={report.world?.bases ?? "—"} />
              </div>
            </>
          ) : (
            <>
              <h2 className="flame-banner__title">Your story starts here.</h2>
              <p className="flame-banner__text">
                Connect your character save (and optionally its world save) to calculate real progress. We won't guess
                at missing data.
              </p>
            </>
          )}
        </div>
        {hasRoad && (
          <div className="flame-banner__road">
            <Road biomes={report.biomes} />
          </div>
        )}
      </section>

      {report && (
        <div className="overview__lower">
          {report.biomes.length > 0 && (
            <section className="panel overview__panel reach">
              <PanelHead eyebrow="Within reach" title="Closest to complete" path={BIOMES_PATH} more="Biomes" />
              <div className="overview__panel-body">
                {reach.length > 0 ? (
                  <ul className="reach__list">
                    {reach.map(({ biome, index, part, left }) => (
                      <li key={`${biome}-${part.id}`}>
                        <Link className="reach__row" to={collectionsLink(part.id, biome)}>
                          <span className="reach__glyph">
                            <b className="reach__numeral">{ROMAN[index]}</b>
                          </span>
                          <span className="reach__text">
                            <span className="reach__what">{part.title}</span>
                            <span className="reach__where">
                              {biome} · {part.found} of {part.total}, {left} left
                            </span>
                          </span>
                          <Pips found={part.found} total={part.total} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="copy copy--fine">Every category with a total in a biome is complete.</p>
                )}
              </div>
            </section>
          )}

          {counted.length > 0 && (
            <section className="panel overview__panel">
              <PanelHead eyebrow="In your total" title="The Flame's work" path={COLLECTIONS_PATH} more="Collections" />
              <div className="overview__panel-body">
                <ul className="gauges">
                  {counted.map(c => (
                    <li key={c.id}>
                      <Link className="gauges__item" to={categoryPath(c)}>
                        <Gauge percent={c.percent} />
                        <span className="gauges__count">{countLabel(c)}</span>
                        <span className="gauges__title">{c.title}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}

          <section className="panel overview__panel overview__panel--ledger">
            <PanelHead
              eyebrow="Collections & exploration"
              title="The ledger"
              path={COLLECTIONS_PATH}
              more="Collections"
            />
            <div className="overview__panel-body">
              <div className="ledger">
                {collections.length > 0 && (
                  <div className="ledger__column">
                    <h3 className="eyebrow ledger__heading">Collections</h3>
                    {collections.map(c => (
                      <LedgerRow key={c.id} c={c} />
                    ))}
                  </div>
                )}
                {journey.length > 0 && (
                  <div className="ledger__column">
                    <h3 className="eyebrow ledger__heading">Journey</h3>
                    {journey.map(c => (
                      <LedgerRow key={c.id} c={c} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
