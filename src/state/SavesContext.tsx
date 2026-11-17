import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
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
  const started = useRef(false);

  async function analyse(character: string, world: string, quiet = false) {
    if (!character) return;
    setAnalysing(true);
    try {
      setReport(await analyseSaves(character, world || null));
      setAnalysedAt(new Date());
      setError("");
      stamps.current = await fileStamps([character, world]);
      analysedPaths.current = [character, world];
      saveSelection({ character, world });
    } catch (e) {
      setError(quiet ? `The save changed but couldn't be read yet (${e}). Retrying shortly.` : String(e));
    } finally {
      setAnalysing(false);
    }
  }

  async function scanSaves() {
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
      const world = saved.world === "" ? undefined : worlds.find(f => f.path === saved.world) ?? worlds[0];
      setCharacterPath(character?.path ?? "");
      setWorldPath(world?.path ?? "");
      if (character) await analyse(character.path, world?.path ?? "");
    } catch (e) {
      setError(String(e));
    } finally {
      setScanning(false);
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    scanSaves();
  }, []);

  useEffect(() => {
    if (!watching || !report) return;
    const id = setInterval(async () => {
      const [character, world] = analysedPaths.current;
      const now = await fileStamps([character, world]);
      if (now.some((s, i) => s !== stamps.current[i])) analyse(character, world, true);
    }, WATCH_INTERVAL_MS);
    return () => clearInterval(id);
  }, [watching, report]);

  const pick = (character: string, world: string) => {
    setCharacterPath(character);
    setWorldPath(world);
    analyse(character, world);
  };

  const value: SavesState = {
    scan, report, analysedAt, error, scanning, analysing, busy: scanning || analysing,
    watching, setWatching, customPath, setCustomPath, characterPath, worldPath,
    scanSaves, refresh: () => analyse(characterPath, worldPath), pick,
  };

  return <SavesContext.Provider value={value}>{children}</SavesContext.Provider>;
}

export function useSaves() {
  const context = useContext(SavesContext);
  if (!context) throw new Error("useSaves must be used inside <SavesProvider>");
  return context;
}
