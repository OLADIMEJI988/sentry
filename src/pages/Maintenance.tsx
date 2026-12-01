import { Link } from "react-router-dom";
import {
  Badge,
  Card,
  EmptyState,
  PageHeader,
  Mono,
  type Tone,
  tdCls,
  thCls,
  rowHover,
} from "../components/ui";
import { Pager, usePagination } from "../components/Pagination";
import type { EmptyArtName } from "../components/EmptyIllustrations";
import { inspections, seedOrders, type WorkOrderRow } from "../data/workOrders";
import { useStore } from "../app/store";
const tone = (s: string): Tone =>
  s === "In progress"
    ? "warning"
    : s === "Completed"
      ? "success"
      : s === "Open"
        ? "info"
        : "neutral";
function Table({
  rows,
  empty,
  art = "records",
}: {
  rows: WorkOrderRow[];
  empty: string;
  art?: EmptyArtName;
}) {
  const pg = usePagination(rows);
  if (!rows.length)
    return <EmptyState bare size="sm" art={art} title={empty} />;
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] text-left text-sm">
          <thead className="border-b border-border bg-bg-subtle">
            <tr>
              {["Work order", "Asset", "Task", "Team", "Status", "Date"].map(
                (h) => (
                  <th key={h} scope="col" className={thCls}>
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {pg.rows.map((r) => (
              <tr key={r.id} className={rowHover}>
                <td className={`${tdCls} text-xs tabular-nums text-text-muted`}>
                  {r.id}
                </td>
                <td className={tdCls}>
                  <Link
                    className="font-semibold text-text hover:underline"
                    to={`/assets/${r.assetId}`}
                  >
                    <Mono>{r.assetId}</Mono>
                  </Link>
                </td>
                <td className={tdCls}>{r.title}</td>
                <td className={`${tdCls} text-xs`}>{r.team}</td>
                <td className={tdCls}>
                  <Badge tone={tone(r.status)}>{r.status}</Badge>
                </td>
                <td className={`${tdCls} text-xs tabular-nums text-text-muted`}>
                  {r.date}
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
const Panel = ({ t, children }: { t: string; children: React.ReactNode }) => (
  <Card title={t} className="overflow-hidden" bodyClassName="min-h-[220px] p-0">
    {children}
  </Card>
);
export default function Maintenance() {
  const { investigations } = useStore();
  const created: WorkOrderRow[] = investigations
    .flatMap((i) => i.workOrders)
    .map((w) => ({
      id: w.id,
      assetId: w.assetId,
      title: w.issue,
      team: w.team,
      status: "Open",
      date: w.at,
      priority: w.priority,
    }));
  const all = [...created, ...seedOrders];
  const active = all.filter((r) => r.status !== "Completed"),
    done = all.filter((r) => r.status === "Completed");
  return (
    <>
      <PageHeader
        title="Maintenance"
        meta={
          <span>
            {active.length} active work orders · {inspections.length}{" "}
            inspections upcoming
          </span>
        }
      />
      <div className="space-y-8">
        <Panel t="Active work orders">
          <Table rows={active} empty="No active work orders." />
        </Panel>
        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
          <Panel t="Completed work">
            <Table
              rows={done}
              empty="No completed work in this period."
              art="completed"
            />
          </Panel>
          <Panel t="Upcoming inspections">
            <ul className="divide-y divide-border">
              {inspections.map((i) => (
                <li
                  key={i.assetId}
                  className="flex items-center justify-between gap-3 px-5 py-3 text-sm"
                >
                  <div>
                    <Link
                      to={`/assets/${i.assetId}`}
                      className="font-semibold text-text hover:underline"
                    >
                      <Mono>{i.assetId}</Mono>
                    </Link>
                    <div className="text-xs text-text-muted">{i.title}</div>
                  </div>
                  <span className="text-xs font-medium tabular-nums text-text-label">
                    {i.due}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
