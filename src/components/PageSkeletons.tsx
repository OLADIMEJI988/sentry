import type { ReactNode } from "react";
import {
  Skeleton,
  SkeletonBackLink,
  SkeletonBadge,
  SkeletonButton,
  SkeletonCard,
  SkeletonChart,
  SkeletonField,
  SkeletonHeader,
  SkeletonList,
  SkeletonMetricGrid,
  SkeletonParagraph,
  SkeletonRegion,
  SkeletonSegmented,
  SkeletonTable,
  SkeletonText,
  SkeletonTimeline,
  type SkeletonColumn,
} from "./Skeleton";

/* ---------------------------------------------------------------------------
 * One skeleton per page (and per loading section), each drawn from the markup of the page it stands in for:
 * the same grids, card chrome, control heights and chart heights, so the content replaces it without a layout
 * shift. Pages that exist in both the sample-data and the organization workspace take `org` where their layouts
 * differ. Routing them to their pages happens in app/App.tsx.
 * ------------------------------------------------------------------------- */

/* ---- shared page pieces ---- */

/** Search box and the four filter selects above the Assets table. */
const AssetsToolbar = () => (
  <div
    aria-hidden
    className="mb-5 flex flex-wrap items-center justify-between gap-3"
  >
    <Skeleton className="h-control-md w-full rounded-md sm:w-72" />
    <div className="flex flex-wrap items-center justify-end gap-4">
      {["w-10", "w-12", "w-8", "w-10"].map((w, i) => (
        <div key={i} className="flex items-center gap-2">
          <SkeletonText w={w} />
          <Skeleton className="h-control-md w-28 rounded-md" />
        </div>
      ))}
    </div>
  </div>
);

/** One "Requires attention" row: asset, rank chip, recommendation badge, summary, signal stats and the action. */
const AttentionRow = ({ pad }: { pad: string }) => (
  <div className={`grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] ${pad}`}>
    <div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <SkeletonText w="w-14" />
        <SkeletonText w="w-36" />
        <Skeleton className="h-[22px] w-28 rounded-sm" />
      </div>
      <div className="mt-2">
        <SkeletonBadge w="w-44" />
      </div>
      <SkeletonParagraph className="mt-3 max-w-prose" lines={2} />
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1">
        {["w-24", "w-20", "w-16"].map((w, i) => (
          <SkeletonText key={i} size="xs" w={w} />
        ))}
      </div>
    </div>
    <SkeletonButton className="self-start" w="w-28" />
  </div>
);

/** "Monitored assets by system": a heading and a grid of system cards holding a row of asset chips. */
const SystemsGrid = () => (
  <section aria-hidden className="mt-8">
    <SkeletonText size="md" w="w-48" />
    <SkeletonText w="w-80" className="mb-5" />
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {[4, 3, 5, 3, 4, 2].map((chips, s) => (
        <div key={s} className="card p-4">
          <SkeletonText w="w-28" className="mb-3" />
          <div className="flex flex-wrap justify-center gap-x-5 gap-y-4 py-1">
            {Array.from({ length: chips }, (_, i) => (
              <Skeleton key={i} className="h-control-sm w-16 rounded-md" />
            ))}
          </div>
        </div>
      ))}
    </div>
  </section>
);

/** Facility status rows: system name on the left, health label on the right. */
const FacilityRows = ({ rows = 5 }: { rows?: number }) => (
  <ul className="divide-y divide-border">
    {Array.from({ length: rows }, (_, i) => (
      <li key={i} className="flex items-center justify-between gap-3 px-5 py-3">
        <SkeletonText w={i % 2 ? "w-28" : "w-36"} />
        <span className="flex items-center gap-2">
          <Skeleton className="size-[7px] rounded-full" />
          <SkeletonText size="xs" w="w-14" />
        </span>
      </li>
    ))}
  </ul>
);

/** A `dl`-style key/value card body (label column and value column). */
const KeyValueRows = ({ rows = 4 }: { rows?: number }) => (
  <div aria-hidden className="grid grid-cols-[130px_1fr] gap-y-5">
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="contents">
        <SkeletonText w="w-20" />
        <SkeletonParagraph lines={2} />
      </div>
    ))}
  </div>
);

/** The four-up asset facts card (ID, system, location, last maintenance). */
const FactsCard = () => (
  <div
    aria-hidden
    className="card mb-9 grid grid-cols-2 gap-x-6 gap-y-3 p-4 md:grid-cols-4"
  >
    {["w-16", "w-20", "w-24", "w-24"].map((w, i) => (
      <div key={i} className="min-w-0">
        <SkeletonText size="xs" w="w-20" />
        <SkeletonText w={w} />
      </div>
    ))}
  </div>
);

