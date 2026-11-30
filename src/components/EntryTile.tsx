import { useState } from "react";
import { Link } from "react-router";
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Droplets,
  Flame,
  Gem,
  Hammer,
  Landmark,
  MapPin,
  Milestone,
  Package,
  ScrollText,
  Sprout,
  TowerControl,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cx } from "../lib/cx";
import { entryLink } from "../routes";
import { useGameData } from "../state/GameDataContext";

/** Shown when an entry has no exported icon. */
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  wells: Droplets,
  roots: Sprout,
  recipes: Hammer,
  survivors: Users,
  shrines: Flame,
  sanctums: Landmark,
  spires: TowerControl,
  obelisks: Milestone,
  locations: MapPin,
  lore: BookOpen,
  journal: Gem,
  quests: ScrollText,
};

export function EntryIcon({
  category,
  icon,
  large,
  small,
}: {
  category: string;
  icon?: string;
  large?: boolean;
  small?: boolean;
}) {
  const { iconUrl } = useGameData();
  const [broken, setBroken] = useState(false);
  const src = icon ? iconUrl(icon) : null;
  const Fallback = CATEGORY_ICONS[category] ?? Package;
  return (
    <div className={cx("tile__icon", large && "tile__icon--large", small && "tile__icon--small")}>
      {src && !broken ? (
        <img className="tile__image" src={src} alt="" loading="lazy" onError={() => setBroken(true)} />
      ) : (
        <Fallback size={large ? 34 : small ? 16 : 22} />
      )}
    </div>
  );
}

type TileProps = { category: string; id: number; name: string; done: boolean; icon?: string; sub?: string };

/** An entry with its icon and found state; links to its detail page when it has a category. */
export function EntryTile({ category, id, name, done, icon, sub }: TileProps) {
  const content = (
    <>
      <EntryIcon category={category} icon={icon} />
      <div className="tile__text">
        <span className="tile__name">{name}</span>
        {sub && <small className="tile__meta">{sub}</small>}
      </div>
      {done ? <CheckCircle2 className="tile__status" size={16} /> : <Circle className="tile__status" size={16} />}
    </>
  );
  return category ? (
    <Link className={cx("tile", "tile--link", done && "tile--done")} to={entryLink(category, id)}>
      {content}
    </Link>
  ) : (
    <div className={cx("tile", done && "tile--done")}>{content}</div>
  );
}
