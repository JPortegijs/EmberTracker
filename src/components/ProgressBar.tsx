import { cx } from "../lib/cx";

export function ProgressBar({ percent, className }: { percent: number | null; className?: string }) {
  const value = Math.min(100, Math.max(0, percent ?? 0));
  return (
    <progress
      className={cx("progress-bar", value >= 100 && "progress-bar--complete", className)}
      max={100}
      value={value}
    />
  );
}
