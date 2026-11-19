import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import {
  BookOpen, CheckCircle2, Circle, Droplets, Flame, Gem, Hammer, Landmark, ListChecks, MapPin, Milestone, Package, ScrollText,
  Search, Sprout, TowerControl, Users, type LucideIcon,
} from "lucide-react";
import { EmptyState } from "../components/EmptyState";
import { Select } from "../components/Select";
import { cx } from "../lib/cx";
import { useGameData } from "../state/GameDataContext";
import { useSaves } from "../state/SavesContext";
import type { Category, Entry, Report } from "../types/report";

/** Shown when an entry has no exported icon. */
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  wells: Droplets, roots: Sprout, recipes: Hammer, survivors: Users, shrines: Flame, sanctums: Landmark,
  spires: TowerControl, obelisks: Milestone, locations: MapPin, lore: BookOpen, journal: Gem, quests: ScrollText,
};

const STATUSES = [
  { id: "missing", label: "To find" },
  { id: "found", label: "Found" },
  { id: "all", label: "All" },
] as const;
type Status = (typeof STATUSES)[number]["id"];

const NO_BIOME = "none";
/** Tiles rendered per category before "show all", so huge lists stay responsive. */
const PAGE_SIZE = 120;

export function ChecklistPage() {
  const { report } = useSaves();
  if (!report) {
    return <EmptyState icon={<ListChecks />} title="Checklist">
      Select a character save in the save manager to see what you've found and what's still out there.
    </EmptyState>;
  }
  return <Checklist report={report} />;
}

function Checklist({ report }: { report: Report }) {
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
      (status === "all" || e.done === (status === "found")) &&
      (!needle || `${e.name} ${e.group} ${e.biome}`.toLowerCase().includes(needle));
    return categories
      .filter(c => !category || c.id === category)
      .map(c => {
        const local = c.entries.filter(inBiome);
        return { c, found: local.filter(e => e.done).length, total: local.length, entries: local.filter(matches) };
      })
      .filter(s => s.total > 0);
  }, [categories, category, biome, status, query]);

  const count = shown.reduce((n, s) => n + s.entries.length, 0);
  // Items come from loot tables, crafting and terrain rather than one place, so the game data has no biome for them.
  const withoutBiomes = biome && biome !== NO_BIOME
    ? categories.filter(c => (!category || c.id === category) && !c.entries.some(e => e.biome))
    : [];

  return <div className="checklist">
    <div className="panel checklist__filters">
      <label className="search-field checklist__search">
        <Search className="search-field__icon" size={16} />
        <input className="search-field__input" value={query} placeholder="Search by name, set or biome" onChange={e => set("q", e.target.value)} />
      </label>
      <Select label="Category" value={category} onChange={v => set("category", v)}
        options={[{ value: "", label: "All categories" }, ...categories.map(c => ({ value: c.id, label: c.title }))]} />
      <Select label="Biome" value={biome} onChange={v => set("biome", v)}
        options={[{ value: "", label: "All biomes" }, ...biomeNames.map(b => ({ value: b, label: b })), { value: NO_BIOME, label: "No biome" }]} />
      <div className="segmented">
        {STATUSES.map(s => <button key={s.id} className={cx("segmented__option", s.id === status && "segmented__option--active")} onClick={() => set("status", s.id === "missing" ? "" : s.id)}>
          {s.label}
        </button>)}
      </div>
      <span className="checklist__count">{count.toLocaleString()} shown</span>
    </div>

    {shown.map(s => <ChecklistSection key={s.c.id} {...s} biomes={biomeNames} biomeFiltered={!!biome} />)}
    {withoutBiomes.length > 0 && <p className="notice notice--info">
      {describeCategories(withoutBiomes)} {withoutBiomes.length === 1 ? "isn't" : "aren't"} tied to a biome in the game data,
      because items come from loot, crafting and terrain rather than one place. Search by name instead, or choose "All biomes".
    </p>}
    {shown.length === 0 && withoutBiomes.length === 0 && <p className="copy">Nothing matches these filters.</p>}
  </div>;
}

function describeCategories(categories: Category[]) {
  const names = categories.map(c => c.title);
  const listed = names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} other categories`] : names;
  return listed.length > 1 ? `${listed.slice(0, -1).join(", ")} and ${listed[listed.length - 1]}` : listed[0];
}

function ChecklistSection({ c, found, total, entries, biomes, biomeFiltered }: {
  c: Category; found: number; total: number; entries: Entry[]; biomes: string[]; biomeFiltered: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? entries : entries.slice(0, PAGE_SIZE);

  // Headings follow the biome unless the list is already narrowed to one; the other label goes on the tile.
  const heading = (e: Entry) => (biomeFiltered ? e.group : e.biome || e.group);
  const sub = (e: Entry) => (!biomeFiltered && e.biome ? e.group : "");
  const order = (h: string) => (biomes.includes(h) ? biomes.indexOf(h) : biomes.length);
  const headings = [...new Set(visible.map(heading))].sort((a, b) => order(a) - order(b));

  return <section className="panel checklist__section">
    <div className="panel__head panel__head--baseline">
      <h2 className="panel__title panel__title--flush">{c.title}</h2>
      <span className="checklist__tally">{found.toLocaleString()} / {total.toLocaleString()} found</span>
    </div>
    {entries.length === 0 && <p className="copy">Nothing here matches these filters.</p>}
    {headings.map(h => <div key={h} className="checklist__group">
      {h && <div className="eyebrow checklist__group-title">{h}</div>}
      <div className="checklist__tiles">
        {visible.filter(e => heading(e) === h).map((e, i) =>
          <Tile key={`${e.name}|${e.biome}|${e.group}|${i}`} e={e} sub={sub(e)} fallback={CATEGORY_ICONS[c.id] ?? Package} />)}
      </div>
    </div>)}
    {entries.length > visible.length && <button className="button button--text checklist__more" onClick={() => setExpanded(true)}>
      Show all {entries.length.toLocaleString()}
    </button>}
  </section>;
}

function Tile({ e, sub, fallback: Fallback }: { e: Entry; sub: string; fallback: LucideIcon }) {
  const { iconUrl } = useGameData();
  const [broken, setBroken] = useState(false);
  const src = e.icon ? iconUrl(e.icon) : null;
  return <div className={cx("tile", e.done && "tile--done")}>
    <div className="tile__icon">
      {src && !broken
        ? <img className="tile__image" src={src} alt="" loading="lazy" onError={() => setBroken(true)} />
        : <Fallback size={22} />}
    </div>
    <div className="tile__text">
      <span className="tile__name">{e.name}</span>
      {sub && <small className="tile__meta">{sub}</small>}
    </div>
    {e.done ? <CheckCircle2 className="tile__status" size={16} /> : <Circle className="tile__status" size={16} />}
  </div>;
}
