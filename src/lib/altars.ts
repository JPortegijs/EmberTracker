import { altarLevel, altarPlanKey, type AltarLevel } from "./buildPlan";
import { landmarks } from "./landmarks";
import type { Altar, Report } from "../types/report";

/** A landmark further than this from an altar doesn't name it. */
const NEAR_METRES = 600;

/**
 * An altar of the selected world, numbered in base order, with the closest landmark for altars the player hasn't
 * named. `planKey` is where its build plan is kept; `planLevel` is the save's level, or 1 when the zone's size isn't
 * one of an altar level's.
 */
export type NamedAltar = Altar & { number: number; near: string | null; planKey: string; planLevel: AltarLevel };

let cache: { report: Report; altars: NamedAltar[] } | null = null;

export function namedAltars(report: Report): NamedAltar[] {
  if (cache?.report === report) return cache.altars;
  const world = report.world;
  const places = landmarks(report);
  const altars = (world?.altars ?? []).map((a, i) => {
    let near: string | null = null;
    let best = NEAR_METRES;
    for (const l of places) {
      const d = Math.hypot(l.pos[0] - a.pos[0], l.pos[1] - a.pos[1]);
      if (d < best) [best, near] = [d, l.name];
    }
    return {
      ...a,
      number: i + 1,
      near,
      planKey: altarPlanKey(world?.name ?? "", a.id),
      planLevel: altarLevel(a.level),
    };
  });
  cache = { report, altars };
  return altars;
}

/** The player's name for the altar, or one from the closest landmark, or its number. */
export const altarName = (a: NamedAltar) => a.name ?? (a.near ? `Altar near ${a.near}` : `Altar ${a.number}`);

/** The altar's level and zone as the save has them, as "Level 2, 80 × 80 m". */
export const altarZone = (a: Altar) =>
  a.level === null ? `${a.size} × ${a.size} m zone` : `Level ${a.level}, ${a.size} × ${a.size} m`;
