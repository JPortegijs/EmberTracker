import { Outlet, useLocation } from "react-router";
import { LoaderCircle } from "lucide-react";
import { cx } from "../lib/cx";
import { OVERVIEW_PATH, SAVES_PATH } from "../routes";
import { useSaves } from "../state/SavesContext";
import { Footer } from "./Footer";
import { PageHeading } from "./PageHeading";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

export function AppLayout() {
  const { error, report, scanning, analysing } = useSaves();
  const { pathname } = useLocation();
  const loading = !report && (scanning || analysing) && pathname !== SAVES_PATH;

  return <div className="app-shell">
    <Sidebar />
    <Topbar />
    <main className="app-shell__main">
      <div className={cx("app-shell__content", pathname === OVERVIEW_PATH && "app-shell__content--fit")}>
        <PageHeading />
        {error && <div className="notice notice--error">{error}</div>}
        {report?.warnings.map((w, i) => <p className="notice notice--warning" key={i}>{w}</p>)}
        {loading
          ? <div className="panel loading-panel">
              <LoaderCircle className="loading-panel__spinner u-spin" size={26} />
              <span>{scanning ? "Looking for your saves…" : "Reading your save…"}</span>
            </div>
          : <Outlet />}
      </div>
    </main>
    <Footer />
  </div>;
}
