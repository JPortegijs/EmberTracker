import { Mountain } from "lucide-react";
import { BiomeCard } from "../components/BiomeCard";
import { EmptyState } from "../components/EmptyState";
import { useSaves } from "../state/SavesContext";

export function BiomesPage() {
  const { report } = useSaves();

  if (!report || report.biomes.length === 0) {
    return (
      <EmptyState icon={<Mountain />} title="Biome tracking">
        Select a character save in Settings to see verified progress for every biome.
      </EmptyState>
    );
  }

  return (
    <div className="biomes">
      <div className="biomes__grid">
        {report.biomes.map(b => (
          <BiomeCard key={b.name} b={b} />
        ))}
      </div>
      <p className="copy copy--fine biomes__note">
        Each biome's percentage is the average of its rows, so long lists like lore and locations weigh as much as the
        spires. Totals and biomes come from the game files. Survivors need a world save, and journal collections that
        don't belong to one biome (music, pets, trophies and the like) are on the Collections page. "Map uncovered" is
        the share of the biome's land this character has cleared of fog (the sea doesn't count); it isn't part of the
        percentage, since some of every biome is cliffs and coast you never need to see.
      </p>
    </div>
  );
}
