import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Check } from "lucide-react";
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
  textAreaCls,
  segCls,
  segTrackCls,
  tabCls,
  tabListCls,
  tdCls,
  thCls,
  Mono,
} from "../components/ui";
import SegmentedTabs from "../components/SegmentedTabs";
import { Pager, usePagination } from "../components/Pagination";
import OrgWorkOrderModal from "../components/OrgWorkOrderModal";
import AnimatedIcon from "../components/AnimatedIcon";
import { ArrowLeftIcon, ChevronRightIcon } from "../components/animatedIcons";
import { ChecksList, SignalStats, statSignals } from "../components/insight";
import { contextFromInsight, suggestChecks } from "../analysis/checks";
import { comparisonPeers, signalStat } from "../analysis/insights";
import { useInsights } from "../app/insights";
import { Btn, Pill, when } from "./org";
import { invTone } from "./Investigations";
import { deriveAlerts, useWorkspace } from "../app/workspace";
import { INV_STATUSES, type InvStatus } from "../types";
const closed = (s: string) => s === "Resolved" || s === "Closed";
const Empty = ({
  t,
  d,
  art,
}: {
  t: string;
  d: string;
  art: "investigations" | "alerts";
}) => (
  <EmptyState art={art} title={t}>
    {d}
  </EmptyState>
);

