import {
  lazy,
  Suspense,
  type ComponentType,
  type ReactNode,
} from "react";
import { Route, Routes } from "react-router-dom";
import AppShell from "../layouts/AppShell";
import { AuthPage } from "../pages/auth";
import { LoadingState } from "../components/ui";
import {
  AddAssetSkeleton,
  AiChatSkeleton,
  AlertsSkeleton,
  AssetDetailSkeleton,
  AssetsSkeleton,
  BillingSkeleton,
  InvestigationDetailSkeleton,
  InvestigationsSkeleton,
  MaintenanceSkeleton,
  OnboardingSkeleton,
  OrgAssetDetailSkeleton,
  OrgOverviewSkeleton,
  OverviewSkeleton,
  ReadingEntrySkeleton,
  ReadingsSkeleton,
  SettingsSkeleton,
  WorkspaceReadySkeleton,
} from "../components/PageSkeletons";
import MobileRestriction from "../components/MobileRestriction";
import { useIsMobile } from "../hooks/useIsMobile";
import { useOnboarding } from "./setupProgress";
import { StoreProvider } from "./store";
import { ThemeProvider } from "./theme";
import { ToastProvider } from "../components/Toast";
import { useWorkspace, WorkspaceProvider } from "./workspace";

/**
 * Every page is its own chunk, so each route has a real loading phase on its first visit (a later visit is instant:
 * the chunk is cached and React renders it without suspending). That phase is drawn by the page's own skeleton,
 * supplied on its route below through <Page>.
 */
const named = <K extends string>(
  load: () => Promise<Record<K, ComponentType>>,
  key: K,
) => lazy(() => load().then((m) => ({ default: m[key] })));
const Overview = lazy(() => import("../pages/Overview"));
const Assets = lazy(() => import("../pages/Assets"));
const AssetDetail = lazy(() => import("../pages/AssetDetail"));
const Investigations = lazy(() => import("../pages/Investigations"));
const InvestigationDetail = lazy(() => import("../pages/InvestigationDetail"));
const Alerts = lazy(() => import("../pages/Alerts"));
const Maintenance = lazy(() => import("../pages/Maintenance"));
const AiChat = lazy(() => import("../pages/aiChat"));
const OrgOverview = named(() => import("../pages/orgOverview"), "OrgOverview");
const OrgAssets = named(() => import("../pages/orgAssets"), "OrgAssets");
const OrgAssetDetail = named(() => import("../pages/orgDetail"), "OrgAssetDetail");
const OrgMaintenance = named(() => import("../pages/orgMaintenance"), "OrgMaintenance");
const OrgInvestigations = named(() => import("../pages/orgWork"), "OrgInvestigations");
const OrgInvestigationDetail = named(() => import("../pages/orgWork"), "OrgInvestigationDetail");
const OrgAlerts = named(() => import("../pages/orgWork"), "OrgAlerts");
const OrgSettings = named(() => import("../pages/orgSettings"), "OrgSettings");
const Billing = named(() => import("../pages/billing"), "Billing");
const AddAsset = named(() => import("../pages/org"), "AddAsset");
const Readings = named(() => import("../pages/org"), "Readings");
const ReadingEntry = named(() => import("../pages/org"), "ReadingEntry");

/**
 * One route's loading boundary. `skeleton` stands in for the page while its code loads and, signed in, while another
 * organization's workspace is fetched after a switch. Nothing else swaps the page out: a background refresh keeps the
 * current page and its data on screen.
 */
function Page({
  skeleton,
  children,
}: {
  skeleton: ReactNode;
  children: ReactNode;
}) {
  const { switching } = useWorkspace();
  return (
    <Suspense fallback={skeleton}>{switching ? skeleton : children}</Suspense>
  );
}

/**
 * The organization Overview route has three faces (first-run setup, an empty workspace, the dashboard), so its
 * skeleton picks the one the page is about to render.
 */
function OrgOverviewFallback() {
  const ws = useWorkspace(),
    setup = useOnboarding();
  if (setup.active) return <OnboardingSkeleton />;
  if (ws.org && !ws.assets.length) return <WorkspaceReadySkeleton />;
  return <OrgOverviewSkeleton />;
}

