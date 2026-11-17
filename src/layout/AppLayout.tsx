import { Outlet } from "react-router";
import { useSaves } from "../state/SavesContext";
import { Footer } from "./Footer";
import { PageHeading } from "./PageHeading";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

export function AppLayout() {
  const { error, report } = useSaves();

  return <div className="shell">
    <Sidebar />
    <Topbar />
    <main className="main">
      <div className="content">
        <PageHeading />
        {error && <div className="error">{error}</div>}
        {report?.warnings.map((w, i) => <p className="warning" key={i}>{w}</p>)}
        <Outlet />
      </div>
    </main>
    <Footer />
  </div>;
}
