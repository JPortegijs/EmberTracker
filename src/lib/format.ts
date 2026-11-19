import type { Category, Entry } from "../types/report";

export const pct = (n: number | null, digits = 0) => (n === null ? "—" : `${n.toFixed(digits)}%`);

export const fmtSize = (n: number) =>
  n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;

export const fmtDate = (ms: number | null) => (ms === null ? "Unknown date" : new Date(ms).toLocaleString());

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
