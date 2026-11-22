import { useState } from "react";
import { Link } from "react-router-dom";
import AnimatedIcon from "../components/AnimatedIcon";
import { ArrowRightIcon } from "../components/animatedIcons";
import { btn, Card, EmptyState, PageHeader, Mono } from "../components/ui";
import MetricCard from "../components/MetricCard";
import {
  ChangeList,
  HealthLabel,
  RecBadge,
  ScoreChip,
  SignalStats,
  SystemMap,
} from "../components/insight";
import { HEALTH_RANK } from "../analysis/insights";
import { useInsights } from "../app/insights";
import { dueState, useWorkspace } from "../app/workspace";
import { sameDay, stamp, when } from "../utils/time";
import { Btn } from "./org";
import { OnboardingFlow } from "./onboarding";
import { useOnboarding } from "../app/setupProgress";
import type { Condition } from "../types";

const STATUS_TONE = {
  success: { text: "text-success", dot: "bg-success-solid" },
  warning: { text: "text-warning", dot: "bg-warning-solid" },
  error: { text: "text-error", dot: "bg-error" },
  neutral: { text: "text-text-secondary", dot: "bg-text-disabled" },
} as const;
const ATTN_PAGE = 3;
/** Systems listed in Facility status before "Show more". */
const SYSTEMS_SHOWN = 6;
const EVENTS_SHOWN = 8;

