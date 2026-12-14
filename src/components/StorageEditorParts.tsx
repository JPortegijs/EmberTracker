import type { LucideIcon } from "lucide-react";
import { cx } from "../lib/cx";
import type { FilledPlan, StoragePlan, StoredItem } from "../lib/storagePlan";
import type { Option } from "./Select";

export type Update = (change: (plan: StoragePlan) => void) => void;

/** What every part of the editor changes the plan through and looks items up in. */
export type Lookup = {
  update: Update;
  items: StoredItem[];
  /** One storable item per name, for its icon and category. */
  byName: Map<string, StoredItem>;
  filled: FilledPlan;
  /** The chest number each item name ends up in. */
  chestOf: Map<string, number>;
  /** Names nothing takes, which end up in the catch-all chest or outside every chest. */
  leftover: Set<string>;
  /** Chest names by number. */
  chestNames: Map<number, string>;
  sources: Option[];
};

export function move<T>(list: T[], from: number, to: number) {
  if (to < 0 || to >= list.length) return;
  const [x] = list.splice(from, 1);
  list.splice(to, 0, x);
}

export function TextField({
  value,
  placeholder,
  className,
  maxLength,
  onChange,
}: {
  value: string;
  placeholder: string;
  className?: string;
  maxLength?: number;
  onChange: (value: string) => void;
}) {
  return (
    <input
      className={cx("storage-editor__field", className)}
      value={value}
      placeholder={placeholder}
      maxLength={maxLength}
      aria-label={placeholder}
      onChange={e => onChange(e.target.value)}
    />
  );
}

export function IconButton({
  icon: Icon,
  label,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className="storage-editor__icon-button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={e => {
        e.stopPropagation();
        onClick();
      }}
    >
      <Icon size={14} />
    </button>
  );
}
