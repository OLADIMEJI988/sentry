import { Link } from "react-router-dom";
import { ArrowDown, ArrowRight, ArrowUp } from "lucide-react"; // static trend glyphs: data, not controls
import Tooltip from "./Tooltip";
import { Badge, Mono, type Tone } from "./ui";
import {
  HEALTH_LABEL,
  HEALTH_RANK,
  plural,
  signalStat,
  type AssetInsight,
  type ChangeEvt,
  type Health,
  type SystemInsight,
  type TrendDir,
} from "../analysis/insights";
import { clock, stamp } from "../utils/time";
import type { SuggestedChecks } from "../analysis/checks";

const dot: Record<Health, string> = {
  normal: "bg-success-solid",
  monitor: "bg-accent",
  investigate: "bg-warning-solid",
  critical: "bg-error",
  unknown: "bg-text-disabled",
};
const edge: Record<Health, string> = {
  normal: "border-border",
  monitor: "border-accent-step-4",
  investigate: "border-warning-solid",
  critical: "border-error",
  unknown: "border-border border-dashed",
};
const healthTone: Record<Health, Tone> = {
  normal: "success",
  monitor: "info",
  investigate: "warning",
  critical: "error",
  unknown: "neutral",
};
export const HealthDot = ({ health }: { health: Health }) => (
  <span
    aria-hidden
    className={`inline-block size-[7px] shrink-0 rounded-full ${dot[health]}`}
  />
);

/** Dot + word, the same pairing the demo's Facility status list uses. */
export const HealthLabel = ({
  health,
  label,
}: {
  health: Health;
  label?: string;
}) => (
  <span className="flex items-center gap-2 text-xs font-medium text-text-secondary">
    <HealthDot health={health} />
    {label ?? HEALTH_LABEL[health]}
  </span>
);

/** Recommendation badge with the demo's severity-based styling. */
export function RecBadge({ i }: { i: AssetInsight }) {
  const s = i.analysis?.status;
  if (!s || s === "Normal") return null;
  const label =
    s === "Critical" || s === "High risk" ? "Review recommended — priority" : s;
  return (
    <Badge tone={healthTone[i.health]} dot>
      {label}
    </Badge>
  );
}

/** Trend indicator: direction of the primary signal against its baseline, as in the demo's Assets table. */
export function TrendCell({ t }: { t: TrendDir }) {
  if (t === "increasing")
    return (
      <span className="flex items-center gap-1 font-medium text-warning">
        <ArrowUp className="size-icon" aria-hidden />
        Increasing
      </span>
    );
  if (t === "decreasing")
    return (
      <span className="flex items-center gap-1">
        <ArrowDown className="size-icon" aria-hidden />
        Decreasing
      </span>
    );
  if (t === "stable")
    return (
      <span className="flex items-center gap-1 text-text-secondary">
        <ArrowRight className="size-icon" aria-hidden />
        Stable
      </span>
    );
  return (
    <span
      className="text-xs text-text-muted"
      title="A trend needs at least 3 readings of the same signal."
    >
      Not enough data
    </span>
  );
}

export const SCORE_HELP =
  "Review order combines severity, rate of change, how long the deviation has lasted, the number of supporting signals, and sensor confidence. Higher scores are reviewed first.";
export const ScoreChip = ({ rank, score }: { rank: number; score: number }) => (
  <Tooltip text={SCORE_HELP}>
    <span
      tabIndex={0}
      className="cursor-help rounded-sm border border-border px-2 py-[3px] text-xs font-semibold tabular-nums text-text-secondary"
    >
      Rank {rank} · score {score.toFixed(2)}
    </span>
  </Tooltip>
);

/** Signals that actually have readings, most relevant first. Never lists a signal the asset has no data for. */
export function statSignals(i: AssetInsight, limit = 4) {
  const rank = (s: AssetInsight["signals"][number]) =>
    s === i.primary ? 0 : s.deviating ? 1 : 2;
  return i.signals
    .filter((s) => s.count > 0)
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, limit);
}
export function SignalStats({
  i,
  now,
  limit = 4,
  className = "mt-3 gap-x-6",
}: {
  i: AssetInsight;
  now: number;
  limit?: number;
  className?: string;
}) {
  const sigs = statSignals(i, limit);
  return (
    <dl className={`flex flex-wrap gap-y-1 text-xs ${className}`}>
      {sigs.map((s) => {
        const st = signalStat(s);
        return (
          <div key={s.name} className="flex gap-2">
            <dt className="text-text-muted">{s.name}</dt>
            <dd
              className={`font-semibold tabular-nums ${st.tone === "error" ? "text-error" : st.tone === "warning" ? "text-warning" : "text-text-label"}`}
            >
              {st.dir === "up" ? "↑ " : st.dir === "down" ? "↓ " : ""}
              {st.text}
            </dd>
          </div>
        );
      })}
      {i.startedAt !== undefined && (
        <div className="flex gap-2">
          <dt className="text-text-muted">Started</dt>
          <dd className="font-semibold tabular-nums text-text-label">
            {Math.floor((now - i.startedAt) / 864e5) <= 0
              ? "today"
              : plural(Math.floor((now - i.startedAt) / 864e5), "day") + " ago"}
          </dd>
        </div>
      )}
    </dl>
  );
}

