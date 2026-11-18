/** Joins class names, skipping falsy ones: cx("tile", done && "tile--done"). */
export const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(" ");
