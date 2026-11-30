import { useMemo, useState } from "react";
import { Link } from "react-router";
import { Search, Warehouse } from "lucide-react";
import { EmptyState } from "../components/EmptyState";
import { EntryIcon } from "../components/EntryTile";
import { cx } from "../lib/cx";
import { fillPlan, type FilledChest, type FilledGroup, type StoredItem } from "../lib/storagePlan";
import { entryLink } from "../routes";
import { useSaves } from "../state/SavesContext";
import type { Report } from "../types/report";

export function StoragePage() {
  const { report } = useSaves();
  if (!report) {
    return (
      <EmptyState icon={<Warehouse />} title="Storage plan">
        Select a character save in Settings to see which items go into which chest, and which ones you've found.
      </EmptyState>
    );
  }
  return <Storage report={report} />;
}

const countItems = (chests: FilledChest[]) =>
  chests.reduce((n, c) => n + c.sections.reduce((m, s) => m + s.items.length, 0), 0);

function Storage({ report }: { report: Report }) {
  const [query, setQuery] = useState("");
  const plan = useMemo(() => fillPlan(report.categories), [report]);
  const needle = query.trim().toLowerCase();

  // A chest or section whose name matches shows whole; otherwise only the items that match.
  const shown = useMemo(() => {
    if (!needle) return plan;
    const has = (s?: string) => !!s && s.toLowerCase().includes(needle);
    return plan
      .map(g => ({
        ...g,
        chests: g.chests
          .map(c =>
            has(g.title) || has(c.name)
              ? c
              : {
                  ...c,
                  sections: c.sections
                    .map(s => (has(s.title) ? s : { ...s, items: s.items.filter(i => has(i.entry.name)) }))
                    .filter(s => s.items.length > 0),
                },
          )
          .filter(c => c.sections.length > 0),
      }))
      .filter(g => g.chests.length > 0);
  }, [plan, needle]);

  const chests = plan.flatMap(g => g.chests);
  const items = chests.flatMap(c => c.sections.flatMap(s => s.items));
  const found = items.filter(i => i.entry.done).length;

  return (
    <div className="storage">
      <section className="panel storage__summary">
        <div className="storage__stats">
          <Stat value={chests.length} label="Chests" />
          <Stat value={items.length} label="Items" />
          <Stat value={found} label="Picked up so far" />
          <Stat value={items.length - found} label="Still to find" />
        </div>
        <label className="search-field storage__search">
          <Search className="search-field__icon" size={16} />
          <input
            className="search-field__input"
            value={query}
            placeholder="Where does it go? Search an item, section or chest"
            onChange={e => setQuery(e.target.value)}
          />
        </label>
        <nav className="storage__jump">
          {plan.flatMap(g =>
            g.chests.map(c => (
              <button
                key={c.number}
                className={cx("storage__chip", `storage--${g.id}`)}
                onClick={() =>
                  document
                    .getElementById(`chest-${c.number}`)
                    ?.scrollIntoView({ behavior: "smooth", block: "start", inline: "start" })
                }
              >
                <span className="storage__chip-number">{c.number}</span>
                {c.name}
              </button>
            )),
          )}
        </nav>
      </section>

      {shown.map(g => (
        <GroupSection key={g.id} g={g} />
      ))}
      {shown.length === 0 && <p className="copy">Nothing matches "{query.trim()}".</p>}
      <p className="copy copy--fine">
        Each item has one chest: the first one that names it. Named items keep the plan's order, the rest are sorted by
        tier. Dimmed items haven't been picked up by this character yet, and event, DLC and Twitch-drop items only
        appear once found. Select any item to see what it's used for.
      </p>
    </div>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="storage__stat">
      <strong className="storage__stat-value">{value.toLocaleString()}</strong>
      <span className="eyebrow storage__stat-label">{label}</span>
    </div>
  );
}

function GroupSection({ g }: { g: FilledGroup }) {
  const first = g.chests[0].number;
  const last = g.chests[g.chests.length - 1].number;
  return (
    <section className={cx("panel", "storage-category", `storage--${g.id}`)}>
      <div className="panel__head panel__head--center">
        <div className="storage-category__title">
          <div className="storage-category__badge">
            <g.icon size={22} />
          </div>
          <div>
            <h2 className="panel__title panel__title--flush">{g.title}</h2>
            <span className="storage-category__near">
              {first === last ? `Chest ${first}` : `Chests ${first}–${last}`}
            </span>
          </div>
        </div>
        <span className="storage-category__tally">{countItems(g.chests).toLocaleString()} items</span>
      </div>
      <div className="storage-category__chests">
        {g.chests.map(c => (
          <ChestCard key={c.number} chest={c} />
        ))}
      </div>
    </section>
  );
}

function ChestCard({ chest }: { chest: FilledChest }) {
  const items = chest.sections.flatMap(s => s.items);
  const found = items.filter(i => i.entry.done).length;
  return (
    <article id={`chest-${chest.number}`} className="chest">
      <header className="chest__head">
        <span className="chest__number">{String(chest.number).padStart(2, "0")}</span>
        <div className="chest__heading">
          <h3 className="chest__name">{chest.name}</h3>
          <span className="chest__note">{chest.note}</span>
        </div>
        <span className="chest__tally" title="Picked up at least once">
          {found} / {items.length}
        </span>
      </header>
      <div className="chest__body">
        {items.length === 0 && (
          <p className="copy copy--fine chest__empty">Empty for now: everything has a chest of its own.</p>
        )}
        {chest.sections.map((s, i) => (
          <div key={s.title ?? i} className="chest__section">
            {s.title && (
              <div className="eyebrow chest__section-title">
                {s.title}
                <span className="chest__section-count">{s.items.length}</span>
              </div>
            )}
            <ul className="chest__items">
              {s.items.map(item => (
                <ChestItem key={`${item.source}-${item.entry.id}`} item={item} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </article>
  );
}

function ChestItem({ item: { source, entry: e } }: { item: StoredItem }) {
  return (
    <li>
      <Link
        className={cx("chest__item", !e.done && "chest__item--missing")}
        to={entryLink(source, e.id)}
        title={e.done ? e.name : `${e.name}: not picked up yet`}
      >
        <EntryIcon category={source} icon={e.icon} small />
        <span className="chest__item-name">{e.name}</span>
      </Link>
    </li>
  );
}
