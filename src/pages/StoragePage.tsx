import { memo, useDeferredValue, useMemo, useState } from "react";
import { Link } from "react-router";
import { Download, FilePlus2, Pencil, Search, Upload, Warehouse } from "lucide-react";
import { EmptyState } from "../components/EmptyState";
import { EntryIcon } from "../components/EntryTile";
import { StoragePlanEditor } from "../components/StoragePlanEditor";
import { StoragePlanImport } from "../components/StoragePlanImport";
import { cx } from "../lib/cx";
import {
  countChests,
  EXPORT_FILE_NAME,
  exportStoragePlan,
  fillPlan,
  GROUP_ICONS,
  loadStoragePlan,
  saveStoragePlan,
  type FilledChest,
  type FilledGroup,
  type StoragePlan,
  type StoredItem,
} from "../lib/storagePlan";
import { PLAN_TEMPLATES } from "../lib/storageTemplate";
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

type Notice = { ok: boolean; text: string };

function Storage({ report }: { report: Report }) {
  const [plan, setPlan] = useState(loadStoragePlan);
  const [draft, setDraft] = useState<StoragePlan | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const commit = (next: StoragePlan, text?: string) => {
    saveStoragePlan(next);
    setPlan(next);
    setDraft(null);
    setNotice(text ? { ok: true, text } : null);
  };

  if (draft) {
    return (
      <StoragePlanEditor
        initial={draft}
        categories={report.categories}
        onSave={next => commit(next, "Saved the storage plan.")}
        onCancel={() => setDraft(null)}
      />
    );
  }
  if (!plan) {
    return (
      <PlanSetup
        notice={notice}
        onTemplate={commit}
        onEmpty={() => setDraft({ groups: [] })}
        onImport={imported => commit(imported, `Imported a plan with ${countChests(imported)} chests.`)}
        onError={text => setNotice({ ok: false, text })}
      />
    );
  }
  return <PlanView plan={plan} report={report} notice={notice} onEdit={() => setDraft(plan)} onNotice={setNotice} />;
}

function PlanSetup({
  notice,
  onTemplate,
  onEmpty,
  onImport,
  onError,
}: {
  notice: Notice | null;
  onTemplate: (plan: StoragePlan) => void;
  onEmpty: () => void;
  onImport: (plan: StoragePlan) => void;
  onError: (text: string) => void;
}) {
  return (
    <section className="panel empty-state">
      <div className="empty-state__icon">
        <Warehouse />
      </div>
      <span className="eyebrow">NO PLAN YET</span>
      <h2 className="empty-state__title">Set up your storage plan</h2>
      <p className="empty-state__text">
        A storage plan lists your chests and which items go into each, by name or by a rule for a kind of item. Start
        from a ready-made plan and change what you like, start with an empty plan, or import one someone has shared.
      </p>
      {notice && !notice.ok && <p className="notice notice--error">{notice.text}</p>}
      <div className="storage-setup__templates">
        {PLAN_TEMPLATES.map(t => (
          <div className="storage-setup__template" key={t.id}>
            <h3 className="storage-setup__template-name">{t.name}</h3>
            <span className="eyebrow">{countChests(t.plan)} chests</span>
            <p className="copy storage-setup__template-text">{t.summary}</p>
            <button className="button button--primary" onClick={() => onTemplate(t.plan)}>
              <Warehouse size={16} /> Use this plan
            </button>
          </div>
        ))}
      </div>
      <div className="storage-setup__actions">
        <button className="button button--secondary" onClick={onEmpty}>
          <FilePlus2 size={14} /> Start empty
        </button>
        <StoragePlanImport className="button button--secondary" onImport={onImport} onError={onError}>
          <Upload size={14} /> Import a file
        </StoragePlanImport>
      </div>
    </section>
  );
}

const matches = (s: string | undefined, needle: string) => !!s && s.toLowerCase().includes(needle);

const countItems = (chests: FilledChest[]) =>
  chests.reduce((n, c) => n + c.sections.reduce((m, s) => m + s.items.length, 0), 0);

