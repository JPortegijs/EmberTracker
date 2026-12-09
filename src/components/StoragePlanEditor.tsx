import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Eraser,
  Inbox,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { cx } from "../lib/cx";
import {
  countChests,
  fillPlan,
  GROUP_COLOURS,
  GROUP_ICONS,
  STORED_SOURCES,
  storableItems,
  type Chest,
  type ChestGroup,
  type FilledChest,
  type GroupColour,
  type StoragePlan,
  type StoredItem,
} from "../lib/storagePlan";
import { PLAN_TEMPLATES } from "../lib/storageTemplate";
import type { Category } from "../types/report";
import { Select, type Option } from "./Select";
import { StorageChestDetail } from "./StorageChestDetail";
import { IconButton, move, TextField, type Lookup, type Update } from "./StorageEditorParts";
import { StoragePlanImport } from "./StoragePlanImport";

type Notice = { ok: boolean; text: string };
/** The chest open on a page of its own, by row and place in the row. */
type Open = { gi: number; ci: number };

const ICON_OPTIONS: Option[] = Object.entries(GROUP_ICONS).map(([value, { label }]) => ({ value, label }));
const COLOUR_OPTIONS: Option[] = GROUP_COLOURS.map(c => ({ value: c.id, label: c.label }));

const newChest = (): Chest => ({ name: "New chest", note: "", sections: [{}] });
const newGroup = (): ChestGroup => ({ title: "New row", icon: "package", colour: "gold", chests: [newChest()] });

