import { useMemo, useState, type KeyboardEvent } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Check, ChevronLeft, ChevronRight, Plus, Search, Trash2, X } from "lucide-react";
import { cx } from "../lib/cx";
import {
  CHEST_NAME_MAX,
  compileRule,
  placeItem,
  ruleItems,
  type Chest,
  type ChestGroup,
  type Rule,
  type Section,
} from "../lib/storagePlan";
import { EntryIcon } from "./EntryTile";
import { Select } from "./Select";
import { IconButton, move, TextField, type Lookup } from "./StorageEditorParts";

/** Rows the item list shows at once; searching or filtering narrows the rest down. */
const SHOWN_ROWS = 150;

const sectionLabel = (s: Section | undefined, si: number) => s?.title || `section ${si + 1}`;

/** One chest on a page of its own: its sections and rules on the left, every item to pick from on the right. */
export function StorageChestDetail({
  group,
  chest,
  gi,
  ci,
  number,
  total,
  lookup,
  onPrev,
  onNext,
  onClose,
}: {
  group: ChestGroup;
  chest: Chest;
  gi: number;
  ci: number;
  number: number;
  total: number;
  lookup: Lookup;
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
  onClose: () => void;
}) {
  const { update } = lookup;
  const [target, setTarget] = useState(0);
  const si = Math.min(target, Math.max(0, chest.sections.length - 1));
  const set = (change: (c: Chest) => void) => update(p => change(p.groups[gi].chests[ci]));
  const setCatchAll = (on: boolean) =>
    update(p => {
      for (const c of p.groups.flatMap(g => g.chests)) delete c.catchAll;
      if (on) p.groups[gi].chests[ci].catchAll = true;
    });
  const pick = (name: string) =>
    update(p => {
      const sections = p.groups[gi].chests[ci].sections;
      if (sections.length === 0) sections.push({});
      placeItem(p, name, { gi, ci, si });
    });

  const filled = lookup.filled.groups.flatMap(g => g.chests).find(c => c.number === number);
  const stored = filled?.sections.flatMap(s => s.items) ?? [];

  return (
    <div className={cx("storage-chest", `storage--${group.colour}`)}>
      <section className="panel storage-chest__head">
        <div className="storage-chest__nav">
          <button className="button button--text" onClick={onClose}>
            <ArrowLeft size={15} /> All chests
          </button>
          <span className="eyebrow storage-chest__where">
            {group.title || "Unnamed row"} · chest {number} of {total}
          </span>
          <div className="storage-editor__tools">
            <IconButton icon={ChevronLeft} label="Previous chest" disabled={!onPrev} onClick={() => onPrev?.()} />
            <IconButton icon={ChevronRight} label="Next chest" disabled={!onNext} onClick={() => onNext?.()} />
          </div>
        </div>
        <div className="storage-chest__identity">
          <span className="chest__number storage-chest__number">{String(number).padStart(2, "0")}</span>
          <div className="storage-chest__fields">
            <TextField
              className="storage-chest__name"
              value={chest.name}
              placeholder="Chest name"
              maxLength={CHEST_NAME_MAX}
              onChange={v => set(c => (c.name = v))}
            />
            <TextField value={chest.note} placeholder="Note (optional)" onChange={v => set(c => (c.note = v))} />
          </div>
        </div>
        <div className="storage-chest__facts">
          <span>
            <b>{stored.length.toLocaleString()}</b> {stored.length === 1 ? "item ends" : "items end"} up here,{" "}
            <b>{stored.filter(i => i.entry.done).length.toLocaleString()}</b> picked up
          </span>
          <label className="storage-editor__check" title="Keeps the items no chest names or has a rule for">
            <input type="checkbox" checked={!!chest.catchAll} onChange={e => setCatchAll(e.target.checked)} />
            Catch-all for items nothing else takes
          </label>
          <button
            className="button button--secondary storage__tool"
            onClick={() => {
              update(p => p.groups[gi].chests.splice(ci, 1));
              onClose();
            }}
          >
            <Trash2 size={14} /> Delete chest
          </button>
        </div>
      </section>

      <div className="storage-chest__body">
        <div className="storage-chest__sections">
          {chest.sections.map((s, i) => (
            <SectionCard
              key={i}
              section={s}
              si={i}
              last={chest.sections.length - 1}
              number={number}
              active={i === si}
              onActivate={() => setTarget(i)}
              set={change => set(c => change(c.sections[i]))}
              setChest={set}
              lookup={lookup}
            />
          ))}
          {chest.sections.length === 0 && (
            <p className="copy copy--fine">
              No sections yet. Picking an item on the right adds one, or add one here to give it a title.
            </p>
          )}
          <button
            className="button button--secondary storage-editor__add-row"
            onClick={() => {
              set(c => c.sections.push({}));
              setTarget(chest.sections.length);
            }}
          >
            <Plus size={14} /> Add a section
          </button>
        </div>
        <ItemBrowser lookup={lookup} number={number} target={sectionLabel(chest.sections[si], si)} onPick={pick} />
      </div>
    </div>
  );
}

