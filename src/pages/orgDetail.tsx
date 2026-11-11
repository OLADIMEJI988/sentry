import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { axisTick, chartTheme as ct } from "../components/chartTheme";
import {
  Alert,
  Badge,
  btn,
  Card,
  compactCls,
  EmptyState,
  inputCls,
  labelCls,
  PageHeader,
  rowHover,
  segCls,
  segTrackCls,
  tabCls,
  tabListCls,
  tdCls,
  thCls,
  Mono,
} from "../components/ui";
import Select, { toOptions } from "../components/Select";
import OrgWorkOrderModal from "../components/OrgWorkOrderModal";
import { dayLabel } from "../utils/time";
import AnimatedIcon from "../components/AnimatedIcon";
import { ArrowLeftIcon } from "../components/animatedIcons";
import {
  AssetFacts,
  AssetInsights,
  ConfidenceNotice,
  LatestSignals,
} from "../components/AssetContext";
import { RecBadge } from "../components/insight";
import { useInsights } from "../app/insights";
import { Btn, Pill, when } from "./org";
import { useWorkspace } from "../app/workspace";
import { MAINT_STATUSES, type Lifecycle, type MaintStatus } from "../types";
const selCls = "w-auto";
export function OrgAssetDetail() {
  const { assetId = "" } = useParams(),
    nav = useNavigate(),
    ws = useWorkspace(),
    ins = useInsights(),
    a = ws.assets.find((x) => x.id === assetId);
  const [sig, setSig] = useState(a?.signals[0]?.name ?? ""),
    [edit, setEdit] = useState<Record<string, { lo?: number; hi?: number }>>(
      {},
    ),
    [rangeErr, setRangeErr] = useState(""),
    [wo, setWo] = useState(false);
  if (!a)
    return (
      <>
        <PageHeader title="Asset not found" />
        <p className="text-sm text-text-secondary">
          No asset {assetId} in this workspace.{" "}
          <Link className="underline underline-offset-2" to="/assets">
            Back to assets
          </Link>
        </p>
      </>
    );
  const an = ws.analyses[a.id],
    recs = ws.maintenance.filter((m) => m.assetId === a.id),
    s = a.signals.find((x) => x.name === sig) ?? a.signals[0];
  const data = ws.readings
    .filter((r) => r.assetId === a.id && r.values[s.name] != null)
    .map((r) => ({ t: r.at, v: r.values[s.name] }));
  const inv = ws.investigations.find(
      (i) =>
        i.assetId === assetId &&
        i.status !== "Resolved" &&
        i.status !== "Closed",
    ),
    insight = ins.byAsset.get(a.id);
  const open = recs.some((m) => m.status !== "Completed"),
    needsMaint = an && an.status !== "Normal" && an.status !== "Monitor";
  return (
    <>
      <Link
        to="/assets"
        className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-text"
      >
        <AnimatedIcon icon={ArrowLeftIcon} className="size-icon" />
        Assets
      </Link>
      <PageHeader
        title={`${a.type} ${a.id}`}
        meta={
          <>
            <span>{a.name}</span>
            <span>{a.criticality} criticality</span>
            <span>
              Every {a.intervalDays} day{a.intervalDays > 1 ? "s" : ""}
            </span>
            {insight && <RecBadge i={insight} />}
          </>
        }
      >
        <div className="flex items-center gap-2">
          <label className="text-xs text-text-muted">
            Lifecycle{" "}
            <Select
              aria-label="Lifecycle"
              variant="compact"
              value={a.lifecycle}
              onChange={(v) => ws.setLifecycle(a.id, v)}
              options={toOptions<Lifecycle>([
                "Active",
                "Under Maintenance",
                "Out of Service",
                "Retired",
              ])}
              className={selCls}
            />
          </label>
          <Btn to={`/readings/${a.id}`}>Enter readings</Btn>
        </div>
      </PageHeader>
      {insight && (
        <p className="-mt-2 mb-5 max-w-prose text-sm text-text-label">
          {insight.summary}
        </p>
      )}
      {a.lifecycle === "Under Maintenance" && (
        <p className="mb-4 rounded-xl bg-warning-surface px-4 py-3 text-sm text-warning">
          Under maintenance:{" "}
          {recs.find((m) => m.status === "In progress")?.title ??
            "work in progress"}
          . Scheduled readings are paused.
        </p>
      )}
      <section className="mb-5 card p-5">
        <h2 className="text-md font-medium">Sentry assessment</h2>
        {an && ws.readings.some((r) => r.assetId === a.id) ? (
          <>
            <div className="my-3">
              <Pill c={an.status} />{" "}
              <span className="text-xs text-text-muted">
                Risk: {an.riskLevel} · {an.dataSufficiency} · analyzed{" "}
                {when(an.analyzedAt)}
              </span>
            </div>
            <ul className="list-disc pl-5 text-sm">
              {an.findings.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            <p className="mt-3 text-sm">
              <b>Recommended:</b> {an.recommendedAction}
            </p>
            {an.status !== "Normal" && (
              <button
                onClick={async () => {
                  try {
                    await ws.openInvestigation(a.id, an.status);
                    nav(`/investigations/${a.id}`);
                  } catch {
                    /* banner shows the reason */
                  }
                }}
                className={`${btn("outline")} mr-2 mt-5`}
              >
                {inv ? "View investigation" : "Open investigation"}
              </button>
            )}
            {needsMaint && !open && (
              <button
                onClick={() => setWo(true)}
                className={`${btn("primary")} mt-5`}
              >
                Schedule maintenance
              </button>
            )}
          </>
        ) : (
          <p className="mt-1 text-sm text-text-secondary">
            No analysis yet. Record the first reading to begin.
          </p>
        )}
      </section>
      {insight && (
        <>
          <AssetFacts
            i={insight}
            maintenance={ws.maintenance}
            now={Date.now()}
          />
          <ConfidenceNotice i={insight} />
          <LatestSignals
            i={insight}
            active={s.name}
            onPick={(n) => {
              setSig(n);
              document
                .getElementById("readings")
                ?.scrollIntoView?.({ behavior: "smooth", block: "center" });
            }}
          />
          <AssetInsights i={insight} ins={ins} maintenance={ws.maintenance} />
        </>
      )}
      <section id="readings" className="mb-8 card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-md font-medium">Readings</h2>
          <div className={`${segTrackCls} flex-wrap`}>
            {a.signals.map((x) => (
              <button
                key={x.name}
                aria-pressed={x.name === s.name}
                onClick={() => setSig(x.name)}
               className={`${segCls(x.name === s.name)} cursor-pointer`}
              >
                {x.name}
              </button>
            ))}
          </div>
        </div>
        {data.length ? (
          <div
            role="img"
            aria-label={`${s.name} readings for ${a.id}: ${data.length} readings, expected ${s.lo} to ${s.hi} ${s.unit}`}
            className="h-[240px]"
          >
            <ResponsiveContainer>
              <LineChart
                data={data}
                margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
              >
                <CartesianGrid stroke={ct.grid} vertical={false} />
                <XAxis
                  dataKey="t"
                  type="number"
                  scale="time"
                  domain={["dataMin", "dataMax"]}
                  tickFormatter={dayLabel}
                  tick={axisTick}
                  tickLine={false}
                  axisLine={{ stroke: ct.axisLine }}
                />
                <YAxis
                  width={44}
                  tick={axisTick}
                  tickLine={false}
                  axisLine={false}
                  domain={[
                    (m: number) => Math.min(m, s.lo),
                    (m: number) => Math.max(m, s.hi),
                  ]}
                />
                <ReferenceArea
                  y1={s.lo}
                  y2={s.hi}
                  fill={ct.accent}
                  fillOpacity={0.08}
                />
                <Tooltip
                  cursor={{ stroke: ct.cursor }}
                  contentStyle={{
                    background: ct.tipSurface,
                    border: 0,
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                  labelStyle={{ color: ct.tipText }}
                  itemStyle={{ color: ct.tipText }}
                  labelFormatter={(t) => when(Number(t))}
                  formatter={(v) => [`${v} ${s.unit}`, s.name]}
                />
                <Line
                  dataKey="v"
                  type="monotone"
                  stroke={ct.accent}
                  strokeWidth={2}
                  dot={{ r: 3, fill: ct.accent, stroke: ct.surface }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyState
            bare
            size="sm"
            art="readings"
            title={`No ${s.name.toLowerCase()} readings yet`}
          >
            The chart shows how readings move against the expected range ({s.lo}
            –{s.hi} {s.unit}).
          </EmptyState>
        )}
      </section>
      <section className="mb-8 card p-5">
        <h2 className="text-md font-medium">Expected ranges</h2>
        <p className="mb-3 text-xs text-text-muted">
          Match these to the manufacturer's specification. Saving re-analyzes
          the existing readings.
        </p>
        {a.signals.map((x) => (
          <div
            key={x.name}
            className="grid grid-cols-[1fr_96px_96px] items-center gap-2 py-1 text-sm"
          >
            <span>
              {x.name} <span className="text-xs text-text-muted">{x.unit}</span>
            </span>
            <input
              aria-label={`${x.name} range minimum`}
              type="number"
              step="any"
              value={edit[x.name]?.lo ?? x.lo}
              onChange={(e) =>
                setEdit({
                  ...edit,
                  [x.name]: { ...edit[x.name], lo: +e.target.value },
                })
              }
              className="field field-sm w-24 tabular-nums"
            />
            <input
              aria-label={`${x.name} range maximum`}
              type="number"
              step="any"
              value={edit[x.name]?.hi ?? x.hi}
              onChange={(e) =>
                setEdit({
                  ...edit,
                  [x.name]: { ...edit[x.name], hi: +e.target.value },
                })
              }
              className="field field-sm w-24 tabular-nums"
            />
          </div>
        ))}
        {rangeErr && (
          <p role="alert" className="text-xs text-error">
            {rangeErr}
          </p>
        )}
        <button
          disabled={!Object.keys(edit).length}
          onClick={async () => {
            const next = a.signals.map((x) => ({ ...x, ...edit[x.name] }));
            if (next.some((x) => x.lo >= x.hi))
              return setRangeErr(
                "Each minimum must be lower than its maximum.",
              );
            setRangeErr("");
            await ws.updateSignals(a.id, next);
            setEdit({});
          }}
          className={`${btn("primary")} mt-3`}
        >
          Save ranges
        </button>
      </section>
      <section className="card p-5">
        <h2 className="mb-2 text-md font-medium">Maintenance</h2>
        {recs.length ? (
          <ul className="divide-y divide-border text-sm">
            {recs.map((m) => (
              <li
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span>
                  {m.title}{" "}
                  <span className="text-xs text-text-muted">
                    · {when(m.at)}
                    {m.priority ? ` · ${m.priority} priority` : ""}
                    {m.assignee && m.assignee !== "Unassigned"
                      ? ` · ${m.assignee}`
                      : ""}
                  </span>
                </span>
                <Select
                  aria-label={`Status of ${m.title}`}
                  variant="compact"
                  value={m.status}
                  onChange={(v) => ws.setMaintenanceStatus(m.id, v)}
                  options={toOptions(MAINT_STATUSES)}
                  className={selCls}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-text-secondary">
            No maintenance recorded for this asset.
          </p>
        )}
        {recs.some((m) => m.status === "Completed") && (
          <p className="mt-2 text-xs text-text-muted">
            Monitoring has resumed. The next readings will show whether behavior
            has returned to its expected pattern.
          </p>
        )}
      </section>
      <OrgWorkOrderModal
        open={wo}
        onClose={() => setWo(false)}
        assetId={a.id}
        issue="Inspection recommended from readings"
      />
    </>
  );
}
