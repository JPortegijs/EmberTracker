import { entryLink } from "../routes";
import type { Pos, Report } from "../types/report";

export type LandmarkKind = "spire" | "sanctum" | "shrine" | "obelisk" | "location";

/**
 * A place drawn on the map to find your way by, whatever the markers show. `icon` is the in-game map marker's icon
 * (a key for the icons folder), missing until the game data has been extracted.
 */
export type Landmark = {
  key: string;
  kind: LandmarkKind;
  pos: Pos;
  name: string;
  done: boolean;
  to: string;
  icon?: string;
};

const KINDS: Record<string, LandmarkKind> = {
  spires: "spire",
  sanctums: "sanctum",
  shrines: "shrine",
  obelisks: "obelisk",
  locations: "location",
};

/**
 * The landmarks always drawn, in drawing order (spires last, on top), with their size in screen pixels and a symbol
 * for when there's no game icon. Locations are drawn once zoomed in.
 */
export const MAJOR_LANDMARKS: { kind: Exclude<LandmarkKind, "location">; label: string; px: number; path: string }[] = [
  { kind: "shrine", label: "Flame Shrine", px: 24, path: "M0,-6 C3.5,-2.5 3.5,2 0,4.5 C-3.5,2 -3.5,-2.5 0,-6 Z" },
  { kind: "obelisk", label: "Ancient Obelisk", px: 24, path: "M-2,-8 L2,-8 L3,6 L-3,6 Z" },
  {
    kind: "sanctum",
    label: "Flame Sanctum",
    px: 28,
    path: "M0,-9 C5.5,-4 5.5,3 0,6.5 C-5.5,3 -5.5,-4 0,-9 Z M0,-3 C1.8,-1 1.8,1.5 0,3 C-1.8,1.5 -1.8,-1 0,-3 Z",
  },
  { kind: "spire", label: "Ancient Spire", px: 30, path: "M0,-13 L3,2 L5.5,6 L-5.5,6 L-3,2 Z" },
];
export const LOCATION_PX = 22;

let cache: { report: Report; landmarks: Landmark[] } | null = null;

export function landmarks(report: Report): Landmark[] {
  if (cache?.report === report) return cache.landmarks;
  const list = report.categories.flatMap(c => {
    const kind = KINDS[c.id];
    return kind
      ? c.entries
          .filter(e => e.pos)
          .map(e => ({
            key: `${c.id}:${e.id}`,
            kind,
            pos: e.pos!,
            name: e.name,
            done: e.done,
            to: entryLink(c.id, e.id),
            icon: e.icon,
          }))
      : [];
  });
  cache = { report, landmarks: list };
  return list;
}

/** Each landmark kind's most common game icon, for the legend. */
export function iconsByKind(list: Landmark[]) {
  const counts = new Map<LandmarkKind, Map<string, number>>();
  for (const l of list) {
    if (!l.icon) continue;
    const kind = counts.get(l.kind) ?? new Map<string, number>();
    kind.set(l.icon, (kind.get(l.icon) ?? 0) + 1);
    counts.set(l.kind, kind);
  }
  return new Map([...counts].map(([kind, icons]) => [kind, [...icons].sort((a, b) => b[1] - a[1])[0][0]]));
}
