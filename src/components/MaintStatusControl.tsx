import Select, { toOptions } from "./Select";
import { Badge, type Tone } from "./ui";
import { useWorkspace } from "../app/workspace";
import {
  MAINT_STATUSES,
  type MaintenanceRecord,
  type MaintStatus,
} from "../types";

export const statusTone = (s: MaintStatus): Tone =>
  s === "In progress"
    ? "warning"
    : s === "Completed"
      ? "success"
      : s === "Required"
        ? "error"
        : "info";

/**
 * A maintenance record's Status. Owners and Admins get the dropdown; every other role sees the status as read-only text
 * (the API refuses their changes too: PATCH /maintenance/:id needs the `maintStatus` capability).
 * This is the only place a status is edited, so the rule lives here once.
 */
export default function MaintStatusControl({
  record,
  setStatus,
  className = "w-auto",
}: {
  record: MaintenanceRecord;
  setStatus: (id: string, s: MaintStatus) => void;
  className?: string;
}) {
  const ws = useWorkspace();
  if (!ws.can("maintStatus"))
    return (
      <span title="Only an Owner or Admin can change a maintenance status">
        <Badge tone={statusTone(record.status)}>{record.status}</Badge>
      </span>
    );
  return (
    <Select
      aria-label={`Status of ${record.title}`}
      variant="compact"
      value={record.status}
      onChange={(v) => setStatus(record.id, v)}
      options={toOptions(MAINT_STATUSES)}
      className={className}
    />
  );
}