/** Latest-signal tiles under an asset's header. */
const SignalTiles = () => (
  <div aria-hidden className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
    {[0, 1, 2, 3].map((i) => (
      <div key={i} className="rounded-2xl border border-border bg-bg p-4">
        <SkeletonText size="xs" w="w-16" />
        <SkeletonText w="w-20" className="mt-1" />
        <SkeletonText size="xs" w="w-12" />
      </div>
    ))}
  </div>
);

/** Titled block used on the investigation pages (`card p-5`, 16px heading). */
const BlockSkeleton = ({
  title = "w-24",
  children,
}: {
  title?: string;
  children: ReactNode;
}) => (
  <SkeletonCard className="p-5" bodyClassName="">
    <SkeletonText size="md" w={title} className="mb-2" />
    {children}
  </SkeletonCard>
);

/** The investigation status stepper: one outlined pill per stage. */
const StatusSteps = () => (
  <div aria-hidden className="mb-5 flex flex-wrap gap-1.5">
    {["w-24", "w-28", "w-28", "w-32", "w-20", "w-16"].map((w, i) => (
      <Skeleton key={i} className={`h-control-md ${w} rounded-md`} />
    ))}
  </div>
);

/* ---- Overview ---- */

function DashboardSkeleton({
  name,
  label,
  metrics,
  org,
}: {
  name: string;
  label: string;
  metrics: number;
  org: boolean;
}) {
  return (
    <SkeletonRegion name={name} label={label}>
      <SkeletonHeader title="w-48" meta={["w-56", "w-36", "w-24"]} />
      <SkeletonMetricGrid count={metrics} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <SkeletonCard
          title="w-40"
          sub="w-80"
          className={`overflow-hidden ${org ? "self-start" : ""}`}
          bodyClassName="p-0"
        >
          <ul className="divide-y divide-border">
            {[0, 1, 2].map((i) => (
              <li key={i}>
                <AttentionRow pad={org ? "px-4 py-4" : "p-5"} />
              </li>
            ))}
          </ul>
        </SkeletonCard>
        <div
          className={
            org
              ? "grid content-start items-start gap-6 md:grid-cols-2 lg:grid-cols-1"
              : "space-y-6"
          }
        >
          <SkeletonCard title="w-40">
            <SkeletonTimeline />
          </SkeletonCard>
          <SkeletonCard
            title="w-32"
            className="overflow-hidden"
            bodyClassName="p-0"
          >
            <FacilityRows />
          </SkeletonCard>
        </div>
      </div>
      <SystemsGrid />
    </SkeletonRegion>
  );
}

/** Sample-data Overview. */
export const OverviewSkeleton = () => (
  <DashboardSkeleton
    name="overview"
    label="Loading overview…"
    metrics={4}
    org={false}
  />
);
/** Organization Overview (signed in and Local Mode); five metric cards, as the real page draws. */
export const OrgOverviewSkeleton = () => (
  <DashboardSkeleton
    name="org-overview"
    label="Loading overview…"
    metrics={5}
    org
  />
);

/**
 * First-run setup, which the organization Overview route shows until the user finishes it: headline, lead and the
 * five-step list on the left, the active step's form on the right (the `Frame` grid in pages/onboarding.tsx).
 */