/** Edits a copy of the plan; nothing is kept until it's saved. */
export function StoragePlanEditor({
  initial,
  categories,
  onSave,
  onCancel,
}: {
  initial: StoragePlan;
  categories: Category[];
  onSave: (plan: StoragePlan) => void;
  onCancel: () => void;
}) {
  const [plan, setPlan] = useState(initial);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const update: Update = change =>
    setPlan(p => {
      const next = structuredClone(p);
      change(next);
      return next;
    });

  const items = useMemo(() => storableItems(categories), [categories]);
  const byName = useMemo(() => {
    const map = new Map<string, StoredItem>();
    for (const i of items) if (!map.has(i.entry.name)) map.set(i.entry.name, i);
    return map;
  }, [items]);
  const counted = useDeferredValue(plan);
  const filled = useMemo(() => fillPlan(counted, categories), [counted, categories]);
  const { chestOf, chestNames, leftover } = useMemo(() => {
    const chestOf = new Map<string, number>();
    const chestNames = new Map<number, string>();
    for (const c of filled.groups.flatMap(g => g.chests)) {
      chestNames.set(c.number, c.name);
      for (const s of c.sections) for (const i of s.items) chestOf.set(i.entry.name, c.number);
    }
    return { chestOf, chestNames, leftover: new Set(filled.leftover.map(i => i.entry.name)) };
  }, [filled]);
  const sources = useMemo(
    () => STORED_SOURCES.map(id => ({ value: id, label: categories.find(c => c.id === id)?.title ?? id })),
    [categories],
  );
  const lookup: Lookup = { update, items, byName, filled, chestOf, leftover, chestNames, sources };

  const replace = (next: StoragePlan, text: string) => {
    setPlan(next);
    setOpen(null);
    setNotice({ ok: true, text: `${text} Cancel brings back the plan you had.` });
  };

  const places = plan.groups.flatMap((g, gi) => g.chests.map((_, ci) => ({ gi, ci })));
  const firstNumbers = plan.groups.map((_, gi) => places.findIndex(p => p.gi === gi) + 1);
  const openAt = open ? places.findIndex(p => p.gi === open.gi && p.ci === open.ci) : -1;
  const chests = places.length;

  const lastOpen = useRef(-1);
  useEffect(() => {
    const main = document.querySelector(".app-shell__main");
    if (openAt >= 0) main?.scrollTo({ top: 0 });
    else if (lastOpen.current >= 0)
      document.getElementById(`edit-chest-${lastOpen.current + 1}`)?.scrollIntoView({ block: "center" });
    lastOpen.current = openAt;
  }, [openAt]);
  useEffect(() => {
    if (open && openAt < 0) setOpen(null);
  }, [open, openAt]);

  const bar = (
    <section className="panel storage__summary">
      <div className="panel__head panel__head--center">
        <div>
          <h2 className="panel__title panel__title--flush">Editing the storage plan</h2>
          <p className="copy storage-editor__hint">
            {chests} {chests === 1 ? "chest" : "chests"}, and {filled.leftover.length.toLocaleString()}{" "}
            {filled.leftover.length === 1 ? "item" : "items"} no chest names or has a rule for. Changes are kept when
            you save.
          </p>
        </div>
        <div className="storage-editor__actions">
          <button className="button button--secondary storage__tool" onClick={onCancel}>
            <X size={14} /> Cancel
          </button>
          <button className="button button--primary" onClick={() => onSave(plan)}>
            <Check size={16} /> Save plan
          </button>
        </div>
      </div>
      {!open && (
        <div className="storage-editor__actions">
          <Select
            label="Replace everything here with a ready-made plan"
            placeholder="Load a ready-made plan"
            value=""
            options={PLAN_TEMPLATES.map(t => ({ value: t.id, label: `${t.name} (${countChests(t.plan)} chests)` }))}
            onChange={id => {
              const t = PLAN_TEMPLATES.find(p => p.id === id)!;
              replace(structuredClone(t.plan), `Loaded the ready-made plan “${t.name}”.`);
            }}
          />
          <StoragePlanImport
            className="button button--secondary storage__tool"
            title="Replace everything here with an exported plan"
            onImport={imported => replace(imported, `Imported a plan with ${countChests(imported)} chests.`)}
            onError={text => setNotice({ ok: false, text })}
          >
            <Upload size={14} /> Import
          </StoragePlanImport>
          <button
            className="button button--secondary storage__tool"
            disabled={plan.groups.length === 0}
            title="Remove every row and chest"
            onClick={() => replace({ groups: [] }, "Cleared the plan.")}
          >
            <Eraser size={14} /> Clear all
          </button>
        </div>
      )}
      {notice && <p className={cx("notice", notice.ok ? "notice--info" : "notice--error")}>{notice.text}</p>}
    </section>
  );

  if (open && openAt >= 0) {
    const group = plan.groups[open.gi];
    return (
      <div className="storage storage-editor">
        {bar}
        <StorageChestDetail
          key={`${open.gi}-${open.ci}`}
          group={group}
          chest={group.chests[open.ci]}
          gi={open.gi}
          ci={open.ci}
          number={openAt + 1}
          total={chests}
          lookup={lookup}
          onPrev={openAt > 0 ? () => setOpen(places[openAt - 1]) : null}
          onNext={openAt < chests - 1 ? () => setOpen(places[openAt + 1]) : null}
          onClose={() => setOpen(null)}
        />
      </div>
    );
  }

  return (
    <div className="storage storage-editor">
      {bar}
      {plan.groups.map((g, gi) => (
        <GroupEditor
          key={gi}
          group={g}
          gi={gi}
          last={plan.groups.length - 1}
          first={firstNumbers[gi]}
          lookup={lookup}
          onOpen={ci => setOpen({ gi, ci })}
        />
      ))}
      <button
        className="button button--secondary storage-editor__add-row"
        onClick={() => update(p => p.groups.push(newGroup()))}
      >
        <Plus size={14} /> Add a row of chests
      </button>
      <p className="copy copy--fine">
        Select a chest to edit its sections, the items they name and their rules. An item goes into the first chest that
        names it, or else the first with a rule that takes it, and the catch-all chest keeps whatever is left.
      </p>
    </div>
  );
}

