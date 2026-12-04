import { Link } from "react-router-dom";
import {
  Badge,
  Card,
  EmptyState,
  PageHeader,
  Mono,
  rowHover,
  tdCls,
  thCls,
  type Tone,
} from "../components/ui";
import Select, { toOptions } from "../components/Select";
import { Pager, usePagination } from "../components/Pagination";
import type { EmptyArtName } from "../components/EmptyIllustrations";
import { dueState, useWorkspace } from "../app/workspace";
import {
  MAINT_STATUSES,
  type MaintenanceRecord,
  type MaintStatus,
  type OrgAsset,
} from "../types";
import { when } from "../utils/time";

const statusTone = (s: MaintStatus): Tone =>
  s === "In progress"
    ? "warning"
    : s === "Completed"
      ? "success"
      : s === "Required"
        ? "error"
        : "info";
const PRI: Record<string, { tone: Tone; rank: number }> = {
  Urgent: { tone: "error", rank: 0 },
  High: { tone: "error", rank: 1 },
  Medium: { tone: "warning", rank: 2 },
  Low: { tone: "neutral", rank: 3 },
};
const ACTIVE_ORDER: Record<string, number> = {
  "In progress": 0,
  Required: 1,
  Scheduled: 2,
};
const UPCOMING_SHOWN = 8;
const WEEK = 7 * 864e5;