export function OnboardingSkeleton() {
  return (
    <SkeletonRegion name="onboarding" label="Loading setup…">
      <div className="mx-auto w-full max-w-[69rem] px-4 pt-4 md:pt-10 lg:pt-14">
        <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
          <div>
            <div className="mt-4 space-y-3">
              <Skeleton className="h-10 w-4/5 rounded-md" />
              <Skeleton className="h-10 w-3/5 rounded-md" />
            </div>
            <SkeletonParagraph
              size="md"
              lines={3}
              className="mt-5 max-w-110"
              last="w-1/2"
            />
            <ol className="mt-10 space-y-7">
              {[0, 1, 2, 3, 4].map((i) => (
                <li key={i} className="flex gap-4">
                  <Skeleton className="size-6 shrink-0 rounded-full" />
                  <div>
                    <SkeletonText size="md" w="w-40" />
                    <SkeletonText w="w-56" />
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div aria-hidden className="card h-fit p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              {["w-28", "w-20", "w-24", "w-28"].map((w, i) => (
                <SkeletonField key={i} label={w} />
              ))}
            </div>
            <SkeletonButton w="w-32" className="mt-6" />
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/** A workspace that exists but has no assets yet: the centered "Your workspace is ready" screen. */
export function WorkspaceReadySkeleton() {
  return (
    <SkeletonRegion name="workspace-ready" label="Loading overview…">
      <div className="mx-auto max-w-xl pt-8 text-center">
        <div className="flex justify-center">
          <SkeletonText size="lg" w="w-64" />
        </div>
        <div className="mx-auto mt-2 flex max-w-md flex-col items-center">
          <SkeletonText w="w-96" />
          <SkeletonText w="w-64" />
        </div>
        <div className="card my-6 grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex flex-col items-start">
              <SkeletonText size="md" w="w-6" />
              <SkeletonText size="xs" w="w-20" />
            </div>
          ))}
        </div>
        <div className="flex justify-center">
          <SkeletonButton w="w-32" />
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* ---- Assets ---- */

const DEMO_ASSET_COLS: SkeletonColumn[] = [
  { head: "w-12", w: "w-16", sub: "w-32" },
  { head: "w-14", w: "w-28" },
  { head: "w-12", w: "w-16", badge: true },
  { head: "w-24", w: "w-24" },
  { head: "w-10", w: "w-20" },
  { head: "w-20", w: "w-12" },
];
const ORG_ASSET_COLS: SkeletonColumn[] = [
  { head: "w-12", w: "w-16", sub: "w-32" },
  { head: "w-14", w: "w-28" },
  { head: "w-10", w: "w-16" },
  { head: "w-12", w: "w-20", badge: true },
  { head: "w-24", w: "w-24" },
  { head: "w-10", w: "w-20" },
  { head: "w-20", w: "w-24" },
  { head: "w-20", w: "w-24" },
];

/** Assets list: header, search and filters, then the table. `org` adds the extra columns and the Add asset action. */
export function AssetsSkeleton({ org = false }: { org?: boolean }) {
  return (
    <SkeletonRegion
      name={org ? "org-assets" : "assets"}
      label="Loading assets…"
    >
      <SkeletonHeader title="w-20" meta={org ? ["w-28", "w-40"] : ["w-64"]}>
        {org && <SkeletonButton w="w-28" />}
      </SkeletonHeader>
      <AssetsToolbar />
      <SkeletonTable
        columns={org ? ORG_ASSET_COLS : DEMO_ASSET_COLS}
        minWidth={org ? "min-w-[980px]" : "min-w-[760px]"}
        rows={10}
      />
    </SkeletonRegion>
  );
}

/* ---- Asset detail ---- */

const TELEMETRY_RANGES = ["w-5", "w-5", "w-5", "w-6"];

/** Sample-data asset detail: header, facts, signal tiles, telemetry chart, then the six analysis sections. */
export function AssetDetailSkeleton() {
  return (
    <SkeletonRegion name="asset-detail" label="Loading asset…">
      <SkeletonBackLink w="w-24" />
      <SkeletonHeader title="w-52" meta={["w-44"]}>
        <SkeletonBadge w="w-40" />
      </SkeletonHeader>
      <SkeletonParagraph className="-mt-2 mb-4 max-w-prose" lines={2} />
      <FactsCard />
      <SignalTiles />
      <SkeletonCard
        title="w-44"
        sub="w-96"
        actions={<SkeletonSegmented widths={TELEMETRY_RANGES} className="" />}
      >
        <div className="mb-3 flex items-center gap-4">
          {["w-16", "w-24", "w-20"].map((w, i) => (
            <SkeletonText key={i} size="xs" w={w} />
          ))}
        </div>
        <SkeletonChart height="h-[320px]" />
      </SkeletonCard>
      <div className="mb-8 mt-6 grid gap-6 lg:grid-cols-2">
        <SkeletonCard title="w-32">
          <SkeletonTimeline items={3} />
        </SkeletonCard>
        <SkeletonCard title="w-36">
          <KeyValueRows rows={3} />
        </SkeletonCard>
        <SkeletonCard title="w-32">
          <KeyValueRows rows={3} />
        </SkeletonCard>
        <SkeletonCard title="w-28">
          <KeyValueRows rows={3} />
        </SkeletonCard>
        <SkeletonCard title="w-40">
          <SkeletonTimeline items={3} />
        </SkeletonCard>
        <SkeletonCard title="w-44">
          <SkeletonTable
            bare
            minWidth="min-w-0"
            rows={3}
            columns={[
              { head: "w-12", w: "w-14" },
              { head: "w-10", w: "w-16", badge: true },
              { head: "w-12", w: "w-12" },
            ]}
          />
        </SkeletonCard>
      </div>
    </SkeletonRegion>
  );
}

/** Organization asset detail: header with lifecycle and action, assessment, facts, signals, readings chart, ranges. */
export function OrgAssetDetailSkeleton() {
  return (
    <SkeletonRegion name="org-asset-detail" label="Loading asset…">
      <SkeletonBackLink />
      <SkeletonHeader title="w-56" meta={["w-36", "w-32", "w-28", "w-36"]}>
        <div className="flex items-center gap-2">
          <SkeletonText size="xs" w="w-14" />
          <Skeleton className="h-control-sm w-32 rounded-md" />
          <SkeletonButton w="w-32" />
        </div>
      </SkeletonHeader>
      <SkeletonParagraph className="-mt-2 mb-5 max-w-prose" lines={2} />
      <div aria-hidden className="card mb-5 p-5">
        <SkeletonText size="md" w="w-36" />
        <div className="my-3 flex items-center gap-2">
          <SkeletonBadge w="w-24" />
          <SkeletonText size="xs" w="w-64" />
        </div>
        <div className="pl-5">
          <SkeletonParagraph lines={3} last="w-1/2" />
        </div>
        <SkeletonText w="w-3/4" className="mt-3" />
        <div className="mt-5 flex gap-2">
          <SkeletonButton w="w-36" />
          <SkeletonButton w="w-40" />
        </div>
      </div>
      <div
        aria-hidden
        className="card mb-5 grid grid-cols-2 gap-x-6 gap-y-3 p-4 md:grid-cols-4"
      >
        {["w-16", "w-24", "w-20", "w-24", "w-20", "w-16", "w-24", "w-20"].map(
          (w, i) => (
            <div key={i} className="min-w-0">
              <SkeletonText size="xs" w="w-20" />
              <SkeletonText w={w} />
            </div>
          ),
        )}
      </div>
      <SignalTiles />
      <SkeletonCard className="mb-8" bodyClassName="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <SkeletonText size="md" w="w-24" />
          <SkeletonSegmented
            className=""
            widths={["w-16", "w-20", "w-14", "w-16"]}
          />
        </div>
        <SkeletonChart height="h-[240px]" />
      </SkeletonCard>
      <div aria-hidden className="card mb-8 p-5">
        <SkeletonText size="md" w="w-40" />
        <SkeletonText size="xs" w="w-80" className="mb-3 mt-1" />
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="grid grid-cols-[1fr_96px_96px] items-center gap-2 py-1"
          >
            <SkeletonText w="w-32" />
            <Skeleton className="h-control-sm w-full rounded-md" />
            <Skeleton className="h-control-sm w-full rounded-md" />
          </div>
        ))}
      </div>
      <div aria-hidden className="card p-5">
        <SkeletonText size="md" w="w-28" className="mb-2" />
        <SkeletonParagraph lines={2} />
      </div>
    </SkeletonRegion>
  );
}

