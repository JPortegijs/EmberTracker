import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { CheckCircle2, ChevronRight, Circle, LoaderCircle, ScrollText } from "lucide-react";
import { entryDetail } from "../api/saves";
import { EmptyState } from "../components/EmptyState";
import { EntryIcon, EntryTile } from "../components/EntryTile";
import { MapView } from "../components/MapView";
import { cx } from "../lib/cx";
import { landmarks } from "../lib/landmarks";
import { useMapImage } from "../lib/mapImage";
import { collectionsLink, MAP_PATH } from "../routes";
import { useSaves } from "../state/SavesContext";
import type { Detail, Report } from "../types/report";

export function EntryPage() {
  const { report } = useSaves();
  if (!report) {
    return (
      <EmptyState icon={<ScrollText />} title="Details">
        Select a character save in Settings to see details for this entry.
      </EmptyState>
    );
  }
  return <EntryDetails report={report} />;
}

function EntryDetails({ report }: { report: Report }) {
  const { category = "", id = "" } = useParams();
  const [detail, setDetail] = useState<Detail | null | undefined>(undefined);
  const [error, setError] = useState("");

  // A new report means new flags, so the details are fetched again whenever the save changes.
  useEffect(() => {
    let live = true;
    entryDetail(category, Number(id))
      .then(d => {
        if (live) {
          setDetail(d);
          setError("");
        }
      })
      .catch(e => {
        if (live) setError(String(e));
      });
    return () => {
      live = false;
    };
  }, [report, category, id]);

  if (error) return <div className="notice notice--error">{error}</div>;
  if (detail === undefined) {
    return (
      <div className="panel loading-panel">
        <LoaderCircle className="loading-panel__spinner u-spin" size={26} />
        <span>Looking it up…</span>
      </div>
    );
  }
  if (detail === null) {
    return (
      <EmptyState icon={<ScrollText />} title="Not found">
        This entry isn't in the current game data. It may have been removed in a game update.
      </EmptyState>
    );
  }
  return <DetailView d={detail} report={report} />;
}

function DetailView({ d, report }: { d: Detail; report: Report }) {
  const { entry } = d;
  const image = useMapImage(report);
  const status = entry.done ? "Found" : entry.limited ? "Missing · event, DLC or Twitch drop" : "Missing";
  const where = [d.categoryTitle, entry.biome, entry.group].filter(Boolean).join(" · ");

  return (
    <div className="entry">
      <section className="panel entry__hero">
        <EntryIcon category={d.category} icon={entry.icon} large />
        <div className="entry__title">
          <span className="eyebrow">{where}</span>
          <h2 className="panel__title">{entry.name}</h2>
          <span className={cx("entry__status", entry.done && "entry__status--done")}>
            {entry.done ? <CheckCircle2 size={16} /> : <Circle size={16} />} {status}
          </span>
        </div>
        <Link className="button button--text entry__back" to={collectionsLink(d.category)}>
          All {d.categoryTitle.toLowerCase()} <ChevronRight size={15} />
        </Link>
      </section>

      <div className="entry__main">
        {d.texts.map((t, i) => (
          <section key={i} className="panel entry__panel">
            <div className="eyebrow">{t.label}</div>
            <p className="copy entry__text">{t.body}</p>
          </section>
        ))}

        {d.steps.length > 0 && (
          <section className="panel entry__panel">
            <div className="eyebrow">Steps</div>
            <ol className="entry__steps">
              {d.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </section>
        )}

        {d.recipes.map((r, i) => (
          <section key={i} className="panel entry__panel">
            <div className="entry__panel-head">
              <div className="eyebrow">
                {r.label}
                {r.count > 1 ? ` · makes ${r.count}` : ""}
              </div>
              <span className="copy copy--fine">
                {[r.station, r.states.join(", ") || "Not seen yet"].filter(Boolean).join(" · ")}
              </span>
            </div>
            {r.inputs.length > 0 ? (
              <div className="collections__tiles">
                {r.inputs.map(l => (
                  <EntryTile key={`${l.category}:${l.id}`} {...l} sub={l.note} />
                ))}
              </div>
            ) : (
              <p className="copy copy--fine">No ingredients listed.</p>
            )}
          </section>
        ))}

        {d.sections.map(s => (
          <section key={s.title} className="panel entry__panel">
            <div className="eyebrow">{s.title}</div>
            <div className="collections__tiles">
              {s.links.map(l => (
                <EntryTile key={`${l.category}:${l.id}`} {...l} sub={l.note} />
              ))}
            </div>
          </section>
        ))}

        {d.texts.length + d.steps.length + d.recipes.length + d.sections.length === 0 && (
          <p className="copy copy--fine">The game files have no description for this entry.</p>
        )}
      </div>

      <aside className="entry__side">
        {d.places.length > 0 && image && (
          <section className="panel entry__panel">
            <div className="entry__panel-head">
              <div className="eyebrow">{d.places.length === 1 ? "Where it is" : `${d.places.length} places`}</div>
              <Link className="button button--text" to={MAP_PATH}>
                Full map <ChevronRight size={15} />
              </Link>
            </div>
            <MapView
              compact
              image={image}
              scale={report.catalogue.mapScale}
              focus={d.places}
              biomes={report.biomes.map(b => b.name)}
              landmarks={landmarks(report)}
              markers={d.places.map((p, i) => ({ key: String(i), pos: p, done: entry.done, label: entry.name }))}
            />
          </section>
        )}

        {d.facts.length > 0 && (
          <section className="panel entry__panel">
            <dl className="entry__facts">
              {d.facts.map((f, i) => (
                <div key={i} className="entry__fact">
                  <dt>{f.label}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {d.variants.length > 0 && (
          <section className="panel entry__panel">
            <div className="eyebrow">Variants</div>
            <dl className="entry__facts">
              {d.variants.map((v, i) => (
                <div key={i} className="entry__fact">
                  <dt>{v.label}</dt>
                  <dd>{v.states.join(", ") || "Not found"}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </aside>
    </div>
  );
}
