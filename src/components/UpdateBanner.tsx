import { Download, LoaderCircle } from "lucide-react";
import type { AppUpdate } from "../state/useAppUpdate";

/** Offers a newer release; installing closes the app, runs the installer and starts the new version. */
export function UpdateBanner({ update }: { update: AppUpdate }) {
  const { available, installing, error, install, dismiss } = update;
  if (!available) return null;

  return (
    <div className="update-banner">
      <Download className="update-banner__icon" size={20} />
      <div className="update-banner__text">
        <strong>EmberTracker v{available.version} is available.</strong>{" "}
        {installing
          ? "Downloading the update; EmberTracker restarts by itself when it's installed."
          : "Updating takes a moment and restarts the app. Your saves aren't touched."}
        {error && <span className="update-banner__error">The update failed: {error}</span>}
      </div>
      <div className="update-banner__actions">
        {!installing && (
          <button className="button button--text" onClick={dismiss}>
            Later
          </button>
        )}
        <button className="button button--secondary" onClick={install} disabled={installing}>
          {installing && <LoaderCircle className="u-spin" size={14} />}
          {installing ? "Updating…" : error ? "Try again" : "Update and restart"}
        </button>
      </div>
    </div>
  );
}