/** Add asset form: details, signal ranges and the actions card, in the narrow form column. */
export function AddAssetSkeleton() {
  return (
    <SkeletonRegion name="add-asset" label="Loading form…">
      <div className="mx-auto w-full max-w-2xl">
        <SkeletonHeader title="w-32" meta={["w-64"]} />
        <div className="grid gap-4">
          <div aria-hidden className="grid gap-3 card p-5 sm:grid-cols-2">
            {["w-20", "w-28", "w-16", "w-24", "w-28", "w-20"].map((w, i) => (
              <SkeletonField key={i} label={w} />
            ))}
          </div>
          <div aria-hidden className="card p-5">
            <SkeletonText size="md" w="w-32" />
            <SkeletonText size="xs" w="w-72" className="mb-2 mt-1" />
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="grid grid-cols-[1fr_80px_80px] items-center gap-2 py-1"
              >
                <SkeletonText w="w-32" />
                <Skeleton className="h-control-sm w-full rounded-md" />
                <Skeleton className="h-control-sm w-full rounded-md" />
              </div>
            ))}
          </div>
          <div aria-hidden className="card p-5">
            <SkeletonButton w="w-32" />
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* ---- Investigations ---- */

/** One investigation row: asset and title, status badge, assignee, start time and the chevron. */
const InvestigationRow = () => (
  <div className="grid items-center gap-3 px-5 py-4 md:grid-cols-[1fr_150px_140px_150px_16px]">
    <div className="min-w-0">
      <SkeletonText w="w-48" />
      <SkeletonText w="w-64" />
    </div>
    <SkeletonBadge w="w-24" />
    <SkeletonText size="xs" w="w-28" />
    <SkeletonText size="xs" w="w-28" />
    <Skeleton className="hidden size-icon-lg rounded-xs md:block" />
  </div>
);

