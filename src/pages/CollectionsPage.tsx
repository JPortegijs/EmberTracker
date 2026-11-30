import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Boxes, Search } from "lucide-react";
import { EmptyState } from "../components/EmptyState";
import { EntryTile } from "../components/EntryTile";
import { Select } from "../components/Select";
import { cx } from "../lib/cx";
import { isCounted } from "../lib/format";
import { useSaves } from "../state/SavesContext";
import type { Category, Entry, Report } from "../types/report";

const STATUSES = [
  { id: "missing", label: "Missing" },
  { id: "found", label: "Found" },
  { id: "all", label: "All" },
] as const;
type Status = (typeof STATUSES)[number]["id"];

const NO_BIOME = "none";
/** Tiles rendered per category before "show all", so huge lists stay responsive. */
const PAGE_SIZE = 120;

export function CollectionsPage() {
  const { report } = useSaves();
  if (!report) {
    return (
      <EmptyState icon={<Boxes />} title="Collections">
        Select a character save in Settings to see what you've found and what's still out there.
      </EmptyState>
    );
  }
  return <Collections report={report} />;
}

function Collections({ report }: { report: Report }) {
  const [params, setParams] = useSearchParams();
  const category = params.get("category") ?? "";
  const biome = params.get("biome") ?? "";
  const status = (STATUSES.some(s => s.id === params.get("status")) ? params.get("status") : "missing") as Status;
  const query = params.get("q") ?? "";

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const categories = useMemo(() => report.categories.filter(c => c.entries.length > 0), [report]);
  const biomeNames = report.biomes.map(b => b.name);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const inBiome = (e: Entry) => !biome || (biome === NO_BIOME ? !e.biome : e.biome === biome);
    const matches = (e: Entry) =>
      (status === "all" || (status === "found" ? e.done : !e.done && isCounted(e))) &&
      (!needle || `${e.name} ${e.group} ${e.biome}`.toLowerCase().includes(needle));
    return categories
      .filter(c => !category || c.id === category)
      .map(c => {
        const local = c.entries.filter(inBiome);
        return {
          c,
          found: local.filter(e => e.done).length,
          total: local.filter(isCounted).length,
          entries: local.filter(matches),
        };
      })
      .filter(s => s.total > 0);
  }, [categories, category, biome, status, query]);

  // An item only has a biome when the game places it in the world or lists it in a journal set.
  const withoutBiomes =
    biome && biome !== NO_BIOME
      ? categories.filter(c => (!category || c.id === category) && !c.entries.some(e => e.biome))
      : [];

  return (
    <div className="collections">
      <div className="panel collections__filters">
        <label className="search-field collections__search">
          <Search className="search-field__icon" size={16} />
          <input
            className="search-field__input"
            value={query}
            placeholder="Search by name, set or biome"
            onChange={e => set("q", e.target.value)}
          />
        </label>
        <Select
          label="Category"
          value={category}
          onChange={v => set("category", v)}
          options={[{ value: "", label: "All categories" }, ...categories.map(c => ({ value: c.id, label: c.title }))]}
        />
        <Select
          label="Biome"
          value={biome}
          onChange={v => set("biome", v)}
          options={[
            { value: "", label: "All biomes" },
            ...biomeNames.map(b => ({ value: b, label: b })),
            { value: NO_BIOME, label: "No biome" },
          ]}
        />
        <div className="segmented">
          {STATUSES.map(s => (
            <button
              key={s.id}
              className={cx("segmented__option", s.id === status && "segmented__option--active")}
              onClick={() => set("status", s.id === "missing" ? "" : s.id)}
            >
              <span className="segmented__label">{s.label}</span>
            </button>
          ))}
        </div>
      </div>

      {shown.map(s => (
        <CollectionsSection key={s.c.id} {...s} biomes={biomeNames} biomeFiltered={!!biome} />
      ))}
      {withoutBiomes.length > 0 && (
        <p className="notice notice--info">
          {describeCategories(withoutBiomes)} {withoutBiomes.length === 1 ? "isn't" : "aren't"} tied to a biome in the
          game data. Items only get a biome when the game places them in the world or lists them in a journal set; the
          rest come from loot, crafting and terrain. Search by name instead, or choose "All biomes".
        </p>
      )}
      {biome && biome !== NO_BIOME && !category && (
        <p className="copy copy--fine">
          Items and recipes are listed under a biome when the item is placed there or belongs to one of its journal
          sets, so most of them only appear under "All biomes".
        </p>
      )}
      {shown.length === 0 && withoutBiomes.length === 0 && <p className="copy">Nothing matches these filters.</p>}
    </div>
  );
}

function describeCategories(categories: Category[]) {
  const names = categories.map(c => c.title);
  const listed = names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} other categories`] : names;
  return listed.length > 1 ? `${listed.slice(0, -1).join(", ")} and ${listed[listed.length - 1]}` : listed[0];
}

function CollectionsSection({
  c,
  found,
  total,
  entries,
  biomes,
  biomeFiltered,
}: {
  c: Category;
  found: number;
  total: number;
  entries: Entry[];
  biomes: string[];
  biomeFiltered: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? entries : entries.slice(0, PAGE_SIZE);

  // Headings follow the biome unless the list is already narrowed to one; the other label goes on the tile.
  const heading = (e: Entry) => (biomeFiltered ? e.group : e.biome || e.group);
  const sub = (e: Entry) =>
    [!biomeFiltered && e.biome ? e.group : "", e.limited ? "Event, DLC or Twitch drop" : ""]
      .filter(Boolean)
      .join(" · ");
  const order = (h: string) => (biomes.includes(h) ? biomes.indexOf(h) : biomes.length);
  const headings = [...new Set(visible.map(heading))].sort((a, b) => order(a) - order(b));

  return (
    <section className="panel collections__section">
      <div className="panel__head panel__head--baseline">
        <div>
          <h2 className="panel__title panel__title--flush">{c.title}</h2>
          {c.note && <p className="copy collections__note">{c.note}</p>}
        </div>
        <span className="collections__tally">
          {found.toLocaleString()} / {total.toLocaleString()} found
        </span>
      </div>
      {!c.exactTotal && (
        <p className="copy copy--fine">
          ≈ total may include items that can't be obtained, so 100% may not be reachable.
        </p>
      )}
      {entries.length === 0 && <p className="copy">Nothing here matches these filters.</p>}
      {headings.map(h => (
        <div key={h} className="collections__group">
          {h && <div className="eyebrow collections__group-title">{h}</div>}
          <div className="collections__tiles">
            {visible
              .filter(e => heading(e) === h)
              .map(e => (
                <EntryTile
                  key={e.id}
                  category={c.id}
                  id={e.id}
                  name={e.name}
                  done={e.done}
                  icon={e.icon}
                  sub={sub(e)}
                />
              ))}
          </div>
        </div>
      ))}
      {entries.length > visible.length && (
        <button className="button button--text collections__more" onClick={() => setExpanded(true)}>
          Show all {entries.length.toLocaleString()}
        </button>
      )}
    </section>
  );
}
