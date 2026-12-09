import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cx } from "../lib/cx";

export type Option = { value: string; label: string };

/** A dropdown styled like the rest of the app; the native popup can't be themed. */
export function Select({
  value,
  options,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  label: string;
  /** Shown while `value` matches no option, which makes the dropdown a menu of actions. */
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const selected = options.find(o => o.value === value) ?? (placeholder === undefined ? options[0] : undefined);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const choose = (o: Option) => {
    onChange(o.value);
    setOpen(false);
  };
  const toggle = () => {
    setActive(Math.max(0, selected ? options.indexOf(selected) : 0));
    setOpen(!open);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setOpen(false);
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return toggle();
      setActive(i => (i + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
    } else if ((e.key === "Enter" || e.key === " ") && open) {
      e.preventDefault();
      choose(options[active]);
    }
  };

  return (
    <div className="select" ref={root} onKeyDown={onKey}>
      <button
        type="button"
        className={cx("select__button", open && "select__button--open")}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggle}
      >
        <span>{selected?.label ?? placeholder}</span>
        <ChevronDown className="select__chevron" size={14} />
      </button>
      {open && (
        <ul className="select__list" role="listbox" ref={list}>
          {options.map((o, i) => (
            <li
              key={o.value}
              role="option"
              aria-selected={o.value === value}
              className={cx(
                "select__option",
                o.value === value && "select__option--selected",
                i === active && "select__option--active",
              )}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(o)}
            >
              {o.label}
              {o.value === value && <Check className="select__check" size={14} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
