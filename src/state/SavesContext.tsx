import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { analyseSaves, fileStamps, scanSaveFolders } from "../api/saves";
import { loadCustomPath, loadSelection, saveCustomPath, saveSelection } from "../lib/storage";
import type { Report, ScanResult } from "../types/report";

const WATCH_INTERVAL_MS = 5000;

type SavesState = {
  scan: ScanResult | null;
  report: Report | null;
  analysedAt: Date | null;
  error: string;
  scanning: boolean;
  analysing: boolean;
  busy: boolean;
  watching: boolean;
  setWatching: (watching: boolean) => void;
  customPath: string;
  setCustomPath: (path: string) => void;
  characterPath: string;
  worldPath: string;
  scanSaves: () => Promise<void>;
  refresh: () => Promise<void>;
  pick: (character: string, world: string) => void;
};

const SavesContext = createContext<SavesState | null>(null);

export function SavesProvider({ children }: { children: ReactNode }) {
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [customPath, setCustomPath] = useState(loadCustomPath);
  const [characterPath, setCharacterPath] = useState("");
  const [worldPath, setWorldPath] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [analysing, setAnalysing] = useState(false);
  const [analysedAt, setAnalysedAt] = useState<Date | null>(null);
  const [error, setError] = useState("");
  const [watching, setWatching] = useState(true);
  const stamps = useRef<(number | null)[]>([]);
  const analysedPaths = useRef<[string, string]>(["", ""]);
  /** Numbers each analysis, so only the latest one's result is shown. */
  const latest = useRef(0);
  const started = useRef(false);

  const analyse = useCallback(async (character: string, world: string, quiet = false) => {
    if (!character) return;
    const request = ++latest.current;
    setAnalysing(true);
    try {
      // Stamped before reading, so a save written during the analysis is picked up by the next check.
      const before = await fileStamps([character, world]);
      const result = await analyseSaves(character, world || null);
      if (request !== latest.current) return;
      setReport(result);
      setAnalysedAt(new Date());
      setError("");
      stamps.current = before;
      analysedPaths.current = [character, world];
      saveSelection({ character, world });
    } catch (e) {
      if (request !== latest.current) return;
      setError(quiet ? `The save changed but couldn't be read yet (${e}). Retrying shortly.` : String(e));
    } finally {
      if (request === latest.current) setAnalysing(false);
    }
  }, []);

  const scanSaves = useCallback(async () => {
    setScanning(true);
    setError("");
    saveCustomPath(customPath.trim());
    try {
      const result = await scanSaveFolders(customPath.trim() || null);
      setScan(result);
      const saved = loadSelection();
      const characters = result.files.filter(f => f.kind === "character");
      const worlds = result.files.filter(f => f.kind === "world");
      const character = characters.find(f => f.path === saved.character) ?? characters[0];
      const world = saved.world === "" ? undefined : (worlds.find(f => f.path === saved.world) ?? worlds[0]);
      setCharacterPath(character?.path ?? "");
      setWorldPath(world?.path ?? "");
      if (character) await analyse(character.path, world?.path ?? "");
    } catch (e) {
      setError(String(e));
    } finally {
      setScanning(false);
    }
  }, [customPath, analyse]);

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
        const [character, world] = analysedPaths.current;
        const now = await fileStamps([character, world]);
        if (now.some((s, i) => s !== stamps.current[i])) await analyse(character, world, true);
      } catch {
        // The next check tries again.
      } finally {
        checking = false;
      }
    }, WATCH_INTERVAL_MS);
    return () => clearInterval(id);
  }, [watching, hasReport, analyse]);

  const pick = useCallback(
    (character: string, world: string) => {
      setCharacterPath(character);
      setWorldPath(world);
      analyse(character, world);
    },
    [analyse],
  );

  const refresh = useCallback(() => analyse(characterPath, worldPath), [analyse, characterPath, worldPath]);

  const value = useMemo<SavesState>(
    () => ({
      scan,
      report,
      analysedAt,
      error,
      scanning,
      analysing,
      busy: scanning || analysing,
      watching,
      setWatching,
      customPath,
      setCustomPath,
      characterPath,
      worldPath,
      scanSaves,
      refresh,
      pick,
    }),
    [
      scan,
      report,
      analysedAt,
      error,
      scanning,
      analysing,
      watching,
      customPath,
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