function Routing() {
  const { mode, loading } = useWorkspace();
  // The branded screen is reserved for authentication: while a sign-in or a new account's automatic sign-in is
  // processed (and a stored session is restored). Everything after that, in the app, loads with page skeletons.
  if (loading)
    return <LoadingState fullPage label="Loading your workspace..." />;
  return mode === "demo" ? (
    <Routes>
      <Route element={<AppShell />}>
        <Route
          index
          element={
            <Page skeleton={<OverviewSkeleton />}>
              <Overview />
            </Page>
          }
        />
        <Route
          path="assets"
          element={
            <Page skeleton={<AssetsSkeleton />}>
              <Assets />
            </Page>
          }
        />
        <Route
          path="assets/:assetId"
          element={
            <Page skeleton={<AssetDetailSkeleton />}>
              <AssetDetail />
            </Page>
          }
        />
        <Route
          path="investigations"
          element={
            <Page skeleton={<InvestigationsSkeleton />}>
              <Investigations />
            </Page>
          }
        />
        <Route
          path="investigations/:assetId"
          element={
            <Page skeleton={<InvestigationDetailSkeleton />}>
              <InvestigationDetail />
            </Page>
          }
        />
        <Route
          path="alerts"
          element={
            <Page skeleton={<AlertsSkeleton />}>
              <Alerts />
            </Page>
          }
        />
        <Route
          path="maintenance"
          element={
            <Page skeleton={<MaintenanceSkeleton />}>
              <Maintenance />
            </Page>
          }
        />
      </Route>
    </Routes>
  ) : (
    <Routes>
      <Route element={<AppShell />}>
        <Route
          index
          element={
            <Page skeleton={<OrgOverviewFallback />}>
              <OrgOverview />
            </Page>
          }
        />
        <Route
          path="assets"
          element={
            <Page skeleton={<AssetsSkeleton org />}>
              <OrgAssets />
            </Page>
          }
        />
        <Route
          path="assets/new"
          element={
            <Page skeleton={<AddAssetSkeleton />}>
              <AddAsset />
            </Page>
          }
        />
        <Route
          path="assets/:assetId"
          element={
            <Page skeleton={<OrgAssetDetailSkeleton />}>
              <OrgAssetDetail />
            </Page>
          }
        />
        <Route
          path="maintenance"
          element={
            <Page skeleton={<MaintenanceSkeleton org />}>
              <OrgMaintenance />
            </Page>
          }
        />
        <Route
          path="investigations"
          element={
            <Page skeleton={<InvestigationsSkeleton org />}>
              <OrgInvestigations />
            </Page>
          }
        />
        <Route
          path="investigations/:assetId"
          element={
            <Page skeleton={<InvestigationDetailSkeleton org />}>
              <OrgInvestigationDetail />
            </Page>
          }
        />
        <Route
          path="alerts"
          element={
            <Page skeleton={<AlertsSkeleton org />}>
              <OrgAlerts />
            </Page>
          }
        />
        <Route
          path="settings"
          element={
            <Page skeleton={<SettingsSkeleton />}>
              <OrgSettings />
            </Page>
          }
        />
        <Route
          path="billing"
          element={
            <Page skeleton={<BillingSkeleton />}>
              <Billing />
            </Page>
          }
        />
        {/* The open conversation is /ai?c=<id>: the shell remounts a page whenever the PATH changes, and starting a conversation must not. */}
        <Route
          path="ai"
          element={
            <Page skeleton={<AiChatSkeleton />}>
              <AiChat />
            </Page>
          }
        />
        {/* Sign-in is deliberately not code-split or wrapped: it must be on screen the moment it is asked for. */}
        <Route path="login" element={<AuthPage />} />
        <Route
          path="readings"
          element={
            <Page skeleton={<ReadingsSkeleton />}>
              <Readings />
            </Page>
          }
        />
        <Route
          path="readings/:assetId"
          element={
            <Page skeleton={<ReadingEntrySkeleton />}>
              <ReadingEntry />
            </Page>
          }
        />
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
