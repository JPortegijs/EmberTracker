import { FolderOpen } from "lucide-react";
import { cx } from "../lib/cx";

/** A folder icon whose tooltip is a full path. */
export function PathHint({ path, className }: { path: string; className?: string }) {
  return (
    <span className={cx("path-hint", className)} title={path} aria-label={path}>
      <FolderOpen />
    </span>
  );
}