export function InvestigationsSkeleton({ org = false }: { org?: boolean }) {
  return (
    <SkeletonRegion
      name={org ? "org-investigations" : "investigations"}
      label="Loading investigations…"
    >
      <SkeletonHeader title="w-36" meta={["w-20"]} />
      <SkeletonList rows={6} row={() => <InvestigationRow />} />
    </SkeletonRegion>
  );
}

/**
 * Investigation detail: header with its action, the status stepper, then the evidence and notes blocks. The
 * sample-data page puts them in a wide column plus a 340px side column; the organization page in two equal ones.
 */
export function InvestigationDetailSkeleton({ org = false }: { org?: boolean }) {
  const evidence = (
    <BlockSkeleton title="w-24">
      <div className="mb-2 flex items-center gap-2">
        <SkeletonBadge w="w-20" />
        <SkeletonText size="xs" w="w-40" />
      </div>
      <SkeletonParagraph lines={2} className="mb-3" />
      <div className="grid gap-y-2 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex justify-between gap-4 sm:pr-6">
            <SkeletonText w="w-20" />
            <SkeletonText w="w-14" />
          </div>
        ))}
      </div>
    </BlockSkeleton>
  );
  const events = (
    <BlockSkeleton title="w-28">
      <SkeletonTimeline items={3} />
    </BlockSkeleton>
  );
  const checks = (
    <BlockSkeleton title="w-32">
      <div className="pl-5">
        <SkeletonParagraph lines={4} last="w-1/2" />
      </div>
    </BlockSkeleton>
  );
  const notes = (
    <BlockSkeleton title="w-28">
      <Skeleton className="h-20 w-full rounded-xl" />
      <SkeletonButton size="sm" w="w-24" className="mt-2" />
      <div className="mt-4 divide-y divide-border">
        {[0, 1].map((i) => (
          <div key={i} className="py-3">
            <SkeletonText size="xs" w="w-32" />
            <SkeletonParagraph lines={2} />
          </div>
        ))}
      </div>
    </BlockSkeleton>
  );
  const assignment = (
    <BlockSkeleton title="w-24">
      <Skeleton className="h-field w-full rounded-xl" />
    </BlockSkeleton>
  );
  const workOrders = (
    <BlockSkeleton title="w-28">
      <div className="divide-y divide-border">
        {[0, 1].map((i) => (
          <div key={i} className="flex items-center justify-between gap-3 py-2">
            <SkeletonText w="w-40" />
            <SkeletonBadge w="w-16" />
          </div>
        ))}
      </div>
    </BlockSkeleton>
  );
  return (
    <SkeletonRegion
      name={org ? "org-investigation-detail" : "investigation-detail"}
      label="Loading investigation…"
    >
      <SkeletonBackLink w="w-28" />
      <SkeletonHeader title="w-64" meta={["w-48", "w-44"]}>
        <SkeletonButton w="w-52" />
      </SkeletonHeader>
      <StatusSteps />
      {org ? (
        <div aria-hidden className="grid gap-4 lg:grid-cols-2">
          {evidence}
          {notes}
          {workOrders}
          {checks}
        </div>
      ) : (
        <div
          aria-hidden
          className="grid gap-6 lg:grid-cols-[1fr_340px]"
        >
          <div className="space-y-6">
            {evidence}
            {events}
            {checks}
            {notes}
          </div>
          <div className="space-y-6">
            {assignment}
            {workOrders}
          </div>
        </div>
      )}
    </SkeletonRegion>
  );
}

/* ---- Alerts ---- */

/** Alerts: header, the Active/Investigating/Resolved/All tabs, then the alert rows with their action. */
export function AlertsSkeleton({ org = false }: { org?: boolean }) {
  return (
    <SkeletonRegion
      name={org ? "org-alerts" : "alerts"}
      label="Loading alerts…"
    >
      <SkeletonHeader title="w-20" meta={[org ? "w-96" : "w-64"]} />
      <SkeletonSegmented widths={["w-14", "w-24", "w-16", "w-8"]} />
      <SkeletonList
        rows={5}
        row={() => (
          <div className="grid gap-4 p-5 md:grid-cols-[1fr_auto]">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <SkeletonText size="xs" w="w-14" />
                <SkeletonText size="xs" w="w-32" />
              </div>
              <SkeletonText w="w-72" className="mt-1" />
              <SkeletonText w="w-full" />
              <SkeletonText size="xs" w="w-36" className="mt-2" />
            </div>
            <SkeletonButton className="self-start" w="w-36" />
          </div>
        )}
      />
    </SkeletonRegion>
  );
}

