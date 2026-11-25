import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { AppLayout } from "./layout/AppLayout";
import { BiomesPage } from "./pages/BiomesPage";
import { BuildPlannerPage } from "./pages/BuildPlannerPage";
import { CategoryPage } from "./pages/CategoryPage";
import { CharacterPage } from "./pages/CharacterPage";
import { ChecklistPage } from "./pages/ChecklistPage";
import { EntryPage } from "./pages/EntryPage";
import { MapPage } from "./pages/MapPage";
import { OverviewPage } from "./pages/OverviewPage";
import { SettingsPage } from "./pages/SettingsPage";
import { StoragePage } from "./pages/StoragePage";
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
            <Route path="map" element={<MapPage />} />
            <Route path="entry/:category/:id" element={<EntryPage />} />
            <Route path="character" element={<CharacterPage />} />
            <Route path="character/storage" element={<StoragePage />} />
            <Route path="character/build" element={<BuildPlannerPage />} />
            <Route path="storage" element={<Navigate to="/character/storage" replace />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="saves" element={<Navigate to="/settings" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </GameDataProvider>
  </SavesProvider>;
}
