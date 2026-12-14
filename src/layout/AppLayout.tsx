import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { LoaderCircle } from "lucide-react";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { Tooltip } from "../components/Tooltip";
import { UpdateBanner } from "../components/UpdateBanner";
import { cx } from "../lib/cx";
import { loadSidebarCollapsed, saveSidebarCollapsed } from "../lib/storage";
import { BUILD_PATH, MAP_PATH, OVERVIEW_PATH, SETTINGS_PATH } from "../routes";
import { useSaves } from "../state/SavesContext";
import { useAppUpdate } from "../state/useAppUpdate";
import { Footer } from "./Footer";
import { PageHeading } from "./PageHeading";
import { Sidebar } from "./Sidebar";

/** Pages that fill the window instead of scrolling as a whole. */
const FIT_PATHS = [OVERVIEW_PATH, MAP_PATH, BUILD_PATH];

export function AppLayout() {
  const { error, report, scanning, analysing } = useSaves();
  const { pathname } = useLocation();
  const loading = !report && (scanning || analysing) && pathname !== SETTINGS_PATH;
  const [collapsed, setCollapsed] = useState(loadSidebarCollapsed);
  const toggleSidebar = () => setCollapsed(c => !c);
  const update = useAppUpdate();
  useEffect(() => saveSidebarCollapsed(collapsed), [collapsed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "b") return;
      e.preventDefault();
      if (!e.repeat) toggleSidebar();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className={cx("app-shell", collapsed && "app-shell--collapsed")}>
      <Sidebar collapsed={collapsed} onToggle={toggleSidebar} />
      <main className="app-shell__main">
        <div
          key={pathname}
          className={cx(
            "app-shell__content",
            (FIT_PATHS.includes(pathname) || pathname.startsWith(`${BUILD_PATH}/`)) && "app-shell__content--fit",
          )}
        >
          <PageHeading />
          <UpdateBanner update={update} />
          {error && <div className="notice notice--error">{error}</div>}
          {report?.warnings.map((w, i) => (
            <p className="notice notice--warning" key={i}>
              {w}
            </p>
          ))}
          {loading ? (
            <div className="panel loading-panel">
              <LoaderCircle className="loading-panel__spinner u-spin" size={26} />
              <span>{scanning ? "Looking for your saves…" : "Reading your save…"}</span>
            </div>
          ) : (
            <ErrorBoundary resetKey={pathname}>
              <Outlet />
            </ErrorBoundary>
          )}
        </div>
      </main>
      <Footer />
      <Tooltip />
    </div>
  );
}