/* ---- Maintenance ---- */

const WORK_COLS: SkeletonColumn[] = [
  { head: "w-20", w: "w-16" },
  { head: "w-10", w: "w-14", sub: "w-24" },
  { head: "w-10", w: "w-40" },
  { head: "w-12", w: "w-20" },
  { head: "w-12", w: "w-16", badge: true },
  { head: "w-14", w: "w-20" },
];
const ORG_WORK_COLS: SkeletonColumn[] = [
  { head: "w-10", w: "w-14", sub: "w-28" },
  { head: "w-10", w: "w-44" },
  { head: "w-20", w: "w-24" },
  { head: "w-12", w: "w-16", badge: true },
  { head: "w-12", w: "w-20", badge: true },
  { head: "w-14", w: "w-24" },
];

export function MaintenanceSkeleton({ org = false }: { org?: boolean }) {
  return (
    <SkeletonRegion
      name={org ? "org-maintenance" : "maintenance"}
      label="Loading maintenance…"
    >
      <SkeletonHeader
        title="w-36"
        meta={org ? ["w-36", "w-52"] : ["w-72"]}
      />
      <div className="space-y-8">
        <SkeletonCard
          title="w-44"
          sub={org ? "w-72" : undefined}
          className="overflow-hidden"
          bodyClassName={org ? "min-h-[260px] p-0" : "min-h-[220px] p-0"}
          actions={
            org ? (
              <div className="flex gap-1.5">
                {["w-20", "w-24", "w-24"].map((w, i) => (
                  <SkeletonBadge key={i} w={w} />
                ))}
              </div>
            ) : undefined
          }
        >
          <SkeletonTable
            bare
            rows={5}
            columns={org ? ORG_WORK_COLS : WORK_COLS}
            minWidth={org ? "min-w-[760px]" : "min-w-[620px]"}
          />
        </SkeletonCard>
        {org ? (
          <SkeletonCard
            title="w-36"
            className="overflow-hidden"
            bodyClassName="min-h-[260px] p-0"
          >
            <SkeletonTable
              bare
              rows={4}
              columns={ORG_WORK_COLS}
              minWidth="min-w-[760px]"
            />
          </SkeletonCard>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
            <SkeletonCard
              title="w-36"
              className="overflow-hidden"
              bodyClassName="min-h-[220px] p-0"
            >
              <SkeletonTable
                bare
                rows={4}
                columns={WORK_COLS}
                minWidth="min-w-[620px]"
              />
            </SkeletonCard>
            <SkeletonCard
              title="w-44"
              className="overflow-hidden"
              bodyClassName="min-h-[220px] p-0"
            >
              <ul className="divide-y divide-border">
                {[0, 1, 2, 3].map((i) => (
                  <li
                    key={i}
                    className="flex items-center justify-between gap-3 px-5 py-3"
                  >
                    <div>
                      <SkeletonText w="w-14" />
                      <SkeletonText size="xs" w="w-28" />
                    </div>
                    <SkeletonText size="xs" w="w-16" />
                  </li>
                ))}
              </ul>
            </SkeletonCard>
          </div>
        )}
      </div>
    </SkeletonRegion>
  );
}

/* ---- Readings ---- */

/** Reading schedule: one row per asset with its due state, due time and the Enter readings action; the CSV import panel below. */
export function ReadingsSkeleton() {
  return (
    <SkeletonRegion name="readings" label="Loading reading schedule…">
      <SkeletonHeader title="w-44" meta={["w-52"]} />
      <SkeletonList
        rows={8}
        row={() => (
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <div className="flex items-center gap-2">
                <SkeletonText w="w-14" />
                <SkeletonText w="w-32" />
              </div>
              <SkeletonText size="xs" w="w-44" />
            </div>
            <div className="flex items-center gap-3">
              <SkeletonBadge w="w-16" />
              <SkeletonText size="xs" w="w-28" />
              <SkeletonButton w="w-32" />
            </div>
          </div>
        )}
      />
      <div aria-hidden className="card mt-6 p-5">
        <SkeletonText size="md" w="w-52" />
      </div>
    </SkeletonRegion>
  );
}