function PlanView({
  plan,
  report,
  notice,
  onEdit,
  onNotice,
}: {
  plan: StoragePlan;
  report: Report;
  notice: Notice | null;
  onEdit: () => void;
  onNotice: (notice: Notice) => void;
}) {
  const [query, setQuery] = useState("");
  const filled = useMemo(() => fillPlan(plan, report.categories), [plan, report]);
  // Filtering re-renders thousands of items, so the input updates first and the list follows.
  const needle = useDeferredValue(query).trim().toLowerCase();

  // A chest or section whose name matches shows whole; otherwise only the items that match.
  const shown = useMemo(() => {
    if (!needle) return filled.groups;
    const has = (s?: string) => matches(s, needle);
    return filled.groups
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
  }, [filled, needle]);
  const unsorted = useMemo(
    () => (needle ? filled.unsorted.filter(i => matches(i.entry.name, needle)) : filled.unsorted),
    [filled, needle],
  );

  const chests = filled.groups.flatMap(g => g.chests);
  const items = [...chests.flatMap(c => c.sections.flatMap(s => s.items)), ...filled.unsorted];
  const found = items.filter(i => i.entry.done).length;

  const onExport = () => {
    const url = URL.createObjectURL(new Blob([exportStoragePlan(plan)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = EXPORT_FILE_NAME;
    link.click();
    // Revoking straight away can cancel the download before the webview has read the file.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    onNotice({ ok: true, text: `Saved as ${EXPORT_FILE_NAME} in your downloads.` });
  };

  return (
    <div className="storage">
      <section className="panel storage__summary">
        <div className="storage__stats">
          <Stat value={chests.length} label="Chests" />
          <Stat value={items.length} label="Items" />
          <Stat value={found} label="Picked up so far" />
          <Stat value={items.length - found} label="Still to find" />
        </div>
        <div className="storage__tools">
          <label className="search-field storage__search">
            <Search className="search-field__icon" size={16} />
            <input
              className="search-field__input"
              value={query}
              placeholder="Where does it go? Search an item, section or chest"
              onChange={e => setQuery(e.target.value)}
            />
          </label>
          <button
            className="button button--secondary storage__tool"
            title="Change chests, items and rules"
            onClick={onEdit}
          >
            <Pencil size={14} /> Edit plan
          </button>
          <button
            className="button button--secondary storage__tool"
            title="Save this plan as a file, to share or import on another PC"
            onClick={onExport}
          >
            <Download size={14} /> Export
          </button>
        </div>
        {notice && <p className={cx("notice", notice.ok ? "notice--info" : "notice--error")}>{notice.text}</p>}
        {chests.length > 0 && (
          <nav className="storage__jump">
            {filled.groups.flatMap(g =>
              g.chests.map(c => (
                <button
                  key={c.number}
                  className={cx("storage__chip", `storage--${g.color}`)}
                  onClick={() =>
                    document
                      .getElementById(`chest-${c.number}`)
                      ?.scrollIntoView({ behavior: "smooth", block: "start", inline: "start" })
                  }
                >
                  <span className="storage__chip-number">{c.number}</span>
                  {c.name || "Unnamed chest"}
                </button>
              )),
            )}
          </nav>
        )}
      </section>

      {shown.map((g, i) => (
        <GroupSection key={i} g={g} />
      ))}
      {unsorted.length > 0 && <Unsorted items={unsorted} empty={chests.length === 0} />}
      {needle && shown.length === 0 && unsorted.length === 0 && (
        <p className="copy">Nothing matches "{query.trim()}".</p>
      )}
      <p className="copy copy--fine">
        Each item has one chest: the first one that names it, or else the first with a rule that takes it. Named items
        keep the plan's order, the rest are sorted by tier. Dimmed items haven't been picked up by this character yet,
        and event, DLC and Twitch-drop items only appear once found. Select any item to see what it's used for.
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

const GroupSection = memo(function GroupSection({ g }: { g: FilledGroup }) {
  const Icon = (GROUP_ICONS[g.icon] ?? GROUP_ICONS.package).icon;
  if (g.chests.length === 0) return null;
  const first = g.chests[0].number;
  const last = g.chests[g.chests.length - 1].number;
  return (
    <section className={cx("panel", "storage-category", `storage--${g.color}`)}>
      <div className="panel__head panel__head--center">
        <div className="storage-category__title">
          <div className="storage-category__badge">
            <Icon size={22} />
          </div>
          <div>
            <h2 className="panel__title panel__title--flush">{g.title || "Unnamed row"}</h2>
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
});

/** Items no chest takes, when the plan has no catch-all chest. */
const Unsorted = memo(function Unsorted({ items, empty }: { items: StoredItem[]; empty: boolean }) {
  return (
    <section className="panel storage-category storage--gray">
      <div className="panel__head panel__head--center">
        <div>
          <h2 className="panel__title panel__title--flush">Not in a chest yet</h2>
          <span className="storage-category__near">
            {empty
              ? "Edit the plan to add chests, and name items or add rules to fill them."
              : "No chest names these or has a rule for them. Mark a chest as the catch-all to keep them there."}
          </span>
        </div>
        <span className="storage-category__tally">{items.length.toLocaleString()} items</span>
      </div>
      <ul className="chest__items storage-unsorted">
        {items.map(item => (
          <ChestItem key={`${item.source}-${item.entry.id}`} item={item} />
        ))}
      </ul>
    </section>
  );
});

function ChestCard({ chest }: { chest: FilledChest }) {
  const items = chest.sections.flatMap(s => s.items);
  const found = items.filter(i => i.entry.done).length;
  return (
    <article id={`chest-${chest.number}`} className="chest">
      <header className="chest__head">
        <span className="chest__number">{String(chest.number).padStart(2, "0")}</span>
        <div className="chest__heading">
          <h3 className="chest__name">{chest.name || "Unnamed chest"}</h3>
          <span className="chest__note">{chest.note}</span>
        </div>
        <span className="chest__tally" title="Picked up at least once">
          {found} / {items.length}
        </span>
      </header>
      <div className="chest__body">
        {items.length === 0 && <p className="copy copy--fine chest__empty">Nothing goes in here yet.</p>}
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
