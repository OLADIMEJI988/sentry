import { Link, useNavigate } from "react-router-dom";
import AnimatedIcon from "../components/AnimatedIcon";
import { ArrowRightIcon } from "../components/animatedIcons";
import {
  btn,
  Card,
  PageHeader,
  Stat,
  StatusBadge,
  StatusDot,
  Mono,
} from "../components/ui";
import SystemMap from "../components/SystemMap";
import Tooltip from "../components/Tooltip";
import {
  attentionAssets,
  priorityScore,
  facilitySummary as f,
  systems,
  todayEvents,
} from "../data/assets";
const StatCard = ({
  v,
  l,
  tone = "text-text",
  to,
}: {
  v: number;
  l: string;
  tone?: string;
  to?: string;
}) => {
  const body = <Stat value={v.toLocaleString()} label={l} tone={tone} />;
  return to ? (
    <Link
      to={to}
      className="card block p-4 transition-colors hover:bg-bg-subtle"
    >
      {body}
    </Link>
  ) : (
    <div className="card p-4">{body}</div>
  );
};
export default function Overview() {
  const nav = useNavigate();
  const items = attentionAssets();
  return (
    <>
      <PageHeader
        title="Facility Overview"
        meta={
          <>
            <span>Northfield Energy Complex</span>
            <span>Last updated 08:42</span>
            <span className="flex items-center gap-1.5 text-success">
              <span className="size-[7px] rounded-full bg-success-solid" />
              Operational
            </span>
          </>
        }
      />
      <div className="mb-10 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard v={f.monitored} l="Assets monitored" to="/assets" />
        <StatCard v={f.normal} l="Normal" to="/assets?status=normal" />
        <StatCard
          v={f.investigate}
          l="Investigation"
          tone="text-warning"
          to="/assets?status=investigate"
        />
        <StatCard
          v={f.critical}
          l="Critical"
          tone="text-error"
          to="/assets?status=critical"
        />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card
          title="Requires attention"
          titleId="attn"
          sub="Equipment behavior that may require engineering review."
          className="overflow-hidden"
          bodyClassName="p-0"
        >
          <ul className="divide-y divide-border">
            {items.map((a, i) => (
              <li key={a.id} className="grid gap-4 p-5 md:grid-cols-[1fr_auto]">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Mono>
                      <span className="font-semibold text-text">{a.id}</span>
                    </Mono>
                    <span className="text-text-secondary">{a.name}</span>
                    <Tooltip text="Review order combines severity, rate of change, how long the deviation has lasted, the number of supporting signals, and sensor confidence.">
                      <span
                        tabIndex={0}
                        className="cursor-help rounded-sm border border-border px-2 py-[3px] text-xs font-semibold tabular-nums text-text-secondary"
                      >
                        Rank {i + 1} · score {priorityScore(a)}
                      </span>
                    </Tooltip>
                  </div>
                  <div className="mt-2">
                    <StatusBadge
                      status={a.status}
                      label={
                        a.status === "critical"
                          ? "Review recommended — priority"
                          : "Investigation recommended"
                      }
                    />
                  </div>
                  <p className="mt-3 max-w-prose text-sm text-text-label">
                    {a.summary}
                  </p>
                  <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs">
                    {a.signals.map((s) => (
                      <div key={s.name} className="flex gap-2">
                        <dt className="text-text-muted">{s.name}</dt>
                        <dd className="font-semibold tabular-nums text-text-label">
                          {s.change
                            ? `${s.trend === "increasing" ? "↑" : "↓"} ${s.change}%`
                            : s.state}
                        </dd>
                      </div>
                    ))}
                    <div className="flex gap-2">
                      <dt className="text-text-muted">Started</dt>
                      <dd className="font-semibold tabular-nums text-text-label">
                        {a.startedDaysAgo}d ago
                      </dd>
                    </div>
                  </dl>
                </div>
                <button
                  onClick={() => nav(`/assets/${a.id}`)}
                  className={`${btn("outline")} self-start`}
                >
                  Investigate <AnimatedIcon icon={ArrowRightIcon} />
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <div className="space-y-6">
          <Card title="What changed today">
            <ol className="space-y-3 border-l border-border pl-4">
              {todayEvents.map((e) => (
                <li key={e.time} className="relative">
                  <span className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-text-muted ring-4 ring-bg" />
                  <Link
                    to={`/assets/${e.assetId}`}
                    className="-mx-2 block rounded-md px-2 py-1 hover:bg-fill"
                  >
                    <div className="text-xs tabular-nums text-text-muted">
                      {e.time}
                    </div>
                    <div className="text-sm text-text-label">
                      <Mono>
                        <b className="text-text">{e.assetId}</b>
                      </Mono>{" "}
                      {e.text}
                    </div>
                  </Link>
                </li>
              ))}
            </ol>
          </Card>
          <Card
            title="Facility status"
            className="overflow-hidden"
            bodyClassName="p-0"
          >
            <ul className="divide-y divide-border text-sm">
              {systems.map((s) => (
                <li key={s.name}>
                  <Link
                    to={`/assets?system=${encodeURIComponent(s.name)}`}
                    className="flex items-center justify-between px-5 py-3 hover:bg-bg-subtle focus-visible:outline-offset-[-2px]"
                  >
                    <span className="text-text-label">{s.name}</span>
                    <span className="flex items-center gap-2 text-xs font-medium text-text-secondary">
                      <StatusDot status={s.status} />
                      {s.status === "normal" ? "Stable" : "Investigate"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
      <section className="mt-8" aria-labelledby="sv">
        <h2 id="sv" className="text-md font-medium text-text">
          System view
        </h2>
        <p className="mb-3 text-sm text-text-secondary">
          Monitored assets by system. Select an asset to open its detail.
        </p>
        <SystemMap />
      </section>
    </>
  );
}