export function OrgInvestigations() {
  const { investigations: inv } = useWorkspace(),
    ins = useInsights(),
    now = Date.now();
  const pg = usePagination(
    [...inv].sort(
      (a, b) =>
        Number(closed(a.status)) - Number(closed(b.status)) ||
        b.startedAt - a.startedAt,
    ),
  );
  return (
    <>
      <PageHeader
        title="Investigations"
        meta={<span>{inv.filter((i) => !closed(i.status)).length} active</span>}
      />
      {!inv.length ? (
        <Empty
          art="investigations"
          t="No active investigations"
          d="When readings deviate from an asset's expected pattern, you can open an investigation from its page or from Alerts."
        />
      ) : (
        <div className="card overflow-hidden">
          <ul className="divide-y divide-border">
            {pg.rows.map((i) => {
              const x = ins.byAsset.get(i.assetId),
                live =
                  !closed(i.status) &&
                  x &&
                  x.analysis &&
                  x.analysis.status !== "Normal";
              return (
                <li key={i.id}>
                  <Link
                    to={`/investigations/${i.assetId}`}
                    className="grid items-center gap-3 px-5 py-4 hover:bg-bg-subtle focus-visible:outline-offset-[-2px] md:grid-cols-[1fr_150px_140px_150px_16px]"
                  >
                    <div className="min-w-0">
                      <Mono>
                        <b className="text-text">{i.assetId}</b>
                      </Mono>
                      {x && (
                        <span className="text-sm text-text-secondary">
                          {" "}
                          {x.asset.name}
                        </span>
                      )}
                      <div className="text-sm text-text-label">{i.title}</div>
                      {live && (
                        <p className="mt-1 line-clamp-2 max-w-prose text-xs text-text-muted">
                          {x.summary}
                        </p>
                      )}
                      {live && <SignalStats i={x} now={now} limit={3} />}
                    </div>
                    <span className={`w-fit badge ${invTone(i.status)}`}>
                      {i.status}
                    </span>
                    <div className="text-xs">
                      {live ? (
                        <>
                          <span className="text-text-muted">
                            Review priority{" "}
                          </span>
                          <span className="font-semibold tabular-nums text-text-label">
                            {x.score.toFixed(2)}
                          </span>
                        </>
                      ) : (
                        <span className="text-text-muted">
                          {closed(i.status)
                            ? "Closed out"
                            : "No active deviation"}
                        </span>
                      )}
                    </div>
                    <div className="text-xs">
                      <span className="text-text-muted">Started </span>
                      <span className="text-text-label">
                        {when(i.startedAt)}
                      </span>
                    </div>
                    <AnimatedIcon
                      icon={ChevronRightIcon}
                      className="hidden size-icon-lg text-icon md:block"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <Pager p={pg} />
    </>
  );
}

/**
 * Declared at module level on purpose: a component defined inside OrgInvestigationDetail gets a new identity on every
 * render, so React unmounts and remounts everything inside it (including the notes textarea) on each keystroke.
 */
const Block = ({ t, children }: { t: string; children: React.ReactNode }) => (
  <section className="card p-5">
    <h2 className="mb-2 text-md font-medium">{t}</h2>
    {children}
  </section>
);

export function OrgInvestigationDetail() {
  const { assetId = "" } = useParams(),
    ws = useWorkspace(),
    ins = useInsights(),
    [note, setNote] = useState(""),
    [wo, setWo] = useState(false);
  const inv = [...ws.investigations]
      .reverse()
      .find((i) => i.assetId === assetId),
    a = ws.assets.find((x) => x.id === assetId),
    an = ws.analyses[assetId];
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
  const idx = INV_STATUSES.indexOf(inv.status),
    x = ins.byAsset.get(assetId),
    events = ins.events.filter((e) => e.assetId === assetId).slice(0, 8);
  const checks = x
    ? suggestChecks(
        contextFromInsight(x, ws.maintenance, comparisonPeers(x, ins.list)),
      )
    : { checks: [], caveat: "No analysis available yet." };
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
        title={`${a.id} Investigation`}
        meta={
          <>
            <span>{inv.title}</span>
            <Link
              className="underline underline-offset-2"
              to={`/assets/${a.id}`}
            >
              View asset and readings
            </Link>
          </>
        }
      >
        <button onClick={() => setWo(true)} className={btn("primary")}>
          Create maintenance work order
        </button>
      </PageHeader>
      <ol
        aria-label="Investigation status"
        className="mb-5 flex flex-wrap gap-1.5"
      >
        {INV_STATUSES.map((s, i) => (
          <li key={s}>
            <button
              aria-current={i === idx ? "step" : undefined}
              onClick={() => ws.setInvStatus(inv.id, s as InvStatus)}
              className={`btn btn-outline ${i === idx ? `border-transparent font-semibold ${invTone(s)}` : i < idx ? "border-border bg-bg" : "border-border text-text-secondary hover:bg-fill"}`}
            >
              {i < idx && <Check className="size-3" aria-hidden />}
              {s}
            </button>
          </li>
        ))}
      </ol>
      <div className="grid gap-4 lg:grid-cols-2">
        <Block t="Evidence">
          {an ? (
            <>
              <div className="mb-2">
                <Pill c={an.status} />{" "}
                <span className="text-xs text-text-muted">
                  {an.dataSufficiency}
                  {x ? ` · review priority ${x.score.toFixed(2)}` : ""}
                </span>
              </div>
              {x && x.readingCount > 0 && (
                <p className="mb-3 text-sm text-text-label">{x.summary}</p>
              )}
              {x && statSignals(x, 6).length > 0 && (
                <ul className="mb-3 grid gap-y-2 text-sm sm:grid-cols-2">
                  {statSignals(x, 6).map((sg) => {
                    const st = signalStat(sg);
                    return (
                      <li
                        key={sg.name}
                        className="flex justify-between gap-4 sm:pr-6"
                      >
                        <span className="text-text-secondary">{sg.name}</span>
                        <Mono>
                          <span
                            className={`font-medium ${st.tone === "neutral" ? "text-text" : st.tone === "error" ? "text-error" : "text-warning"}`}
                          >
                            {st.dir === "up"
                              ? "↑ "
                              : st.dir === "down"
                                ? "↓ "
                                : ""}
                            {st.text}
                          </span>
                        </Mono>
                      </li>
                    );
                  })}
                  {x.startedAt !== undefined && (
                    <li className="flex justify-between gap-4 sm:pr-6">
                      <span className="text-text-secondary">
                        Deviation duration
                      </span>
                      <Mono>
                        <span className="font-medium text-text">
                          {x.durationDays >= 1
                            ? `${Math.floor(x.durationDays)} days`
                            : "Since latest reading"}
                        </span>
                      </Mono>
                    </li>
                  )}
                </ul>
              )}
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {an.findings.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm text-text-secondary">
              No analysis available yet.
            </p>
          )}
        </Block>
        <Block t="Recent events">
          {events.length ? (
            <ol className="divide-y divide-border">
              {events.map((e) => (
                <li
                  key={e.id}
                  className="flex gap-4 py-2 text-sm first:pt-0 last:pb-0"
                >
                  <span className="w-24 shrink-0 text-xs font-medium tabular-nums text-text-muted">
                    {when(e.at)}
                  </span>
                  {e.text}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-xs text-text-muted">
              No events recorded for this asset yet.
            </p>
          )}
        </Block>
        <Block t="Suggested checks">
          <p className="mb-2 text-xs text-text-muted">
            Suggestions for engineering review, not automated decisions.
          </p>
          <ChecksList result={checks} />
        </Block>
        <Block t="Work orders">
          {ws.maintenance.filter((m) => m.investigationId === inv.id).length ? (
            <ul className="divide-y divide-border text-sm">
              {ws.maintenance
                .filter((m) => m.investigationId === inv.id)
                .map((m) => (
                  <li key={m.id} className="py-1.5">
                    {m.title}{" "}
                    <span className="text-xs text-text-muted">
                      · {m.status}
                      {m.priority ? ` · ${m.priority} priority` : ""}
                      {m.assignee && m.assignee !== "Unassigned"
                        ? ` · ${m.assignee}`
                        : ""}
                    </span>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="text-xs text-text-muted">
              No work orders linked to this investigation.
            </p>
          )}
        </Block>
        <div className="lg:col-span-2">
          <Block t="Engineer notes">
            {ws.can("notes") ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (note.trim()) {
                    ws.addInvNote(inv.id, note.trim());
                    setNote("");
                  }
                }}
                className="mb-3"
              >
                <label className="sr-only" htmlFor="nt">
                  Add investigation note
                </label>
                <textarea
                  id="nt"
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add investigation note..."
                  className={textAreaCls}
                />
                <button
                  disabled={!note.trim()}
                  className={`${btn("outline")} mt-2`}
                >
                  Add note
                </button>
              </form>
            ) : (
              <p className="mb-3 text-xs text-text-muted">
                Your role ({ws.role}) can read engineer notes but not add them.
              </p>
            )}
            {inv.notes.length ? (
              <ul className="divide-y divide-border">
                {inv.notes.map((n) => (
                  <li key={n.id} className="py-2 text-sm">
                    <div className="text-xs text-text-muted">
                      <b className="text-text">{n.author}</b> · {when(n.at)}
                    </div>
                    {n.text}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-text-muted">No notes recorded yet.</p>
            )}
          </Block>
        </div>
      </div>
      <OrgWorkOrderModal
        open={wo}
        onClose={() => setWo(false)}
        assetId={a.id}
        issue={inv.title}
        investigationId={inv.id}
      />
    </>
  );
}

const tabs = ["Active", "Investigating", "Resolved", "All"] as const;
const ORDER = { Active: 0, Investigating: 1, Resolved: 2 };
const EMPTY_HINT: Record<(typeof tabs)[number], string> = {
  Active:
    "Monitored equipment is within expected patterns and readings are on schedule.",
  Investigating: "Alerts move here once an investigation is opened for them.",
  Resolved:
    "Alerts appear here once an investigation for them is resolved or closed.",
  All: "Monitored equipment is within expected patterns and readings are on schedule.",
};
export function OrgAlerts() {
  const ws = useWorkspace(),
    ins = useInsights(),
    nav = useNavigate(),
    [tab, setTab] = useState<(typeof tabs)[number]>("Active"),
    now = Date.now();
  const all = deriveAlerts(ws).sort(
      (a, b) =>
        ORDER[a.state] - ORDER[b.state] ||
        (ins.byAsset.get(b.assetId)?.score ?? 0) -
          (ins.byAsset.get(a.assetId)?.score ?? 0) ||
        (b.at ?? 0) - (a.at ?? 0),
    ),
    shown = all.filter((a) => tab === "All" || a.state === tab);
  const pg = usePagination(shown, tab);
  return (
    <>
      <PageHeader
        title="Alerts"
        meta={
          <span>
            Derived from your readings, reading schedule and investigations
          </span>
        }
      />
      <SegmentedTabs
        aria-label="Alert filter"
        value={tab}
        onChange={setTab}
        countCls="text-xs font-semibold text-text-secondary"
        tabs={tabs.map((t) => ({
          value: t,
          label: t,
          count:
            t === "All" ? all.length : all.filter((a) => a.state === t).length,
        }))}
      />
      {!shown.length ? (
        <Empty
          art="alerts"
          t={`No ${tab.toLowerCase()} alerts`}
          d={
            ws.assets.length
              ? EMPTY_HINT[tab]
              : "Alerts appear once you add equipment and record readings."
          }
        />
      ) : (
        <div className="card overflow-hidden">
          <ul className="divide-y divide-border">
            {pg.rows.map((a) => {
              const x = ins.byAsset.get(a.assetId);
              return (
                <li
                  key={a.id}
                  className="grid gap-4 p-5 md:grid-cols-[1fr_auto]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Link
                        to={`/assets/${a.assetId}`}
                        className="font-semibold text-text hover:underline underline-offset-2"
                      >
                        <Mono>{a.assetId}</Mono>
                      </Link>
                      {x && (
                        <span className="text-text-secondary">
                          {x.asset.name}
                        </span>
                      )}
                      <span className="text-text-muted">· {a.state}</span>
                    </div>
                    <div className="mt-1 text-sm font-medium text-text">
                      {a.title}
                    </div>
                    <p className="text-sm text-text-secondary">{a.detail}</p>
                    {a.kind === "condition" && x && (
                      <SignalStats i={x} now={now} limit={3} />
                    )}
                    {a.at !== undefined && (
                      <div className="mt-2 text-xs">
                        <span className="text-text-muted">{a.atLabel} </span>
                        <span className="text-text-label">{when(a.at)}</span>
                      </div>
                    )}
                  </div>
                  {a.kind === "reading" ? (
                    <Btn to={`/readings/${a.assetId}`}>Enter readings</Btn>
                  ) : a.kind === "resolved" ? (
                    <Link
                      to={`/investigations/${a.assetId}`}
                      className={`${btn("outline")} self-start`}
                    >
                      View investigation
                    </Link>
                  ) : (
                    <button
                      onClick={async () => {
                        try {
                          await ws.openInvestigation(a.assetId, a.title);
                          nav(`/investigations/${a.assetId}`);
                        } catch {
                          /* banner shows the reason */
                        }
                      }}
                      className={`${btn("primary")} self-start`}
                    >
                      {a.state === "Investigating"
                        ? "View investigation"
                        : "Open investigation"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <Pager p={pg} />
    </>
  );
}