/** Timeline entry list used by "What's changed today". Each row links to the affected asset. */
export function ChangeList({
  events,
  now,
  dated = false,
}: {
  events: ChangeEvt[];
  now: number;
  dated?: boolean;
}) {
  return (
    <ol className="space-y-3 border-l border-border pl-4">
      {events.map((e) => (
        <li key={e.id} className="relative">
          <span className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-text-muted ring-4 ring-bg" />
          <Link
            to={`/assets/${e.assetId}`}
            className="-mx-2 block rounded-md px-2 py-1 hover:bg-fill"
          >
            <div className="text-xs tabular-nums text-text-muted">
              {dated ? stamp(e.at, now) : clock(e.at)}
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
  );
}

const CHIP_CAP = 24;
/** Wrapper that carries the connector: a 1px line centred on the chip, running far past both sides (the row clips it). */
const LINE =
  "relative before:absolute before:left-[-100vw] before:top-1/2 before:z-0 before:h-px before:w-[200vw] before:bg-border";
/** "Monitored assets by system": one card per system found in the uploaded assets, with an asset count and per-asset status. */
export function SystemMap({ systems }: { systems: SystemInsight[] }) {
  return (
    <div className="grid gap-x-4 gap-y-5 md:grid-cols-2 xl:grid-cols-3">
      {systems.map((sys) => {
        const list = [...sys.assets].sort(
            (a, b) =>
              HEALTH_RANK[b.health] - HEALTH_RANK[a.health] ||
              a.asset.id.localeCompare(b.asset.id),
          ),
          shown = list.slice(0, CHIP_CAP),
          more = list.length - shown.length;
        return (
          <section key={sys.name} aria-label={sys.name} className="card p-4">
            <div className="mb-5 flex items-start justify-between gap-3">
              <h3
                className="min-w-0 truncate text-sm font-medium text-text-secondary"
                title={sys.name}
              >
                {sys.name}
              </h3>
              <Link
                to={`/assets?system=${encodeURIComponent(sys.name)}`}
                className="flex shrink-0 items-center gap-2 text-xs font-medium text-text-secondary hover:text-text"
              >
                <HealthDot health={sys.health} />
                <span className="tabular-nums">
                  {plural(sys.assets.length, "asset")}
                </span>
              </Link>
            </div>
            {/* Same hairline as the demo, but drawn per chip: each item extends a 1px line through its own row (clipped to the demo's 1rem inset),
                so every wrapped row is connected and nothing is positioned for a particular number of assets. */}
            <div className="relative isolate flex flex-wrap justify-center gap-x-5 gap-y-4 py-1 [clip-path:inset(0_1rem)]">
              {shown.map((i) => (
                <div key={i.asset.id} className={LINE}>
                  <Link
                    to={`/assets/${i.asset.id}`}
                    title={`${i.asset.id} · ${i.asset.name} — ${HEALTH_LABEL[i.health]}`}
                    className={`relative z-10 flex h-control-sm items-center gap-1.5 rounded-md border bg-bg px-2 text-xs font-medium tabular-nums text-text hover:bg-fill ${edge[i.health]}`}
                  >
                    [{i.asset.id}]<HealthDot health={i.health} />
                    <span className="sr-only">{HEALTH_LABEL[i.health]}</span>
                  </Link>
                </div>
              ))}
              {more > 0 && (
                <div className={LINE}>
                  <Link
                    to={`/assets?system=${encodeURIComponent(sys.name)}`}
                    className="relative z-10 flex h-control-sm items-center rounded-md border border-transparent bg-bg px-2 text-xs font-medium text-text-secondary underline-offset-2 hover:text-text hover:underline"
                  >
                    +{more} more
                  </Link>
                </div>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Suggested checks: each names what to inspect and, beneath it, the evidence that makes it relevant. */
export function ChecksList({ result }: { result: SuggestedChecks }) {
  return (
    <>
      <ul className="list-disc space-y-2 pl-5 text-sm">
        {result.checks.map((c) => (
          <li key={c.id}>
            <span className="font-medium text-text">{c.title}</span>
            <span className="block text-text-secondary">{c.why}</span>
          </li>
        ))}
      </ul>
      {result.caveat && (
        <p className="mt-3 text-xs text-text-muted">{result.caveat}</p>
      )}
    </>
  );
}
