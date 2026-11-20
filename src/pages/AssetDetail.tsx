import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import AnimatedIcon from "../components/AnimatedIcon";
import { ArrowLeftIcon } from "../components/animatedIcons";
import {
  Alert,
  btn,
  Card,
  compactCls,
  PageHeader,
  segCls,
  segTrackCls,
  StatusBadge,
  tdCls,
  Mono,
} from "../components/ui";
import Select, { toOptions } from "../components/Select";
import TelemetryChart, { ChartLegend } from "../components/TelemetryChart";
import { assets } from "../data/assets";
import { eventsFor, fmtDate } from "../data/maintenance";
import { SIGNALS, type SignalName } from "../data/telemetry";
import { useStore } from "../app/store";
import type { Asset } from "../types";

const names = Object.keys(SIGNALS) as SignalName[];
const ranges = [7, 14, 30, 90];
const sig = (a: Asset, n: string) => a.signals.find((s) => s.name === n);
const arrow = (t?: string) =>
  t === "increasing"
    ? "↑ Increasing"
    : t === "decreasing"
      ? "↓ Decreasing"
      : "→ Stable";
const lowConf = (a: Asset) =>
  a.signals.some((s) => s.state === "Low confidence");

const Section = ({
  title,
  children,
  sub,
}: {
  title: string;
  sub?: string;
  children: React.ReactNode;
}) => <Card title={title} sub={sub}>{children}</Card>;