function WorkTable({
  rows,
  assets,
  setStatus,
  empty,
  hint,
  art = "records",
}: {
  rows: MaintenanceRecord[];
  assets: Map<string, OrgAsset>;
  setStatus: (id: string, s: MaintStatus) => void;
  empty: string;
  hint?: string;
  art?: EmptyArtName;
}) {
  const pg = usePagination(rows);
  if (!rows.length)
    return (
      <EmptyState bare size="sm" art={art} title={empty}>
        {hint}
      </EmptyState>
    );
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b border-border bg-bg-subtle">
            <tr>
              {[
                "Asset",
                "Task",
                "Assigned to",
                "Priority",
                "Status",
                "Created",
              ].map((h) => (
                <th key={h} scope="col" className={thCls}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {pg.rows.map((m) => (
              <tr key={m.id} className={rowHover}>
                <td className={tdCls}>
                  <Link
                    className="font-semibold text-text hover:underline"
                    to={`/assets/${m.assetId}`}
                  >
                    <Mono>{m.assetId}</Mono>
                  </Link>
                  <div className="text-xs text-text-muted">
                    {assets.get(m.assetId)?.name}
                  </div>
                </td>
                <td className={tdCls}>
                  {m.title}
                  {m.description && (
                    <div className="line-clamp-2 max-w-xs text-xs text-text-muted">
                      {m.description}
                    </div>
                  )}
                </td>
                <td className={`${tdCls} text-xs`}>
                  {m.assignee && m.assignee !== "Unassigned" ? (
                    m.assignee
                  ) : (
                    <span className="text-text-muted">Unassigned</span>
                  )}
                </td>
                <td className={tdCls}>
                  {m.priority ? (
                    <Badge tone={PRI[m.priority]?.tone ?? "neutral"}>
                      {m.priority}
                    </Badge>
                  ) : (
                    <span className="text-xs text-text-muted">—</span>
                  )}
                </td>
                <td className={tdCls}>
                  <Select
                    aria-label={`Status of ${m.title}`}
                    variant="compact"
                    value={m.status}
                    onChange={(v) => setStatus(m.id, v)}
                    options={toOptions(MAINT_STATUSES)}
                    className="w-auto"
                  />
                </td>
                <td className={`${tdCls} text-xs tabular-nums text-text-muted`}>
                  {when(m.at)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager p={pg} />
    </>
  );
}

export function OrgMaintenance() {
  const { maintenance, setMaintenanceStatus, assets, analyses } =
      useWorkspace(),
    now = Date.now();
  const byId = new Map(assets.map((a) => [a.id, a]));
  const known = maintenance.filter((m) => byId.has(m.assetId));
  const active = known
    .filter((m) => m.status !== "Completed")
    .sort(
      (a, b) =>
        ACTIVE_ORDER[a.status] - ACTIVE_ORDER[b.status] ||
        (PRI[a.priority ?? ""]?.rank ?? 9) -
          (PRI[b.priority ?? ""]?.rank ?? 9) ||
        b.at - a.at,
    );
  const done = known
    .filter((m) => m.status === "Completed")
    .sort((a, b) => b.at - a.at);
  // Upcoming inspections come from each active asset's reading schedule: dates that exist, never invented ones.
  const sched = assets
    .map((a) => ({ a, d: dueState(a, analyses[a.id], now) }))
    .filter((r) => r.d.state !== "Paused")
    .sort((x, y) => x.d.at - y.d.at);
  const soon = sched.filter((r) => r.d.at < now + WEEK).length;
  const counts = MAINT_STATUSES.filter((s) => s !== "Completed").map(
    (s) => [s, active.filter((m) => m.status === s).length] as const,
  );
  return (
    <>
      <PageHeader
        title="Maintenance"
        meta={
          <>
            <span>{active.length} active work orders</span>
            <span>{soon} inspections due within 7 days</span>
          </>
        }
      />
      <div className="space-y-8">
        <Card
          title="Active work orders"
          titleId="awo"
          sub="Change a status to move it between sections."
          className="overflow-hidden"
          bodyClassName="min-h-[260px] p-0"
          actions={
            <div className="flex flex-wrap gap-1.5">
              {counts.map(([s, n]) => (
                // <Badge key={s} tone={n ? statusTone(s) : "neutral"}>
                <Badge key={s} tone={n ? "neutral" : "neutral"}>
                  {s} · {n}
                </Badge>
              ))}
            </div>
          }
        >
          <WorkTable
            rows={active}
            assets={byId}
            setStatus={setMaintenanceStatus}
            empty="No active work orders."
            hint={
              maintenance.length
                ? undefined
                : "No maintenance yet. Schedule it when readings indicate a need."
            }
          />
        </Card>
        <div>
          <Card
            title="Completed work"
            titleId="cw"
            className="self-start overflow-hidden"
            bodyClassName="min-h-[260px] p-0 flex items-center justify-center"
          >
            <WorkTable
              rows={done}
              assets={byId}
              setStatus={setMaintenanceStatus}
              empty="No completed work yet."
              art="completed"
            />
          </Card>
          {/* <Card
            title="Upcoming inspections"
            titleId="ui"
            sub="Condition-monitoring readings due per asset schedule."
            className="self-start overflow-hidden"
            bodyClassName="p-0"
          >
            {sched.length ? (
              <>
                <ul className="divide-y divide-border">
                  {sched.slice(0, UPCOMING_SHOWN).map(({ a, d }) => (
                    <li key={a.id}>
                      <Link
                        to={`/readings/${a.id}`}
                        className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-bg-subtle focus-visible:outline-offset-[-2px]"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-text">
                            <Mono>{a.id}</Mono>
                          </span>
                          <div className="truncate text-xs text-text-muted">
                            {a.signals.map((s) => s.name).join(" · ")}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 text-xs font-medium tabular-nums ${d.state === "Overdue" ? "text-error" : d.state === "Due today" ? "text-warning" : "text-text-label"}`}
                        >
                          {d.state === "Upcoming"
                            ? when(d.at)
                            : `${d.state} · ${when(d.at)}`}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {sched.length > UPCOMING_SHOWN && (
                  <div className="border-t border-border px-5 py-3 text-xs text-text-secondary">
                    +{sched.length - UPCOMING_SHOWN} more on the{" "}
                    <Link
                      to="/readings"
                      className="underline underline-offset-2 hover:text-text"
                    >
                      reading schedule
                    </Link>
                    .
                  </div>
                )}
              </>
            ) : (
              <EmptyState
                bare
                size="sm"
                art="schedule"
                title="No inspections scheduled"
              >
                {assets.length
                  ? "All assets are paused, out of service or retired."
                  : "Inspections are scheduled once you add equipment."}
              </EmptyState>
            )}
          </Card> */}
        </div>
      </div>
      {/* {!assets.length && (
        <EmptyState art="assets" className="mt-6" title="No equipment yet">
          Add an asset to begin scheduling inspections and maintenance.
        </EmptyState>
      )} */}
    </>
  );
}
