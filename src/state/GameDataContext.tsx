import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { gameDataStatus, retryGameData, type GameDataStatus } from "../api/gameData";
import { useSaves } from "./SavesContext";

const BUSY_POLL_MS = 1500;
const IDLE_POLL_MS = 30_000;

type GameDataValue = {
  status: GameDataStatus | null;
  /** The URL of an item icon, or null when there are no icons yet. */
  iconUrl: (key: string) => string | null;
  retry: () => void;
};

const GameDataContext = createContext<GameDataValue | null>(null);

/** The status is a small flat object, so comparing its JSON is enough. */
const same = (a: GameDataStatus | null, b: GameDataStatus) => a !== null && JSON.stringify(a) === JSON.stringify(b);

/** Follows the background job that extracts the catalogue and icons from the installed game. */
export function GameDataProvider({ children }: { children: ReactNode }) {
  const { refresh } = useSaves();
  const [status, setStatus] = useState<GameDataStatus | null>(null);
  const generation = useRef<number | null>(null);
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  const poll = useCallback(async () => {
    try {
      const next = await gameDataStatus();
      setStatus(current => (same(current, next) ? current : next));
      if (generation.current !== null && next.generation !== generation.current) refreshRef.current();
      generation.current = next.generation;
    } catch {
      // Outside the desktop app there is no backend to ask.
    }
  }, []);

  const busy =
    !status || status.state === "checking" || status.state === "working" || status.state === "waitingForGame";
  useEffect(() => {
    poll();
    const id = setInterval(poll, busy ? BUSY_POLL_MS : IDLE_POLL_MS);
    return () => clearInterval(id);
  }, [busy, poll]);

  const iconDir = status?.iconDir;
  const iconUrl = useCallback((key: string) => (iconDir ? convertFileSrc(`${iconDir}\\${key}.png`) : null), [iconDir]);
  const retry = useCallback(() => {
    retryGameData().then(poll);
  }, [poll]);

  const value = useMemo(() => ({ status, iconUrl, retry }), [status, iconUrl, retry]);
  return <GameDataContext.Provider value={value}>{children}</GameDataContext.Provider>;
}

export function useGameData() {
  const context = useContext(GameDataContext);
  if (!context) throw new Error("useGameData must be used inside <GameDataProvider>");
  return context;
}