export function OrgOverview() {
  const ws = useWorkspace(),
    ins = useInsights(),
    ob = useOnboarding(),
    [showAll, setShowAll] = useState(false),
    [showAllSys, setShowAllSys] = useState(false);
  // First run: the whole setup journey happens here, on Overview, until the user finishes it.
  if (ob.active) return <OnboardingFlow />;
  if (!ws.org) return null;
  if (!ws.assets.length)
    return (
      <div className="mx-auto max-w-xl pt-8 text-center">
        <h1 className="text-lg font-medium">Your workspace is ready</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-text-secondary">
          Add your equipment and Sentry will help you determine what should be
          monitored and when readings are due.
        </p>
        <dl className="card my-6 grid grid-cols-2 gap-4 p-4 text-xs sm:grid-cols-4">
          {["Assets", "Investigations", "Readings due", "Maintenance"].map(
            (k) => (
              <div key={k}>
                <dd className="text-md font-medium tabular-nums text-text">
                  0
                </dd>
                <dt className="text-text-secondary">{k}</dt>
              </div>
            ),
          )}
        </dl>
        <Btn to="/assets/new">Add first asset</Btn>
      </div>
    );
  const now = Date.now();
  const rows = ws.assets.map((a) => ({
    a,
    an: ws.analyses[a.id],
    d: dueState(a, ws.analyses[a.id]),
  }));
  const due = rows.filter(
    (r) => r.d.state === "Due today" || r.d.state === "Overdue",
  );
  const cnt = (...c: Condition[]) =>
    rows.filter((r) => r.an && c.includes(r.an.status)).length;
  const back = rows.filter(
    (r) =>
      r.an?.status === "Normal" &&
      (ws.maintenance.some(
        (m) => m.assetId === r.a.id && m.status === "Completed",
      ) ||
        ws.investigations.some((i) => i.assetId === r.a.id)),
  );
  const Stat = ({ v, l }: { v: number; l: string }) => (
    <MetricCard label={l} value={v} />
  );
  const { attention, status, systems } = ins,
    st = STATUS_TONE[status.tone],
    attn = showAll ? attention : attention.slice(0, ATTN_PAGE),
    today = ins.events.filter((e) => sameDay(e.at, now)),
    recent = today.length ? today : ins.events.slice(0, 3),
    byStatus = [...systems].sort(
      (a, b) =>
        HEALTH_RANK[b.health] - HEALTH_RANK[a.health] ||
        a.name.localeCompare(b.name),
    );
  return (
    <>
      <PageHeader
        title="Facility Overview"
        meta={
          <>
            <span className="min-w-0">
              <span className="font-medium text-text-label">{ws.org.name}</span>
              {ws.org.location && (
                <span className="text-text-muted"> · {ws.org.location}</span>
              )}
            </span>
            <span>
              {ins.lastUpdated
                ? `Last updated ${stamp(ins.lastUpdated, now)}`
                : "No readings recorded yet"}
            </span>
            <span
              className={`flex items-center gap-1.5 ${st.text}`}
              title={status.detail}
            >
              <span className={`size-[7px] rounded-full ${st.dot}`} />
              {status.label}
            </span>
          </>
        }
      />
      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat
          v={rows.length}
          l={rows.length === 1 ? "Asset configured" : "Assets monitored"}
        />
        <Stat v={due.length} l="Readings due" />
        <Stat v={cnt("Investigation recommended")} l="Investigation" />
        <Stat v={cnt("Maintenance recommended")} l="Maintenance recommended" />
        <Stat v={cnt("High risk", "Critical")} l="High risk / critical" />
      </div>
      {!ws.readings.length && (
        <div className="mb-6 card p-5">
          <div className="font-medium">Monitoring setup complete</div>
          {rows.map((r) => (
            <div key={r.a.id} className="mt-1 text-sm">
              <Mono>
                <b>{r.a.id}</b>
              </Mono>{" "}
              {r.a.name} · next reading:{" "}
              {r.d.state === "Due today" ? "due now" : when(r.d.at)}{" "}
              <Link
                className="ml-2 underline underline-offset-2"
                to={`/readings/${r.a.id}`}
              >
                Enter reading
              </Link>
            </div>
          ))}
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {attention.length > 0 ? (
          <Card
            title="Requires attention"
            titleId="attn"
            sub="Equipment behavior requiring engineering review, ranked by priority."
            className="self-start overflow-hidden"
            bodyClassName="p-0"
          >
            <ul id="attention-assets" className="divide-y divide-border">
              {attn.map((i, n) => (
                <li
                  key={i.asset.id}
                  className="grid gap-x-4 gap-y-2 px-4 py-4 md:grid-cols-[minmax(0,1fr)_auto]"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Mono>
                        <span className="font-semibold text-text">
                          {i.asset.id}
                        </span>
                      </Mono>
                      <span className="text-text-secondary">
                        {i.asset.name}
                      </span>
                      <ScoreChip rank={n + 1} score={i.score} />
                    </div>
                    <div className="mt-2">
                      <RecBadge i={i} />
                    </div>
                    <p className="mt-3 max-w-prose text-sm text-text-label">
                      {i.summary}
                    </p>
                    <SignalStats i={i} now={now} className="mt-3 gap-x-6" />
                  </div>
                  <Link
                    to={`/assets/${i.asset.id}`}
                    aria-label={`Review ${i.asset.id}`}
                    className={`${btn("outline", "sm")} self-start`}
                  >
                    Review <AnimatedIcon icon={ArrowRightIcon} />
                  </Link>
                </li>
              ))}
            </ul>
            {attention.length > ATTN_PAGE && (
              <div className="border-t border-border px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => setShowAll(!showAll)}
                  aria-expanded={showAll}
                  aria-controls="attention-assets"
                  className={btn("ghost", "sm")}
                >
                  {showAll ? "Show less" : "Show more"}
                </button>
              </div>
            )}
          </Card>
        ) : (
          <EmptyState art="attention" title="Nothing requires attention">
            {ws.readings.length
              ? "All analyzed assets are operating within their expected patterns."
              : "Assets appear here, ranked by review priority, once readings show behavior that differs from the expected pattern."}
          </EmptyState>
        )}
        <div className="grid content-start items-start gap-6 md:grid-cols-2 lg:grid-cols-1">
          <Card title="What changed today" titleId="chg">
            {recent.length ? (
              <>
                {!today.length && (
                  <p className="mb-3 text-sm text-text-secondary">
                    Nothing new today. Most recent changes:
                  </p>
                )}
                <ChangeList
                  events={recent.slice(0, EVENTS_SHOWN)}
                  now={now}
                  dated={!today.length}
                />
                {recent.length > EVENTS_SHOWN && (
                  <p className="mt-3 text-xs text-text-muted">
                    +{recent.length - EVENTS_SHOWN} more today. See Alerts and
                    Investigations for the full record.
                  </p>
                )}
              </>
            ) : (
              <EmptyState
                bare
                size="sm"
                art="changes"
                title="No changes yet"
                className="px-0 py-2"
              >
                Readings, investigations and maintenance activity appear here as
                they happen.
              </EmptyState>
            )}
          </Card>
          <Card
            title="Facility status"
            titleId="fs"
            className="overflow-hidden"
            bodyClassName="p-0"
          >
            <ul
              id="facility-systems"
              className="divide-y divide-border text-sm"
            >
              {(showAllSys ? byStatus : byStatus.slice(0, SYSTEMS_SHOWN)).map(
                (s) => (
                  <li key={s.name}>
                    <Link
                      to={`/assets?system=${encodeURIComponent(s.name)}`}
                      className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-bg-subtle focus-visible:outline-offset-[-2px]"
                    >
                      <span className="min-w-0 break-words text-text-label">
                        {s.name}
                      </span>
                      <HealthLabel health={s.health} />
                    </Link>
                  </li>
                ),
              )}
            </ul>
            {byStatus.length > SYSTEMS_SHOWN && (
              <div className="border-t border-border px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => setShowAllSys(!showAllSys)}
                  aria-expanded={showAllSys}
                  aria-controls="facility-systems"
                  className={btn("ghost", "sm")}
                >
                  {showAllSys ? "Show less" : "Show more"}
                </button>
              </div>
            )}
          </Card>
        </div>
      </div>
      {/* {back.length > 0 && (
        <section className="mt-8">
          <h2 className="text-md font-medium">Returned to normal</h2>
          <ul className="mt-2 card divide-y divide-border overflow-hidden text-sm">
            {back.map(({ a }) => (
              <li key={a.id} className="px-4 py-2">
                <Mono>
                  <b>{a.id}</b>
                </Mono>{" "}
                {a.name} — latest readings are within expected ranges.
              </li>
            ))}
          </ul>
        </section>
      )} */}
      <section className="mt-8" aria-labelledby="sv">
        <h2 id="sv" className="text-md font-medium text-text">
          Monitored assets by system
        </h2>
        <p className="mb-5 text-sm text-text-secondary">
          Grouped from your asset records. Select an asset to open its detail.
        </p>
        <SystemMap systems={systems} />
      </section>
    </>
  );
}