/** Enter readings for one asset: header, the entry form with a field per signal, then the recent readings. */
export function ReadingEntrySkeleton() {
  return (
    <SkeletonRegion name="reading-entry" label="Loading readings form…">
      <div className="mx-auto w-full max-w-2xl">
        <SkeletonHeader title="w-64" meta={["w-72"]} />
      </div>
      <div aria-hidden className="mx-auto w-full max-w-2xl card p-5">
        <SkeletonText size="md" w="w-40" className="mb-5" />
        <div className="grid gap-4 sm:grid-cols-2">
          {["w-32", "w-28", "w-36", "w-24"].map((w, i) => (
            <SkeletonField key={i} label={w} hint="w-28" />
          ))}
        </div>
        <SkeletonButton w="w-36" className="mt-6" />
      </div>
      <section
        aria-hidden
        className="mx-auto mt-8 w-full max-w-2xl"
      >
        <SkeletonText size="md" w="w-36" className="mb-2" />
        <SkeletonList
          rows={4}
          row={() => (
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <SkeletonText size="xs" w="w-32" />
              <SkeletonText size="xs" w="w-48" />
            </div>
          )}
        />
      </section>
    </SkeletonRegion>
  );
}

/* ---- Settings and billing ---- */

/** A usage meter row: label, bar and count. */
const UsageRow = () => (
  <div className="min-w-[200px]">
    <SkeletonText w="w-40" />
    <Skeleton className="mt-1.5 h-1.5 w-full rounded-full" />
  </div>
);

