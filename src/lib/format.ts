import type { TimeFormat } from "../api/regional";
import type { Category, Entry } from "../types/report";

let regional: { locale?: string; hour12?: boolean } = {};

/** Dates and times follow the Windows regional format rather than the display language. */
export function setTimeFormat(f: TimeFormat) {
  const supported = f.locale ? Intl.DateTimeFormat.supportedLocalesOf(f.locale).length > 0 : false;
  regional = { locale: supported ? f.locale! : undefined, hour12: f.hour12 ?? undefined };
}

/** `n` rounded to `digits` decimals, except that anything short of 100 never rounds up to 100. */
export function roundPercent(n: number, digits = 0) {
  const rounded = n.toFixed(digits);
  if (n >= 100 - 1e-9 || Number(rounded) < 100) return rounded;
  const step = 10 ** digits;
  return (Math.floor(n * step) / step).toFixed(digits);
}

export const pct = (n: number | null, digits = 0) => (n === null ? "—" : `${roundPercent(n, digits)}%`);

export const fmtSize = (n: number) =>
  n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;

export const fmtDate = (ms: number | null) =>
  ms === null ? "Unknown date" : new Date(ms).toLocaleString(regional.locale, { hour12: regional.hour12 });

export const fmtTime = (d: Date) => d.toLocaleTimeString(regional.locale, { hour12: regional.hour12 });

/** Counted flags without a known total: there's no percentage, only what was found. */
export const isFoundOnly = (c: Category) => c.measure !== "unknown" && c.found !== null && c.total === null;

/** Whether an entry counts toward its category's total: limited ones only do once found. */
export const isCounted = (e: Entry) => e.done || !e.limited;

export function countLabel(c: Category) {
  if (c.measure === "unknown") return "Not verifiable yet";
  if (isFoundOnly(c)) return `${c.found!.toLocaleString()} found`;
  if (c.found === null || c.total === null) return pct(c.percent, 1);
  return `${c.found.toLocaleString()} / ${c.exactTotal ? "" : "≈"}${c.total.toLocaleString()}`;
}
