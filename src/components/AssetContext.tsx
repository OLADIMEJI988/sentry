import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Badge, Card, type Tone } from "./ui";
import Select, { toOptions } from "./Select";
import { HealthDot } from "./insight";
import {
  agoLabel,
  comparisonPeers,
  plural,
  sharedSignals,
  signalStat,
  whyItMatters,
  type AssetInsight,
  type Insights,
  type SignalInsight,
} from "../analysis/insights";
import type { MaintenanceRecord, MaintStatus } from "../types";
import { dayLabel, stamp } from "../utils/time";

const arrow = (t: SignalInsight["trend"]) =>
  t === "increasing"
    ? "↑ Increasing"
    : t === "decreasing"
      ? "↓ Decreasing"
      : t === "stable"
        ? "→ Stable"
        : "Trend needs 3 readings";
const val = (s: SignalInsight) =>
  s.latest === undefined
    ? "—"
    : `${Math.abs(s.latest) >= 100 ? Math.round(s.latest) : Math.round(s.latest * 100) / 100}${s.unit ? ` ${s.unit}` : ""}`;
const maintTone = (s: MaintStatus): Tone =>
  s === "Completed"
    ? "success"
    : s === "In progress"
      ? "warning"
      : s === "Required"
        ? "error"
        : "info";
const QUALITY_DOT = {
  High: "normal",
  Moderate: "monitor",
  Low: "investigate",
  Insufficient: "unknown",
} as const;