export default function AssetDetail() {
  const { assetId } = useParams();
  const nav = useNavigate(),
    { investigations, open } = useStore();

  const a = assets.find((x) => x.id === assetId);

  const [signal, setSignal] = useState<SignalName>(
    () =>
      (a && names.includes(a.primarySignal as SignalName)
        ? a.primarySignal
        : "Vibration") as SignalName,
  );

  const [days, setDays] = useState(14);

  const peers = a
    ? assets
        .filter(
          (x) => x.type === a.type && x.system === a.system && x.id !== a.id,
        )
        .sort(
          (p, q) =>
            Number(!!p.background) - Number(!!q.background) ||
            p.id.localeCompare(q.id),
        )
        .slice(0, 8)
    : [];

  const [peerId, setPeerId] = useState("");

  if (!a)
    return (
      <div className="mx-auto w-full max-w-5xl">
        <PageHeader title="Asset not found" />
        <p className="text-sm text-text-secondary">
          No monitored asset matches “{assetId}”.{" "}
          <Link to="/assets" className="underline underline-offset-2">
            Browse the Asset Explorer
          </Link>
          .
        </p>
      </div>
    );

  const peer = peers.find((p) => p.id === peerId) ?? peers[0];

  const primary = a.signals[0],
    events = eventsFor(a.id);

  const changes = a.startedDaysAgo
    ? [
        {
          w: `${a.startedDaysAgo} days ago`,
          t: `${a.primarySignal} began increasing`,
        },
        {
          w: `${Math.round(a.startedDaysAgo * 0.6)} days ago`,
          t: "Signal crossed expected operating range",
        },
        ...(sig(a, "Motor current")?.trend === "increasing"
          ? [{ w: "4 days ago", t: "Motor current began increasing" }]
          : []),
        {
          w: "Today",
          t:
            a.status === "critical"
              ? "Review recommended"
              : "Investigation recommended",
        },
      ]
    : [];

  const q = lowConf(a);

  return (
    <div className="mx-auto w-full max-w-5xl">
      <Link
        to="/assets"
        className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-text"
      >
        <AnimatedIcon icon={ArrowLeftIcon} className="size-icon" />
        {a.system}
      </Link>

      <PageHeader title={`${a.type} ${a.id}`} meta={<span>{a.name}</span>}>
        <StatusBadge
          status={a.status}
          label={
            a.status === "normal"
              ? "Within expected pattern"
              : a.status === "critical"
                ? "Review recommended"
                : "Investigation recommended"
          }
        />
      </PageHeader>

      <p className="-mt-2 mb-4 max-w-prose text-sm text-text-label">
        {a.summary ??
          "Behavior is consistent with its historical operating pattern."}
      </p>

      {a.status !== "normal" && (
        <button
          onClick={() => {
            open(a.id, `${a.primarySignal} deviation`);
            nav(`/investigations/${a.id}`);
          }}
          className={`${btn("primary")} mb-5`}
        >
          {investigations.some((i) => i.assetId === a.id)
            ? "Open investigation"
            : "Start investigation"}
        </button>
      )}

      <dl className="card mb-6 grid grid-cols-2 gap-x-6 gap-y-3 p-4 md:grid-cols-4">
        {[
          ["Asset ID", a.id],
          ["System", a.system],
          ["Location", a.location],
          ["Last maintenance", a.lastMaintenance],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-text-muted">{k}</dt>
            <dd className="text-sm font-medium text-text">{v}</dd>
          </div>
        ))}
      </dl>

      {q && (
        <Alert
          tone="warning"
          role="alert"
          title="Low sensor confidence"
          className="mb-4"
        >
          Recent vibration readings contain gaps. Review sensor health before
          drawing conclusions.
        </Alert>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {names.map((n) => {
          const s = sig(a, n),
            active = n === signal;

          return (
            <button
              key={n}
              aria-pressed={active}
              onClick={() => setSignal(n)}
              className={`rounded-2xl border bg-bg p-4 text-left transition-colors ${
                active
                  ? "border-primary shadow-[inset_0_0_0_1px_var(--color-primary)]"
                  : "border-border hover:border-border-strong hover:bg-bg-subtle"
              }`}
            >
              <div className="text-xs text-text-muted">{n}</div>
              <div className="mt-1 text-sm font-medium text-text">
                {s?.state ?? "Normal"}
              </div>
              <div
                className={`text-xs ${
                  s?.trend === "increasing"
                    ? "font-medium text-warning"
                    : "text-text-muted"
                }`}
              >
                {arrow(s?.trend)}
              </div>
            </button>
          );
        })}
      </div>

      <Card
        title={`${signal} · telemetry`}
        sub="Observed values against baseline and expected operating range."
        actions={
          <div role="group" aria-label="Time range" className={segTrackCls}>
            {ranges.map((r) => (
              <button
                key={r}
                aria-pressed={days === r}
                onClick={() => setDays(r)}
                className={segCls(days === r)}
              >
                {r}D
              </button>
            ))}
          </div>
        }
      >
        <div className="mb-3">
          <ChartLegend />
        </div>
        <TelemetryChart assetId={a.id} signal={signal} days={days} />
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Section title="What changed?">
          {changes.length ? (
            <ol className="space-y-4 border-l border-border pl-4">
              {changes.map((c, i) => (
                <li key={c.w} className="relative">
                  <span
                    className={`absolute -left-[21px] top-1 size-2 rounded-full ${
                      i === changes.length - 1
                        ? "bg-warning-solid ring-4 ring-warning-solid/25"
                        : "bg-text-muted ring-4 ring-bg"
                    }`}
                  />
                  <div className="text-xs text-text-muted">{c.w}</div>
                  <div
                    className={`text-sm ${
                      i === changes.length - 1
                        ? "font-semibold text-text"
                        : "text-text-label"
                    }`}
                  >
                    {c.t}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-text-secondary">
              No deviations from the expected operating pattern in the last 14
              days.
            </p>
          )}
        </Section>

        <Section
          title="Why this matters"
          sub="Observed evidence, kept separate from interpretation."
        >
          <dl className="grid grid-cols-[130px_1fr] gap-y-3 text-sm">
            <dt className="text-text-secondary">Primary signal</dt>
            <dd>{primary?.name}</dd>

            <dt className="text-text-secondary">Change</dt>
            <dd className="tabular-nums">
              {primary?.change ? `+${primary.change}%` : "None observed"}
            </dd>

            <dt className="text-text-secondary">Duration</dt>
            <dd className="tabular-nums">
              {a.startedDaysAgo ? `${a.startedDaysAgo} days` : "—"}
            </dd>

            <dt className="text-text-secondary">Historical comparison</dt>
            <dd>
              {a.status === "normal"
                ? "Within typical operating pattern"
                : "Outside typical operating pattern"}
            </dd>

            <dt className="text-text-secondary">Supporting signal</dt>
            <dd>
              {a.signals
                .slice(1)
                .filter((s) => s.change)
                .map((s) => `${s.name} +${s.change}%`)
                .join(", ") || "None"}
            </dd>

            <dt className="text-text-secondary">Recent event</dt>
            <dd>
              {events[events.length - 1]
                ? `${
                    events.find((e) => e.title.includes("Bearing"))?.title ??
                    events[events.length - 1].title
                  } ${a.lastMaintenance}`
                : "—"}
            </dd>
          </dl>

          {a.status !== "normal" && (
            <p className="mt-4 rounded-xl bg-fill p-3 text-xs text-text-secondary">
              <b className="text-text">Interpretation:</b> behavior differs from
              historical operating conditions and warrants inspection. This is
              not a failure determination.
            </p>
          )}
        </Section>

        <Section
          title="Related signals"
          sub="Is the deviation isolated or systemic?"
        >
          <ul className="divide-y divide-border text-sm">
            {[...names, "Flow" as const].map((n) => {
              const s = sig(a, n);

              return (
                <li
                  key={n}
                  className="flex justify-between py-2 first:pt-0 last:pb-0"
                >
                  <span>{n}</span>
                  <span
                    className={`tabular-nums ${
                      s?.change
                        ? "font-medium text-warning"
                        : "text-text-muted"
                    }`}
                  >
                    {s?.change ? `↑ ${s.change}%` : "→ Normal"}
                  </span>
                </li>
              );
            })}
          </ul>
        </Section>

        <Section title="Signal quality">
          <dl className="grid grid-cols-[130px_1fr] gap-y-3 text-sm">
            <dt className="text-text-secondary">Signal quality</dt>
            <dd className="flex items-center gap-1.5">
              <span
                className={`size-[7px] rounded-full ${
                  q ? "bg-warning-solid" : "bg-success-solid"
                }`}
              />
              {q ? "Low" : "High"}
            </dd>

            <dt className="text-text-secondary">Data completeness</dt>
            <dd className="tabular-nums">{q ? "91.4%" : "99.8%"}</dd>

            <dt className="text-text-secondary">Last calibration</dt>
            <dd>{q ? "212 days ago" : "38 days ago"}</dd>
          </dl>
        </Section>

        <Section title="Maintenance history">
          <ol className="divide-y divide-border">
            {[...events].reverse().map((e) => (
              <li
                key={e.id}
                className="grid grid-cols-[56px_1fr] gap-2 py-3 text-sm first:pt-0 last:pb-0"
              >
                <span className="text-xs font-medium uppercase tabular-nums text-text-muted">
                  {fmtDate(e.t)}
                </span>
                <div>
                  <div className="font-medium text-text">{e.title}</div>
                  <div className="text-xs text-text-muted">
                    {e.description} — {e.team}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </Section>

        <Section title="Compare similar assets">
          {peer ? (
            <>
              <label className="mb-3 flex items-center gap-2 text-sm font-medium text-text-label">
                Compare with{" "}
                <Select
                  variant="compact"
                  value={peer.id}
                  onChange={setPeerId}
                  options={toOptions(peers.map((p) => p.id))}
                  className="w-auto"
                />
              </label>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-text-muted">
                    <tr>
                      <th scope="col" />
                      <th
                        scope="col"
                        className="py-1 font-semibold tabular-nums"
                      >
                        {peer.id}
                      </th>
                      <th
                        scope="col"
                        className="py-1 font-semibold tabular-nums text-text"
                      >
                        {a.id}
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-border">
                    {names.map((n) => (
                      <tr key={n}>
                        <th
                          scope="row"
                          className="py-2 pr-3 font-normal text-text-secondary"
                        >
                          {n}
                        </th>

                        {[peer, a].map((x) => {
                          const s = sig(x, n);

                          return (
                            <td
                              key={x.id}
                              className={`py-2 pr-3 ${
                                s?.change ? "font-medium text-warning" : ""
                              }`}
                            >
                              {s?.change
                                ? `${s.state} (↑ ${s.change}%)`
                                : (s?.state ?? "Normal")}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="text-sm text-text-secondary">
              No similar assets are monitored for comparison.
            </p>
          )}
        </Section>
      </div>
    </div>
  );
}