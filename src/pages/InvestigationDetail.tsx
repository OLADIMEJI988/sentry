import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import AnimatedIcon from "../components/AnimatedIcon";
import { ArrowLeftIcon, FilePlusIcon } from "../components/animatedIcons";
import { Check } from "lucide-react";
import { btn, Card, PageHeader, Mono } from "../components/ui";
import Select, { toOptions } from "../components/Select";
import WorkOrderModal from "../components/WorkOrderForm";
import { useStore } from "../app/store";
import { assets } from "../data/assets";
import { eventsFor, fmtDate } from "../data/maintenance";
import { INV_STATUSES, TEAMS } from "../types";
import { invTone } from "./Investigations";
const checks: Record<string, string[]> = {
  "P-204": [
    "Review bearing condition",
    "Verify lubrication",
    "Compare vibration against P-205",
  ],
  "M-031": [
    "Inspect cooling airflow and winding insulation",
    "Verify temperature sensor against a handheld reading",
    "Compare load profile with M-042",
  ],
  "V-112": [
    "Review actuator air supply and stroke timing",
    "Inspect stem packing for added friction",
    "Compare response time with V-118",
  ],
};
const Block = ({ t, children }: { t: string; children: React.ReactNode }) => (
  <Card title={t}>{children}</Card>
);
export default function InvestigationDetail() {
  const { assetId = "" } = useParams();
  const { investigations, setStatus, setTeam, addNote } = useStore();
  const inv = investigations.find((i) => i.assetId === assetId),
    a = assets.find((x) => x.id === assetId);
  const [note, setNote] = useState(""),
    [wo, setWo] = useState(false);
  if (!inv || !a)
    return (
      <>
        <PageHeader title="Investigation not found" />
        <p className="text-sm text-text-secondary">
          No investigation exists for {assetId}.{" "}
          <Link className="underline underline-offset-2" to="/investigations">
            Back to investigations
          </Link>
        </p>
      </>
    );
  const idx = INV_STATUSES.indexOf(inv.status);
  return (
    <>
      <Link
        to="/investigations"
        className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-text"
      >
        <AnimatedIcon icon={ArrowLeftIcon} className="size-icon" />
        Investigations
      </Link>
      <PageHeader
        title={`${inv.assetId} Investigation`}
        meta={
          <>
            <span>{inv.title}</span>
            <Link
              className="underline underline-offset-2 hover:text-text"
              to={`/assets/${a.id}`}
            >
              View telemetry
            </Link>
          </>
        }
      >
        <button onClick={() => setWo(true)} className={btn("primary")}>
          <AnimatedIcon icon={FilePlusIcon} />
          Create maintenance work order
        </button>
      </PageHeader>
      <ol
        aria-label="Investigation status"
        className="mb-6 flex flex-wrap gap-2"
      >
        {INV_STATUSES.map((s, i) => (
          <li key={s}>
            <button
              aria-current={i === idx ? "step" : undefined}
              onClick={() => setStatus(inv.assetId, s)}
              className={`${btn("outline")} ${i === idx ? `border-transparent font-semibold ${invTone(s)}` : i < idx ? "text-text" : "text-text-secondary"}`}
            >
              {i < idx && <Check aria-hidden />}
              {s}
            </button>
          </li>
        ))}
      </ol>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Block t="Evidence">
            <ul className="grid gap-y-2 text-sm sm:grid-cols-2">
              {a.signals.map((s) => (
                <li key={s.name} className="flex justify-between gap-4 sm:pr-6">
                  <span className="text-text-secondary">{s.name}</span>
                  <Mono>
                    <span className="font-medium text-text">
                      {s.change ? `+${s.change}%` : s.state}
                    </span>
                  </Mono>
                </li>
              ))}
              <li className="flex justify-between gap-4 sm:pr-6">
                <span className="text-text-secondary">Deviation duration</span>
                <Mono>
                  <span className="font-medium text-text">
                    {a.startedDaysAgo} days
                  </span>
                </Mono>
              </li>
            </ul>
          </Block>
          <Block t="Recent events">
            <ol className="divide-y divide-border">
              {[...eventsFor(a.id)].reverse().map((e) => (
                <li
                  key={e.id}
                  className="flex gap-4 py-2 text-sm first:pt-0 last:pb-0"
                >
                  <span className="w-12 shrink-0 text-xs font-medium uppercase tabular-nums text-text-muted">
                    {fmtDate(e.t)}
                  </span>
                  {e.title}
                </li>
              ))}
            </ol>
          </Block>
          <Block t="Suggested checks">
            <p className="mb-2 text-sm text-text-secondary">
              Suggestions for engineering review — not automated decisions.
            </p>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {(
                checks[a.id] ?? [
                  "Review recent telemetry and maintenance history",
                ]
              ).map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </Block>
          <Block t="Engineer notes">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (note.trim()) {
                  addNote(inv.assetId, note.trim());
                  setNote("");
                }
              }}
              className="mb-4"
            >
              <label className="sr-only" htmlFor="n">
                Add investigation note
              </label>
              <textarea
                id="n"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add investigation note..."
                className="field"
              />
              <button
                disabled={!note.trim()}
                className={`${btn("outline")} mt-2`}
              >
                Add note
              </button>
            </form>
            {inv.notes.length ? (
              <ul className="divide-y divide-border">
                {inv.notes.map((n) => (
                  <li key={n.id} className="py-3 text-sm">
                    <div className="text-xs text-text-muted">
                      <b className="text-text">{n.author}</b> · {n.at}
                    </div>
                    {n.text}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-text-secondary">
                No notes recorded yet.
              </p>
            )}
          </Block>
        </div>
        <div className="space-y-6">
          <Block t="Assignment">
            <label className="field-label block">
              Assigned team
              <Select
                value={inv.team}
                onChange={(v) => setTeam(inv.assetId, v)}
                options={toOptions(["Unassigned", ...TEAMS])}
                className="mt-2 w-full"
              />
            </label>
            <div className="mt-3 text-xs text-text-muted">
              Started {inv.started}
            </div>
          </Block>
          <Block t="Work orders">
            {inv.workOrders.length ? (
              <ul className="divide-y divide-border text-sm">
                {inv.workOrders.map((w) => (
                  <li key={w.id} className="py-2 first:pt-0 last:pb-0">
                    <Mono>
                      <b className="text-text">{w.id}</b>
                    </Mono>{" "}
                    · {w.priority}
                    <div className="text-xs text-text-muted">
                      {w.issue} — {w.team}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-text-secondary">
                No work orders created for this investigation.
              </p>
            )}
          </Block>
        </div>
      </div>
      <WorkOrderModal
        open={wo}
        onClose={() => setWo(false)}
        assetId={a.id}
        issue={inv.title}
        team={inv.team}
      />
    </>
  );
}
