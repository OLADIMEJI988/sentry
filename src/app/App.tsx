import { lazy } from "react";
import { Route, Routes } from "react-router-dom";
import AppShell from "../layouts/AppShell";
import Overview from "../pages/Overview";
import Investigations from "../pages/Investigations";
import InvestigationDetail from "../pages/InvestigationDetail";
import { AddAsset, ReadingEntry, Readings } from "../pages/org";
import { OrgOverview } from "../pages/orgOverview";
import { OrgAssets } from "../pages/orgAssets";
import { OrgAssetDetail } from "../pages/orgDetail";
import { OrgMaintenance } from "../pages/orgMaintenance";
import {
  OrgAlerts,
  OrgInvestigationDetail,
  OrgInvestigations,
} from "../pages/orgWork";
import { OrgSettings } from "../pages/orgSettings";
import { Billing } from "../pages/billing";
import { AuthPage } from "../pages/auth";
import { LoadingState } from "../components/ui";
import MobileRestriction from "../components/MobileRestriction";
import { useIsMobile } from "../hooks/useIsMobile";
import { StoreProvider } from "./store";
import { ThemeProvider } from "./theme";
import { ToastProvider } from "../components/Toast";
import { useWorkspace, WorkspaceProvider } from "./workspace";
const Assets = lazy(() => import("../pages/Assets"));
const AssetDetail = lazy(() => import("../pages/AssetDetail"));
const Alerts = lazy(() => import("../pages/Alerts"));
const Maintenance = lazy(() => import("../pages/Maintenance"));
function Routing() {
  const { mode, loading } = useWorkspace();
  if (loading)
    return <LoadingState fullPage label="Loading your workspace..." />;
  return mode === "demo" ? (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Overview />} />
        <Route path="assets" element={<Assets />} />
        <Route path="assets/:assetId" element={<AssetDetail />} />
        <Route path="investigations" element={<Investigations />} />
        <Route
          path="investigations/:assetId"
          element={<InvestigationDetail />}
        />
        <Route path="alerts" element={<Alerts />} />
        <Route path="maintenance" element={<Maintenance />} />
      </Route>
    </Routes>
  ) : (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<OrgOverview />} />
        <Route path="assets" element={<OrgAssets />} />
        <Route path="assets/new" element={<AddAsset />} />
        <Route path="assets/:assetId" element={<OrgAssetDetail />} />
        <Route path="maintenance" element={<OrgMaintenance />} />
        <Route path="investigations" element={<OrgInvestigations />} />
        <Route
          path="investigations/:assetId"
          element={<OrgInvestigationDetail />}
        />
        <Route path="alerts" element={<OrgAlerts />} />
        <Route path="settings" element={<OrgSettings />} />
        <Route path="billing" element={<Billing />} />
        <Route path="login" element={<AuthPage />} />
        <Route path="readings" element={<Readings />} />
        <Route path="readings/:assetId" element={<ReadingEntry />} />
      </Route>
    </Routes>
  );
}
/**
 * Phones get the restriction screen instead of any route; nothing from the dashboard is mounted. It sits inside
 * the providers so the session and workspace data survive a resize across the breakpoint.
 */
function DeviceGate() {
  return useIsMobile() ? <MobileRestriction /> : <Routing />;
}
export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <WorkspaceProvider>
          <StoreProvider>
            <DeviceGate />
          </StoreProvider>
        </WorkspaceProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
