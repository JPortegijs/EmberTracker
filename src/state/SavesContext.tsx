import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { analyzeSaves, fileStamps, scanSaveFolders } from "../api/saves";
import { loadSelection, saveSelection } from "../lib/storage";
import type { Report, ScanResult } from "../types/report";

const WATCH_INTERVAL_MS = 5000;

type SavesState = {
  scan: ScanResult | null;
  report: Report | null;
  analyzedAt: Date | null;
  error: string;
  scanning: boolean;
  analyzing: boolean;
  busy: boolean;
  watching: boolean;
  setWatching: (watching: boolean) => void;
  characterPath: string;
  worldPath: string;
  scanSaves: () => Promise<void>;
  refresh: () => Promise<void>;
  pick: (character: string, world: string) => void;
};

const SavesContext = createContext<SavesState | null>(null);

export function SavesProvider({ children }: { children: ReactNode }) {
  const [scan, setScan] = useState<ScanResult | null>(null);
  // The first scan starts on mount, so pages wait for it instead of rendering as if there were no save.
  const [scanning, setScanning] = useState(true);
  const [characterPath, setCharacterPath] = useState("");
  const [worldPath, setWorldPath] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzedAt, setAnalyzedAt] = useState<Date | null>(null);
  const [error, setError] = useState("");
  const [watching, setWatching] = useState(true);
  const stamps = useRef<(number | null)[]>([]);
  const analyzedPaths = useRef<[string, string]>(["", ""]);
  /** Numbers each analysis, so only the latest one's result is shown. */
  const latest = useRef(0);
  const started = useRef(false);

  const analyze = useCallback(async (character: string, world: string, quiet = false) => {
    if (!character) return;
    const request = ++latest.current;
    setAnalyzing(true);
    try {
      // Stamped before reading, so a save written during the analysis is picked up by the next check.
      const before = await fileStamps([character, world]);
      const result = await analyzeSaves(character, world || null);
      if (request !== latest.current) return;
      setReport(result);
      setAnalyzedAt(new Date());
      setError("");
      stamps.current = before;
      analyzedPaths.current = [character, world];
      saveSelection({ character, world });
    } catch (e) {
      if (request !== latest.current) return;
      setError(quiet ? `The save changed but couldn't be read yet (${e}). Retrying shortly.` : String(e));
    } finally {
      if (request === latest.current) setAnalyzing(false);
    }
  }, []);

  const scanSaves = useCallback(async () => {
    setScanning(true);
    setError("");
    try {
      const result = await scanSaveFolders(null);
      setScan(result);
      const saved = loadSelection();
      const characters = result.files.filter(f => f.kind === "character");
      const worlds = result.files.filter(f => f.kind === "world");
      const character = characters.find(f => f.path === saved.character) ?? characters[0];
      const world = saved.world === "" ? undefined : (worlds.find(f => f.path === saved.world) ?? worlds[0]);
      setCharacterPath(character?.path ?? "");
      setWorldPath(world?.path ?? "");
      if (character) await analyze(character.path, world?.path ?? "");
    } catch (e) {
      setError(String(e));
    } finally {
      setScanning(false);
    }
  }, [analyze]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    scanSaves();
  }, [scanSaves]);

  const hasReport = report !== null;
  useEffect(() => {
    if (!watching || !hasReport) return;
    let checking = false;
    const id = setInterval(async () => {
      if (checking) return;
      checking = true;
      try {
        const [character, world] = analyzedPaths.current;
        const now = await fileStamps([character, world]);
        if (now.some((s, i) => s !== stamps.current[i])) await analyze(character, world, true);
      } catch {
        // The next check tries again.
      } finally {
        checking = false;
      }
    }, WATCH_INTERVAL_MS);
    return () => clearInterval(id);
  }, [watching, hasReport, analyze]);

  const pick = useCallback(
    (character: string, world: string) => {
      setCharacterPath(character);
      setWorldPath(world);
      analyze(character, world);
    },
    [analyze],
  );

  const refresh = useCallback(() => analyze(characterPath, worldPath), [analyze, characterPath, worldPath]);

  const value = useMemo<SavesState>(
    () => ({
      scan,
      report,
      analyzedAt,
      error,
      scanning,
      analyzing,
      busy: scanning || analyzing,
      watching,
      setWatching,
      characterPath,
      worldPath,
      scanSaves,
      refresh,
      pick,
    }),
    [
      scan,
      report,
      analyzedAt,
      error,
      scanning,
      analyzing,
      watching,
      characterPath,
      worldPath,
      scanSaves,
      refresh,
      pick,
    ],
  );

  return <SavesContext.Provider value={value}>{children}</SavesContext.Provider>;
}

export function useSaves() {
  const context = useContext(SavesContext);
  if (!context) throw new Error("useSaves must be used inside <SavesProvider>");
  return context;
}