function SectionCard({
  section,
  si,
  last,
  number,
  active,
  onActivate,
  set,
  setChest,
  lookup,
}: {
  section: Section;
  si: number;
  last: number;
  number: number;
  active: boolean;
  onActivate: () => void;
  set: (change: (s: Section) => void) => void;
  setChest: (change: (c: Chest) => void) => void;
  lookup: Lookup;
}) {
  const items = section.items ?? [];
  const rules = section.rules ?? [];
  const removeItem = (name: string) =>
    set(s => {
      s.items = s.items!.filter(n => n !== name);
      if (s.items.length === 0) delete s.items;
    });
  const removeRule = (i: number) =>
    set(s => {
      s.rules!.splice(i, 1);
      if (s.rules!.length === 0) delete s.rules;
    });

  return (
    <section
      className={cx("storage-chest__section", active && "storage-chest__section--active")}
      onMouseDown={onActivate}
    >
      <div className="storage-chest__section-head">
        <TextField
          className="storage-chest__section-title"
          value={section.title ?? ""}
          placeholder={`Section ${si + 1} title (optional)`}
          onChange={v =>
            set(s => {
              if (v) s.title = v;
              else delete s.title;
            })
          }
        />
        {active ? (
          <span className="storage-chest__target">
            <Check size={13} /> New items go here
          </span>
        ) : (
          <button className="button button--text storage-chest__target-button" onClick={onActivate}>
            Add items here
          </button>
        )}
        <div className="storage-editor__tools">
          <IconButton
            icon={ArrowUp}
            label="Move section up"
            disabled={si === 0}
            onClick={() => setChest(c => move(c.sections, si, si - 1))}
          />
          <IconButton
            icon={ArrowDown}
            label="Move section down"
            disabled={si === last}
            onClick={() => setChest(c => move(c.sections, si, si + 1))}
          />
          <IconButton icon={Trash2} label="Delete section" onClick={() => setChest(c => c.sections.splice(si, 1))} />
        </div>
      </div>

      <div className="eyebrow storage-chest__label">
        Items by name <span className="chest__section-count">{items.length}</span>
      </div>
      {items.length > 0 ? (
        <ul className="storage-chest__items">
          {items.map(name => {
            const item = lookup.byName.get(name);
            const at = lookup.chestOf.get(name);
            const elsewhere = at !== number;
            return (
              <li
                key={name}
                className={cx("storage-chest__item", elsewhere && "storage-chest__item--elsewhere")}
                title={
                  at === undefined
                    ? `${name}: this save has no storable item by this name`
                    : elsewhere
                      ? `${name}: chest ${at} names it first`
                      : name
                }
              >
                <EntryIcon category={item?.source ?? "materials"} icon={item?.entry.icon} small />
                <span className="storage-chest__item-name">{name}</span>
                <button
                  className="storage-editor__item-remove"
                  aria-label={`Remove ${name}`}
                  onClick={() => removeItem(name)}
                >
                  <X size={13} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="copy copy--fine storage-chest__empty">
          {active ? "Pick items from the list on the right." : "No items named here."}
        </p>
      )}

      <div className="eyebrow storage-chest__label">
        Rules <span className="chest__section-count">{rules.length}</span>
      </div>
      {rules.map((r, i) => (
        <RuleEditor
          key={i}
          rule={r}
          lookup={lookup}
          onChange={change => set(s => change(s.rules![i]))}
          onRemove={() => removeRule(i)}
        />
      ))}
      <button
        className="button button--text storage-editor__add"
        onClick={() => set(s => (s.rules ??= []).push({ source: "materials", match: "" }))}
      >
        <Plus size={14} /> Add a rule
      </button>
    </section>
  );
}

function RuleEditor({
  rule,
  lookup,
  onChange,
  onRemove,
}: {
  rule: Rule;
  lookup: Lookup;
  onChange: (change: (r: Rule) => void) => void;
  onRemove: () => void;
}) {
  const valid = compileRule(rule.match) !== null;
  const matched = useMemo(() => ruleItems(rule, lookup.items), [rule, lookup.items]);
  const source = lookup.sources.find(s => s.value === rule.source)?.label ?? rule.source;
  return (
    <div className="storage-chest__rule">
      <div className="storage-chest__rule-line">
        <Select
          label="Category"
          value={rule.source}
          options={lookup.sources}
          onChange={v => onChange(r => (r.source = v))}
        />
        <TextField
          className="storage-editor__pattern"
          value={rule.match}
          placeholder="Debug name pattern, such as _Arrow_"
          onChange={v => onChange(r => (r.match = v))}
        />
        <IconButton icon={X} label="Remove rule" onClick={onRemove} />
      </div>
      <p
        className={cx("storage-editor__rule-matches", !valid && rule.match && "storage-editor__rule-matches--invalid")}
      >
        {!rule.match.trim()
          ? `Type a pattern to take items of ${source}. Debug names show under each item in the list on the right.`
          : !valid
            ? "This isn't a valid pattern."
            : matched.length === 0
              ? `Matches nothing in ${source}.`
              : `Matches ${matched.length.toLocaleString()} in ${source}. Items named anywhere, or taken by an earlier rule, go there instead.`}
      </p>
      {valid && matched.length > 0 && (
        <ul className="storage-chest__preview">
          {matched.slice(0, 12).map(i => (
            <li key={`${i.source}-${i.entry.id}`} className="storage-chest__preview-item" title={i.entry.code}>
              {i.entry.name}
            </li>
          ))}
          {matched.length > 12 && <li className="storage-chest__preview-more">and {matched.length - 12} more</li>}
        </ul>
      )}
    </div>
  );
}

type Status = "leftover" | "all";

/** Every storable item, to search and filter, with where each goes now; picking one puts it in the target section. */
function ItemBrowser({
  lookup,
  number,
  target,
  onPick,
}: {
  lookup: Lookup;
  number: number;
  target: string;
  onPick: (name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("");
  const [status, setStatus] = useState<Status>(lookup.leftover.size > 0 ? "leftover" : "all");
  const needle = query.trim().toLowerCase();

  const rows = useMemo(() => {
    const starts = (n: string) => Number(!n.toLowerCase().startsWith(needle));
    return [...lookup.byName.values()]
      .filter(
        i =>
          (!source || i.source === source) &&
          (status === "all" || lookup.leftover.has(i.entry.name)) &&
          (!needle ||
            i.entry.name.toLowerCase().includes(needle) ||
            (i.entry.code ?? "").toLowerCase().includes(needle)),
      )
      .sort((a, b) => starts(a.entry.name) - starts(b.entry.name) || a.entry.name.localeCompare(b.entry.name));
  }, [lookup.byName, lookup.leftover, source, status, needle]);
  const typed = query.trim();
  const unknown = typed !== "" && !rows.some(i => i.entry.name.toLowerCase() === needle) && !lookup.byName.has(typed);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" && rows[0]) onPick(rows[0].entry.name);
    else if (e.key === "Escape") setQuery("");
  };

  return (
    <aside className="panel storage-browser">
      <div className="storage-browser__head">
        <h3 className="storage-browser__title">Add items</h3>
        <span className="storage-browser__target">
          to <b>{target}</b>
        </span>
      </div>
      <label className="search-field">
        <Search className="search-field__icon" size={16} />
        <input
          className="search-field__input"
          value={query}
          placeholder="Search by name or debug name"
          onChange={e => setQuery(e.target.value)}
          onKeyDown={onKey}
        />
      </label>
      <div className="storage-browser__filters">
        <Select
          label="Category"
          value={source}
          options={[{ value: "", label: "All categories" }, ...lookup.sources]}
          onChange={setSource}
        />
        <div className="segmented">
          {(["leftover", "all"] as const).map(s => (
            <button
              key={s}
              className={cx("segmented__option", s === status && "segmented__option--active")}
              title={s === "leftover" ? "Items no chest names or has a rule for" : undefined}
              onClick={() => setStatus(s)}
            >
              <span className="segmented__label">
                {s === "leftover" ? `Not sorted (${lookup.leftover.size.toLocaleString()})` : "All"}
              </span>
            </button>
          ))}
        </div>
      </div>
      <p className="copy copy--fine storage-browser__count">
        {rows.length === 0
          ? status === "leftover" && !needle && !source
            ? "Every item has a chest."
            : "No items match."
          : rows.length > SHOWN_ROWS
            ? `${rows.length.toLocaleString()} items; showing the first ${SHOWN_ROWS}. Search or filter to find the rest.`
            : `${rows.length.toLocaleString()} ${rows.length === 1 ? "item" : "items"}. Select one to add it; one named in another chest moves here.`}
      </p>
      <ul className="storage-browser__list">
        {rows.slice(0, SHOWN_ROWS).map(i => {
          const name = i.entry.name;
          const at = lookup.chestOf.get(name);
          const here = at === number && !lookup.leftover.has(name);
          const where = lookup.leftover.has(name) ? "Not sorted" : here ? "This chest" : `Chest ${at}`;
          return (
            <li key={name}>
              <button
                className={cx("storage-browser__row", here && "storage-browser__row--here")}
                title={
                  here
                    ? `${name} is in this chest; select to put it in ${target}`
                    : at && !lookup.leftover.has(name)
                      ? `${name} is in chest ${at}, ${lookup.chestNames.get(at) || "unnamed"}; select to move it here`
                      : `Add ${name} to ${target}`
                }
                onClick={() => onPick(name)}
              >
                <EntryIcon category={i.source} icon={i.entry.icon} small />
                <span className="storage-browser__text">
                  <span className="storage-browser__name">{name}</span>
                  <span className="storage-browser__code">{i.entry.code}</span>
                </span>
                <span className={cx("storage-browser__where", here && "storage-browser__where--here")}>{where}</span>
                <span className="storage-browser__action">{here ? <Check size={14} /> : <Plus size={14} />}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {unknown && (
        <button className="button button--text storage-editor__add" onClick={() => onPick(typed)}>
          <Plus size={14} /> Name “{typed}” as typed
        </button>
      )}
    </aside>
  );
}