export function SettingsSkeleton() {
  return (
    <SkeletonRegion name="settings" label="Loading settings…">
      <div className="flex w-full justify-center">
        <div className="w-full max-w-2xl">
          <SkeletonHeader title="w-28" meta={["w-56"]} />
          <div className="grid gap-4">
            <SkeletonCard
              title="w-32"
              sub="w-64"
              actions={<SkeletonBadge w="w-16" />}
            >
              <div className="flex flex-wrap gap-x-10 gap-y-4">
                <UsageRow />
                <UsageRow />
              </div>
              <SkeletonButton w="w-32" className="mt-4" />
            </SkeletonCard>
            <div aria-hidden className="card p-5">
              <SkeletonText size="md" w="w-28" />
              <SkeletonParagraph
                size="xs"
                lines={2}
                className="mb-3"
                last="w-1/2"
              />
              <SkeletonSegmented className="" widths={["w-14", "w-14", "w-24"]} />
            </div>
            <div aria-hidden className="space-y-3 card p-5">
              <SkeletonText size="md" w="w-28" />
              {["w-32", "w-20", "w-24", "w-28"].map((w, i) => (
                <SkeletonField key={i} label={w} />
              ))}
              <SkeletonButton w="w-32" />
            </div>
            <SkeletonCard
              title="w-20"
              actions={<SkeletonButton size="sm" w="w-28" />}
              bodyClassName="p-0"
            >
              <ul className="divide-y divide-border">
                {[0, 1, 2].map((i) => (
                  <li
                    key={i}
                    className="flex items-center justify-between gap-3 px-5 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <Skeleton className="size-avatar rounded-full" />
                      <div>
                        <SkeletonText w="w-32" />
                        <SkeletonText size="xs" w="w-40" />
                      </div>
                    </div>
                    <SkeletonBadge w="w-16" />
                  </li>
                ))}
              </ul>
            </SkeletonCard>
            {[0, 1].map((i) => (
              <div key={i} aria-hidden className="card p-5">
                <SkeletonText size="md" w="w-40" />
                <SkeletonParagraph size="sm" lines={2} className="my-2" />
                <SkeletonButton w="w-36" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

export function BillingSkeleton() {
  return (
    <SkeletonRegion name="billing" label="Loading billing…">
      <div className="mx-auto w-full max-w-2xl">
        <SkeletonHeader title="w-24" meta={["w-40"]} />
        <SkeletonCard
          title="w-32"
          sub="w-64"
          actions={<SkeletonBadge w="w-16" />}
          className="mb-6"
        >
          <div className="flex flex-wrap gap-x-10 gap-y-4">
            <UsageRow />
            <UsageRow />
          </div>
        </SkeletonCard>
        <SkeletonText size="md" w="w-16" />
        <SkeletonText w="w-80" className="mb-3" />
        <div aria-hidden className="grid gap-4 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="card flex flex-col p-5">
              <div className="flex items-center justify-between gap-2">
                <SkeletonText size="md" w="w-24" />
                {i === 1 && <SkeletonBadge w="w-14" />}
              </div>
              <div className="mt-3 flex items-baseline gap-1">
                <SkeletonText size="lg" w="w-16" />
              </div>
              <SkeletonText w="w-40" className="mt-1" />
              <div className="mt-4 space-y-2 border-t border-border pt-4">
                {[0, 1, 2].map((r) => (
                  <div key={r} className="flex items-center gap-2">
                    <Skeleton className="size-4 rounded-full" />
                    <SkeletonText w="w-44" />
                  </div>
                ))}
              </div>
              <SkeletonButton className="mt-5" w="w-full" />
            </div>
          ))}
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* ---- AI chat ---- */

/** Conversation list rows: 28px each, titles of varied length. */
const AiThreadRows = () => (
  <div aria-hidden className="flex flex-col gap-1">
    {["w-36", "w-44", "w-28", "w-40", "w-32", "w-44", "w-24"].map((w, i) => (
      <div key={i} className="flex h-8 items-center px-2.5">
        <SkeletonText w={w} />
      </div>
    ))}
  </div>
);

/** The message area and composer, in the boxes `Conversation` uses (scroll region, 768px column, bordered composer). */
const AiConversationBody = () => (
  <>
    <div aria-hidden className="min-h-0 flex-1 overflow-hidden">
      <div className="mx-auto w-full max-w-3xl px-5 py-6">
        <ul className="space-y-6">
          <li className="flex justify-end">
            <Skeleton className="h-8 w-64 max-w-[85%] rounded-2xl" />
          </li>
          <li>
            <SkeletonParagraph lines={4} last="w-1/2" />
          </li>
          <li className="flex justify-end">
            <Skeleton className="h-8 w-48 max-w-[85%] rounded-2xl" />
          </li>
          <li>
            <SkeletonParagraph lines={3} last="w-2/5" />
          </li>
        </ul>
      </div>
    </div>
    <div aria-hidden className="shrink-0 border-t border-border p-3">
      <div className="mx-auto w-full max-w-3xl">
        <div className="flex items-end gap-2 rounded-2xl border border-border-strong bg-bg p-2">
          <div className="flex-1 px-2 py-2">
            <SkeletonText w="w-56" />
          </div>
          <Skeleton className="size-control-md rounded-md" />
        </div>
        <div className="mt-2 flex justify-center">
          <SkeletonText size="xs" w="w-96" />
        </div>
      </div>
    </div>
  </>
);

/** The conversation list while the threads load. Section-level: the rest of the AI workspace is already on screen. */
export const AiThreadListSkeleton = () => (
  <div role="status" aria-busy="true" data-skeleton="ai-threads">
    <span className="sr-only">Loading conversations…</span>
    <AiThreadRows />
  </div>
);

/** The message area while a conversation's history loads. Section-level: the sidebar and the title bar are real. */
export const AiConversationSkeleton = () => (
  <>
    <span
      role="status"
      aria-busy="true"
      data-skeleton="ai-conversation"
      className="sr-only"
    >
      Loading conversation…
    </span>
    <AiConversationBody />
  </>
);

/** The whole AI workspace (sidebar and conversation) while its code and access check load. */
export function AiChatSkeleton() {
  return (
    <SkeletonRegion name="ai-chat" label="Opening Sentry AI…">
      <div className="flex h-[calc(100dvh-8rem)] min-h-[520px] overflow-hidden rounded-2xl border border-border bg-bg">
        <aside
          aria-hidden
          className="hidden w-72 shrink-0 flex-col border-r border-border bg-bg-subtle lg:static lg:flex lg:w-64"
        >
          <div className="space-y-3 px-3 pb-5 pt-3">
            <Skeleton className="h-control-md w-full rounded-md" />
            <Skeleton className="h-control-md w-full rounded-md" />
          </div>
          <div className="px-4 pb-1">
            <SkeletonText size="xs" w="w-20" />
          </div>
          <nav className="min-h-0 flex-1 overflow-hidden px-2 pb-3">
            <AiThreadRows />
          </nav>
        </aside>
        <section className="flex min-w-0 flex-1 flex-col">
          <div
            aria-hidden
            className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-4"
          >
            <Skeleton className="size-4 rounded-xs" />
            <SkeletonText w="w-40" />
          </div>
          <AiConversationBody />
        </section>
      </div>
    </SkeletonRegion>
  );
}

/* ---- Fallback ---- */

/**
 * Neutral page: header and one card of rows. Only a safety net for a route that has no skeleton of its own
 * (see the boundary in layouts/AppShell.tsx); every route in app/App.tsx supplies its own.
 */
export function GenericPageSkeleton() {
  return (
    <SkeletonRegion name="page" label="Loading…">
      <SkeletonHeader title="w-40" meta={["w-56"]} />
      <SkeletonList
        rows={6}
        row={() => (
          <div className="flex items-center justify-between gap-4 px-5 py-4">
            <div>
              <SkeletonText w="w-40" />
              <SkeletonText size="xs" w="w-64" />
            </div>
            <SkeletonText size="xs" w="w-20" />
          </div>
        )}
      />
    </SkeletonRegion>
  );
}
