import { useCallback, useEffect, useState } from "react";
import { checkUpdate, installUpdate, type AvailableUpdate } from "../api/updates";

/** The app often stays open for a whole play session, so it looks again now and then. */
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

export type AppUpdate = {
  /** Null while there's nothing to offer, or after the user put it off for this session. */
  available: AvailableUpdate | null;
  installing: boolean;
  error: string | null;
  install: () => void;
  dismiss: () => void;
};

/** Looks for a newer release on GitHub at start and every few hours. */
export function useAppUpdate(): AppUpdate {
  const [available, setAvailable] = useState<AvailableUpdate | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const check = () =>
      checkUpdate().then(setAvailable, () => {
        // Offline, GitHub unreachable, or outside the desktop app: try again at the next check.
      });
    check();
    const id = setInterval(check, CHECK_INTERVAL_MS);
    return () => clearInterval(id);
  }, []);

  const install = useCallback(() => {
    setInstalling(true);
    setError(null);
    installUpdate().catch((e: unknown) => {
      setInstalling(false);
      setError(String(e));
    });
  }, []);

  const dismiss = useCallback(() => setDismissed(available?.version ?? null), [available]);

  return {
    available: available && available.version !== dismissed ? available : null,
    installing,
    error,
    install,
    dismiss,
  };
}
