import { Link } from "react-router-dom";
import AnimatedIcon from "../components/AnimatedIcon";
import { ChevronRightIcon } from "../components/animatedIcons";
import { EmptyState, PageHeader, Mono } from "../components/ui";
import { Pager, usePagination } from "../components/Pagination";
import { useStore } from "../app/store";
import { INV_STATUSES } from "../types";
/** Status tone classes (badge fill + text) shared by the demo and organization investigation views. */
export const invTone = (s: string) =>
  s === "Action required"
    ? "bg-error-surface text-error"
    : s === "Investigating" || s === "Acknowledged"
      ? "bg-warning-surface text-warning"
      : s === "Detected"
        ? "bg-info-surface text-info"
        : "bg-success-surface text-success";
export default function Investigations() {
  const { investigations: inv } = useStore();
  const active = inv.filter(
    (i) => i.status !== "Resolved" && i.status !== "Closed",
  );
  const pg = usePagination(
    [...inv]
      .sort(
        (a, b) =>
          INV_STATUSES.indexOf(b.status) - INV_STATUSES.indexOf(a.status) || 0,
      )
      .sort(
        (a, b) =>
          Number(["Resolved", "Closed"].includes(a.status)) -
          Number(["Resolved", "Closed"].includes(b.status)),
      ),
  );
  return (
    <>
      <PageHeader
        title="Investigations"
        meta={<span>{active.length} active</span>}
      />
      {!inv.length ? (
        <EmptyState art="investigations" title="No active investigations">
          All monitored equipment is currently within expected operating
          patterns.
        </EmptyState>
      ) : (
        <>
          <div className="card overflow-hidden">
            <ul className="divide-y divide-border">
              {pg.rows.map((i) => (
                <li key={i.assetId}>
                  <Link
                    to={`/investigations/${i.assetId}`}
                    className="grid items-center gap-3 px-5 py-4 hover:bg-bg-subtle focus-visible:outline-offset-[-2px] md:grid-cols-[1fr_150px_140px_150px_16px]"
                  >
                    <div className="min-w-0">
                      <Mono>
                        <b className="text-text">{i.assetId}</b>
                      </Mono>
                      <div className="text-sm text-text-label">{i.title}</div>
                    </div>
                    <span className={`w-fit badge ${invTone(i.status)}`}>
                      {i.status}
                    </span>
                    <div className="text-xs">
                      <span className="text-text-muted">Assigned </span>
                      <span className="text-text-label">{i.team}</span>
                    </div>
                    <div className="text-xs">
                      <span className="text-text-muted">Started </span>
                      <span className="text-text-label">{i.started}</span>
                    </div>
                    <AnimatedIcon
                      icon={ChevronRightIcon}
                      className="hidden size-icon-lg text-icon md:block"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <Pager p={pg} />
        </>
      )}
    </>
  );
}