function GroupEditor({
  group,
  gi,
  last,
  first,
  lookup,
  onOpen,
}: {
  group: ChestGroup;
  gi: number;
  last: number;
  first: number;
  lookup: Lookup;
  onOpen: (ci: number) => void;
}) {
  const { update } = lookup;
  const set = (change: (g: ChestGroup) => void) => update(p => change(p.groups[gi]));
  const Icon = (GROUP_ICONS[group.icon] ?? GROUP_ICONS.package).icon;
  const filled = lookup.filled.groups.flatMap(g => g.chests);
  return (
    <section className={cx("panel", "storage-category", `storage--${group.colour}`)}>
      <div className="storage-editor__row-head">
        <div className="storage-category__badge">
          <Icon size={22} />
        </div>
        <TextField
          className="storage-editor__row-title"
          value={group.title}
          placeholder="Row name"
          onChange={v => set(g => (g.title = v))}
        />
        <Select label="Icon" value={group.icon} options={ICON_OPTIONS} onChange={v => set(g => (g.icon = v))} />
        <Select
          label="Colour"
          value={group.colour}
          options={COLOUR_OPTIONS}
          onChange={v => set(g => (g.colour = v as GroupColour))}
        />
        <div className="storage-editor__tools">
          <IconButton
            icon={ArrowUp}
            label="Move row up"
            disabled={gi === 0}
            onClick={() => update(p => move(p.groups, gi, gi - 1))}
          />
          <IconButton
            icon={ArrowDown}
            label="Move row down"
            disabled={gi === last}
            onClick={() => update(p => move(p.groups, gi, gi + 1))}
          />
          <IconButton
            icon={Trash2}
            label="Delete row and its chests"
            onClick={() => update(p => p.groups.splice(gi, 1))}
          />
        </div>
      </div>
      <div className="storage-category__chests">
        {group.chests.map((c, ci) => (
          <ChestSummary
            key={ci}
            chest={c}
            filled={filled.find(f => f.number === first + ci)}
            number={first + ci}
            isFirst={gi === 0 && ci === 0}
            isLast={gi === last && ci === group.chests.length - 1}
            onOpen={() => onOpen(ci)}
            onMove={step => update(p => moveChest(p, gi, ci, step))}
            onDelete={() => update(p => p.groups[gi].chests.splice(ci, 1))}
          />
        ))}
        <button
          className="storage-editor__add-chest"
          onClick={() => {
            set(g => g.chests.push(newChest()));
            onOpen(group.chests.length);
          }}
        >
          <Plus size={18} /> Add a chest
        </button>
      </div>
    </section>
  );
}

/** Moves a chest one place earlier or later; past the end of its row it moves into the next row. */
function moveChest(plan: StoragePlan, gi: number, ci: number, step: -1 | 1) {
  const row = plan.groups[gi].chests;
  if (ci + step >= 0 && ci + step < row.length) return move(row, ci, ci + step);
  const next = plan.groups[gi + step];
  if (!next) return;
  const [chest] = row.splice(ci, 1);
  if (step < 0) next.chests.push(chest);
  else next.chests.unshift(chest);
}

/** A chest in the overview: what's in it at a glance, opened to edit. */
function ChestSummary({
  chest,
  filled,
  number,
  isFirst,
  isLast,
  onOpen,
  onMove,
  onDelete,
}: {
  chest: Chest;
  filled: FilledChest | undefined;
  number: number;
  isFirst: boolean;
  isLast: boolean;
  onOpen: () => void;
  onMove: (step: -1 | 1) => void;
  onDelete: () => void;
}) {
  const stored = filled?.sections.reduce((n, s) => n + s.items.length, 0) ?? 0;
  const named = chest.sections.reduce((n, s) => n + (s.items?.length ?? 0), 0);
  const rules = chest.sections.reduce((n, s) => n + (s.rules?.length ?? 0), 0);
  return (
    <article id={`edit-chest-${number}`} className="chest storage-editor__summary" onClick={onOpen}>
      <header className="chest__head">
        <span className="chest__number">{String(number).padStart(2, "0")}</span>
        <div className="chest__heading">
          <h3 className="chest__name">{chest.name || "Unnamed chest"}</h3>
          <span className="chest__note">{chest.note}</span>
        </div>
        <span className="chest__tally">{stored.toLocaleString()} items</span>
      </header>
      <div className="storage-editor__summary-body">
        {chest.catchAll && (
          <span className="storage-editor__badge">
            <Inbox size={13} /> Catch-all
          </span>
        )}
        <span className="storage-editor__summary-facts">
          {chest.sections.length} {chest.sections.length === 1 ? "section" : "sections"} · {named} named · {rules}{" "}
          {rules === 1 ? "rule" : "rules"}
        </span>
        {chest.sections.some(s => s.title) && (
          <ul className="storage-editor__summary-sections">
            {chest.sections
              .filter(s => s.title)
              .map((s, i) => (
                <li key={i}>{s.title}</li>
              ))}
          </ul>
        )}
      </div>
      <footer className="storage-editor__summary-foot">
        <button
          className="button button--text"
          onClick={e => {
            e.stopPropagation();
            onOpen();
          }}
        >
          <Pencil size={13} /> Edit chest
        </button>
        <div className="storage-editor__tools">
          <IconButton
            icon={ArrowLeft}
            label="Move to an earlier chest number"
            disabled={isFirst}
            onClick={() => onMove(-1)}
          />
          <IconButton
            icon={ArrowRight}
            label="Move to a later chest number"
            disabled={isLast}
            onClick={() => onMove(1)}
          />
          <IconButton icon={Trash2} label="Delete chest" onClick={onDelete} />
        </div>
      </footer>
    </article>
  );
}
