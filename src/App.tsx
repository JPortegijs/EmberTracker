import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router";
import { AppLayout } from "./layout/AppLayout";
import { BiomesPage } from "./pages/BiomesPage";
import { BuildPlannerPage } from "./pages/BuildPlannerPage";
import { CharacterPage } from "./pages/CharacterPage";
import { CollectionsPage } from "./pages/CollectionsPage";
import { EntryPage } from "./pages/EntryPage";
import { MapPage } from "./pages/MapPage";
import { OverviewPage } from "./pages/OverviewPage";
import { SettingsPage } from "./pages/SettingsPage";
import { StoragePage } from "./pages/StoragePage";
import { COLLECTIONS_PATH } from "./routes";
import { GameDataProvider } from "./state/GameDataContext";
import { SavesProvider } from "./state/SavesContext";

/** The checklist became the collections page; keeps its filters. */
function ToCollections() {
  const { search } = useLocation();
  return <Navigate to={`${COLLECTIONS_PATH}${search}`} replace />;
}

export default function App() {
  return (
    <SavesProvider>
      <GameDataProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={<OverviewPage />} />
              <Route path="collections" element={<CollectionsPage />} />
              <Route path="checklist" element={<ToCollections />} />
              <Route path="progression" element={<ToCollections />} />
              <Route path="exploration" element={<ToCollections />} />
              <Route path="biomes" element={<BiomesPage />} />
              <Route path="map" element={<MapPage />} />
              <Route path="entry/:category/:id" element={<EntryPage />} />
              <Route path="character" element={<CharacterPage />} />
              <Route path="character/storage" element={<StoragePage />} />
              <Route path="character/build" element={<BuildPlannerPage />} />
              <Route path="character/build/:altar" element={<BuildPlannerPage />} />
              <Route path="storage" element={<Navigate to="/character/storage" replace />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="saves" element={<Navigate to="/settings" replace />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </GameDataProvider>
    </SavesProvider>
  );
}
