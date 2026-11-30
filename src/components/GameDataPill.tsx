import type { ReactNode } from "react";
import { AlertTriangle, Hourglass, LoaderCircle, RotateCw } from "lucide-react";
import type { GameDataStep } from "../api/gameData";
import { useGameData } from "../state/GameDataContext";

const STEPS: Record<GameDataStep, string> = {
  downloadingTools: "downloading tools",
  readingGameFiles: "reading game files",
  exportingIcons: "exporting names and icons",
  buildingCatalogue: "building the item list",
  saving: "saving",
};

/** Shows the background game data update; `idle` while everything is up to date. */
export function GameDataPill({ idle = null }: { idle?: ReactNode }) {
  const { status, retry } = useGameData();
  if (!status) return idle;

  if (status.state === "working") {
    return (
      <span
        className="status-pill"
        title="EmberTracker reads item names, icons and places from your copy of Enshrouded so they match your game version. This takes about a minute."
      >
        <LoaderCircle className="u-spin" size={14} />
        UPDATING GAME DATA · {STEPS[status.step].toUpperCase()}
      </span>
    );
  }
  if (status.state === "waitingForGame") {
    return (
      <span
        className="status-pill"
        title="Enshrouded was updated. EmberTracker refreshes its item list and icons as soon as the game is closed."
      >
        <Hourglass size={14} />
        UPDATES WHEN ENSHROUDED CLOSES
      </span>
    );
  }
  if (status.state === "failed") {
    return (
      <span className="status-pill status-pill--error" title={status.message}>
        <AlertTriangle size={14} />
        GAME DATA UPDATE FAILED
        <button className="status-pill__action" onClick={retry}>
          <RotateCw size={12} />
          TRY AGAIN
        </button>
      </span>
    );
  }
  return idle;
}