/** Summary facts strip: identity, location and last completed work, taken from the asset record. */
export function AssetFacts({
  i,
  maintenance,
  now,
}: {
  i: AssetInsight;
  maintenance: MaintenanceRecord[];
  now: number;
}) {
  const a = i.asset,
    last = maintenance
      .filter((m) => m.assetId === a.id && m.status === "Completed")
      .sort((x, y) => y.at - x.at)[0];
  const facts: [string, string][] = [
    ["Asset ID", a.id],
    ["System", i.system],
    ["Location", a.location || "—"],
    ["Last maintenance", last ? agoLabel(last.at, now) : "None recorded"],
  ];
  for (const [k, v] of [
    ["Manufacturer", a.manufacturer],
    ["Model", a.model],
    ["Serial", a.serial],
  ] as const)
    if (v) facts.push([k, v]);
  return (
    <dl className="card mb-9 grid grid-cols-2 gap-x-6 gap-y-3 p-4 md:grid-cols-4">
      {facts.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-text-muted">{k}</dt>
          <dd className="truncate text-sm font-medium text-text" title={v}>
            {v}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Low-confidence notice, shown only when the readings themselves give a reason (gaps, stale, short history). */
export function ConfidenceNotice({ i }: { i: AssetInsight }) {
  if (i.quality.level !== "Low") return null;
  return (
    <Alert
      tone="warning"
      role="status"
      title="Low sensor confidence"
      className="mb-8"
    >
      {i.quality.reasons.join(" ")} Review sensor health before drawing
      conclusions.
    </Alert>
  );
}

/** "Latest signals": the most recent value and condition of each configured signal. Selecting one charts it in Readings. */
export function LatestSignals({
  i,
  active,
  onPick,
}: {
  i: AssetInsight;
  active: string;
  onPick: (name: string) => void;
}) {
  return (
    <section className="mb-8" aria-labelledby="ls">
      <h2 id="ls" className="text-md font-medium text-text">
        Latest signals
      </h2>
      <p className="mb-3 text-sm text-text-secondary">
        Most recent reading for each signal. Select one to chart it under
        Readings.
      </p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {i.signals.map((s) => {
          const st = signalStat(s),
            on = s.name === active;
          return (
            <button
              key={s.name}
              aria-pressed={on}
              onClick={() => onPick(s.name)}
              className={`rounded-2xl border bg-bg p-4 text-left transition-colors ${on ? "border-primary shadow-[inset_0_0_0_1px_var(--color-primary)]" : "border-border hover:border-border-strong hover:bg-bg-subtle"}`}
            >
              <div className="text-xs text-text-muted">{s.name}</div>
              <div className="mt-1 text-sm font-medium tabular-nums text-text">
                {val(s)}
              </div>
              <div
                className={`text-xs ${st.tone === "error" ? "font-medium text-error" : st.tone === "warning" ? "font-medium text-warning" : "text-text-muted"}`}
              >
                {s.count
                  ? `${s.state === st.text ? st.text : `${s.state} · ${st.text}`}`
                  : "No readings yet"}
              </div>
              <div className="text-xs text-text-muted">
                {s.count ? arrow(s.trend) : ""}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** "What's changed": observed changes in time order, ending with the current assessment. */
function Changes({ i, ins }: { i: AssetInsight; ins: Insights }) {
  if (!i.readingCount)
    return (
      <p className="text-sm text-text-secondary">
        No readings yet. Changes appear here once readings are recorded.
      </p>
    );
  const evs = ins.events
    .filter((e) => e.assetId === i.asset.id)
    .slice(0, 6)
    .map((e) => ({ id: e.id, at: e.at, text: e.text }));
  const p = i.primary;
  // Describe a baseline direction only if there is one and it does not contradict a range breach.
  const moved = p?.shift ? (p.shift > 0 ? "above" : "below") : undefined;
  if (
    i.startedAt !== undefined &&
    p?.deviating &&
    !evs.some(
      (e) => Math.abs(e.at - i.startedAt!) < 1000 && e.text.startsWith(p.name),
    )
  )
    evs.push({
      id: "start",
      at: i.startedAt,
      text:
        p.outside && p.outside !== moved
          ? `${p.name} was ${p.outside} its expected range from this point.`
          : `${p.name} began ${moved === "above" ? "increasing" : "decreasing"} relative to its baseline.`,
    });
  evs.sort((a, b) => a.at - b.at);
  const shown = evs.slice(-6),
    now = i.analysis && i.analysis.status !== "Normal" ? i.analysis.status : "";
  if (!shown.length && !now)
    return (
      <p className="text-sm text-text-secondary">
        No deviations from the expected operating pattern in the readings
        recorded.
      </p>
    );
  return (
    <ol className="space-y-5 border-l border-border pl-4">
      {shown.map((e) => (
        <li key={e.id} className="relative">
          <span className="absolute -left-[21px] top-1 size-2 rounded-full bg-text-muted ring-4 ring-bg" />
          <div className="text-xs text-text-muted">{stamp(e.at)}</div>
          <div className="text-sm text-text-label">{e.text}</div>
        </li>
      ))}
      {now && (
        <li className="relative">
          <span className="absolute -left-[21px] top-1 size-2 rounded-full bg-warning-solid ring-4 ring-warning-solid/25" />
          <div className="text-xs text-text-muted">Latest assessment</div>
          <div className="text-sm font-semibold text-text">{now}</div>
        </li>
      )}
    </ol>
  );
}

function Quality({ i }: { i: AssetInsight }) {
  const q = i.quality,
    last = i.latestAt;
  const rows: [string, React.ReactNode][] = [
    [
      "Signal quality",
      <span key="q" className="flex items-center gap-1.5">
        <HealthDot health={QUALITY_DOT[q.level]} />
        {q.level === "Insufficient" ? "Not enough data to rate" : q.level}
      </span>,
    ],
    [
      "Data completeness",
      q.coverage === null ? (
        "—"
      ) : (
        <span className="tabular-nums">
          {(q.coverage * 100).toFixed(q.coverage === 1 ? 0 : 1)}% of expected
          values in the last {Math.min(10, q.readingCount)} readings
        </span>
      ),
    ],
    [
      "Last reading",
      last ? (
        <span key="l">
          {stamp(last)}
          {q.staleDays ? (
            <span className="text-warning">
              {" "}
              · {plural(q.staleDays, "day")} past schedule
            </span>
          ) : q.staleDays === 0 ? (
            " · on schedule"
          ) : (
            ""
          )}
        </span>
      ) : (
        "None yet"
      ),
    ],
    ["History", `${plural(q.readingCount, "reading")} · ${q.sufficiency}`],
  ];
  return (
    <>
      <dl className="grid grid-cols-[130px_1fr] gap-y-5 text-sm">
        {rows.map(([k, v]) => (
          <Fragment key={k}>
            <dt className="text-text-secondary">{k}</dt>
            <dd>{v}</dd>
          </Fragment>
        ))}
      </dl>
      {q.reasons.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-text-secondary">
          {q.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-text-muted">
        Quality is judged from missing values, reading schedule and history
        length. Calibration dates are not recorded in Sentry yet.
      </p>
    </>
  );
}

function Why({
  i,
  maintenance,
}: {
  i: AssetInsight;
  maintenance: MaintenanceRecord[];
}) {
  const w = whyItMatters(i, maintenance);
  if (!w.rows.length)
    return <p className="text-sm text-text-secondary">{w.nextStep}</p>;
  return (
    <>
      <dl className="grid grid-cols-[160px_1fr] gap-y-5 text-sm">
        {w.rows.map(([k, v]) => (
          <Fragment key={k}>
            <dt className="text-text-secondary">{k}</dt>
            <dd className="tabular-nums">{v}</dd>
          </Fragment>
        ))}
      </dl>
      {w.significance && (
        <p className="mt-5 text-sm text-text-label">{w.significance}</p>
      )}
      {w.interpretation && (
        <p className="mt-4 rounded-xl bg-fill p-3 text-xs text-text-secondary">
          <b className="text-text">Interpretation:</b> {w.interpretation}
        </p>
      )}
      <p className="mt-4 text-sm">
        <b>Consider next:</b> {w.nextStep}
      </p>
    </>
  );
}

function History({
  id,
  maintenance,
}: {
  id: string;
  maintenance: MaintenanceRecord[];
}) {
  const recs = maintenance
    .filter((m) => m.assetId === id)
    .sort((a, b) => b.at - a.at);
  if (!recs.length)
    return (
      <p className="text-sm text-text-secondary">
        No maintenance has been recorded for this asset.
      </p>
    );
  return (
    <ol className="divide-y divide-border">
      {recs.map((m) => (
        <li
          key={m.id}
          className="grid grid-cols-[56px_1fr] gap-2 py-3 text-sm first:pt-0 last:pb-0"
        >
          <span className="text-xs font-medium uppercase tabular-nums text-text-muted">
            {dayLabel(m.at)}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2 font-medium text-text">
              {m.title}
              <Badge tone={maintTone(m.status)}>{m.status}</Badge>
            </div>
            <div className="text-xs text-text-muted">
              {[
                m.description,
                m.priority && `${m.priority} priority`,
                m.assignee && m.assignee !== "Unassigned" ? m.assignee : "",
              ]
                .filter(Boolean)
                .join(" — ")}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Compare({ i, ins }: { i: AssetInsight; ins: Insights }) {
  const peers = comparisonPeers(i, ins.list),
    [peerId, setPeerId] = useState("");
  if (!i.readingCount)
    return (
      <p className="text-sm text-text-secondary">
        Record readings for {i.asset.id} to compare its signals with other
        assets.
      </p>
    );
  const peer = peers.find((p) => p.asset.id === peerId) ?? peers[0];
  if (!peer)
    return (
      <p className="text-sm text-text-secondary">
        No other asset has recorded readings for the same signals yet.
        Comparison needs the same signal on at least two assets.
      </p>
    );
  const names = sharedSignals(i, peer);
  const cell = (x: AssetInsight, n: string) => {
    const s = x.signals.find((t) => t.name === n)!,
      st = signalStat(s);
    return (
      <td
        key={x.asset.id}
        className={`py-2 pr-3 align-top ${s.deviating ? "font-medium text-warning" : ""}`}
      >
        <span className="tabular-nums">{val(s)}</span>
        <div className="text-xs font-normal text-text-muted">
          {s.state === st.text
            ? s.state
            : `${s.state} · ${st.dir === "up" ? "↑ " : st.dir === "down" ? "↓ " : ""}${st.text}`}
        </div>
      </td>
    );
  };
  return (
    <>
      <label className="mb-3 flex items-center gap-2 text-sm font-medium text-text-label">
        Compare with{" "}
        <Select
          variant="compact"
          value={peer.asset.id}
          onChange={setPeerId}
          options={toOptions(peers.map((p) => p.asset.id))}
          className="w-auto cursor-pointer"
        />
      </label>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-text-muted">
            <tr>
              <th scope="col" />
              <th scope="col" className="py-1 pr-3 font-semibold tabular-nums">
                <Link
                  to={`/assets/${peer.asset.id}`}
                  className="hover:underline"
                >
                  {peer.asset.id}
                </Link>
                <div className="font-normal">{peer.asset.name}</div>
              </th>
              <th
                scope="col"
                className="py-1 font-semibold tabular-nums text-text"
              >
                {i.asset.id}
                <div className="font-normal text-text-muted">
                  {i.asset.name}
                </div>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {names.map((n) => (
              <tr key={n}>
                <th
                  scope="row"
                  className="py-2 pr-3 align-top font-normal text-text-secondary"
                >
                  {n}
                </th>
                {cell(peer, n)}
                {cell(i, n)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-text-muted">
        {peer.asset.type === i.asset.type
          ? "Same equipment type"
          : `Different equipment type (${peer.asset.type} vs ${i.asset.type})`}
        ; only signals recorded on both assets are shown.
      </p>
    </>
  );
}

/** The explanatory block that sits above Readings on an asset page. */
export function AssetInsights({
  i,
  ins,
  maintenance,
}: {
  i: AssetInsight;
  ins: Insights;
  maintenance: MaintenanceRecord[];
}) {
  return (
    <div className="mb-8 grid gap-6 lg:grid-cols-2">
      <Card title="What's changed">
        <Changes i={i} ins={ins} />
      </Card>
      <Card
        title="Why it matters"
        sub="Observed evidence, kept separate from interpretation."
      >
        <Why i={i} maintenance={maintenance} />
      </Card>
      <Card title="Signal quality">
        <Quality i={i} />
      </Card>
      <Card
        title="Maintenance history"
        sub="Work recorded for this asset, newest first."
      >
        <History id={i.asset.id} maintenance={maintenance} />
      </Card>
      <Card
        title="Compare signal assets"
        sub="The same signals, side by side."
        className="lg:col-span-2"
      >
        <Compare i={i} ins={ins} />
      </Card>
    </div>
  );
}
