import type { Category } from "../types/report";

export const pct = (n: number | null, digits = 0) => (n === null ? "—" : `${n.toFixed(digits)}%`);

export const fmtSize = (n: number) =>
  n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;

export const fmtDate = (ms: number | null) => (ms === null ? "Unknown date" : new Date(ms).toLocaleString());

export function countLabel(c: Category) {
  if (c.measure === "unknown") return "Not verifiable yet";
  if (c.found === null || c.total === null) return pct(c.percent, 1);
  return `${c.found.toLocaleString()} / ${c.exactTotal ? "" : "≈"}${c.total.toLocaleString()}`;
}
