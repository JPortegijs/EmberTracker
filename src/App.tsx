import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { AppLayout } from "./layout/AppLayout";
import { BiomesPage } from "./pages/BiomesPage";
import { CategoryPage } from "./pages/CategoryPage";
import { ChecklistPage } from "./pages/ChecklistPage";
import { OverviewPage } from "./pages/OverviewPage";
import { SaveManagerPage } from "./pages/SaveManagerPage";
import { GameDataProvider } from "./state/GameDataContext";
import { SavesProvider } from "./state/SavesContext";

export default function App() {
  return <SavesProvider>
    <GameDataProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<OverviewPage />} />
            <Route path="collections" element={<CategoryPage group="collections" />} />
            <Route path="progression" element={<CategoryPage group="progression" />} />
            <Route path="exploration" element={<CategoryPage group="exploration" />} />
            <Route path="biomes" element={<BiomesPage />} />
            <Route path="checklist" element={<ChecklistPage />} />
            <Route path="saves" element={<SaveManagerPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </GameDataProvider>
  </SavesProvider>;
}
