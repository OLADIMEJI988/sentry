import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import AnimatedIcon from "../components/AnimatedIcon";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  SearchIcon,
} from "../components/animatedIcons";
import {
  btn,
  compactCls,
  EmptyState,
  PageHeader,
  rowHover,
  tdCls,
  thCls,
  Mono,
} from "../components/ui";
import Select from "../components/Select";
import { Pager, usePagination } from "../components/Pagination";
import { ShortcutHint, useSearchShortcut } from "../hooks/useSearchShortcut";
import { TrendCell } from "../components/insight";
import {
  HEALTH_RANK,
  UNASSIGNED,
  type AssetInsight,
  type TrendDir,
} from "../analysis/insights";
import { useInsights } from "../app/insights";
import { dueState, useWorkspace } from "../app/workspace";
import { stamp, when } from "../utils/time";
import { ImportAssets } from "./importReadings";
import { Btn, Pill } from "./org";

const NONE = "Awaiting first reading";
const statusOf = (i: AssetInsight) => i.analysis?.status ?? NONE;
const ORDER = [
  "Critical",
  "High risk",
  "Maintenance recommended",
  "Investigation recommended",
  "Monitor",
  "Normal",
  NONE,
];
const TREND_RANK: Record<TrendDir, number> = {
  increasing: 3,
  decreasing: 2,
  stable: 1,
  unknown: 0,
};
const cols: [string, string][] = [
  ["Asset", "asset"],
  ["System", "system"],
  ["Type", "type"],
  ["Status", "status"],
  ["Primary signal", "signal"],
  ["Trend", "trend"],
  ["Last updated", "updated"],
  ["Next reading", "next"],
];
const Sel = ({
  label,
  value,
  set,
  opts,
}: {
  label: string;
  value: string;
  set: (v: string) => void;
  opts: string[];
}) => (
  <label className="flex items-center gap-2 text-sm font-medium text-text-label">
    {label}
    <Select
      variant="compact"
      value={value}
      onChange={set}
      options={[
        { value: "", label: "All" },
        ...opts.map((o) => ({ value: o, label: o })),
      ]}
      className="w-auto"
    />
  </label>
);
const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];

export function OrgAssets() {
  const { assets, analyses } = useWorkspace(),
    ins = useInsights(),
    nav = useNavigate(),
    [sp] = useSearchParams();
  const [q, setQ] = useState(""),
    [status, setStatus] = useState(sp.get("status") ?? ""),
    [system, setSystem] = useState(sp.get("system") ?? ""),
    [type, setType] = useState(""),
    [signal, setSignal] = useState("");
  const [sort, setSort] = useState<{ k: string; d: 1 | -1 }>({
    k: "status",
    d: 1,
  });
  // Every dropdown is built from the organization's own assets, so it works for any uploaded dataset.
  const opts = useMemo(
    () => ({
      status: ORDER.filter((s) => ins.list.some((i) => statusOf(i) === s)),
      system: uniq(ins.list.map((i) => i.system)).sort((a, b) =>
        a === UNASSIGNED ? 1 : b === UNASSIGNED ? -1 : a.localeCompare(b),
      ),
      type: uniq(ins.list.map((i) => i.asset.type)).sort(),
      signal: uniq(ins.list.map((i) => i.primaryName)).sort(),
    }),
    [ins.list],
  );
  const rows = useMemo(() => {
    const t = q.toLowerCase().split(/\s+/).filter(Boolean),
      due = (i: AssetInsight) => dueState(i.asset, analyses[i.asset.id]).at;
    const val = (i: AssetInsight): string | number =>
      sort.k === "status"
        ? HEALTH_RANK[i.health] * -1
        : sort.k === "system"
          ? i.system.toLowerCase()
          : sort.k === "type"
            ? i.asset.type
            : sort.k === "signal"
              ? i.primaryName
              : sort.k === "trend"
                ? TREND_RANK[i.trend] * -1
                : sort.k === "updated"
                  ? (i.latestAt ?? 0)
                  : sort.k === "next"
                    ? due(i)
                    : i.asset.id.toLowerCase();
    return ins.list
      .filter((i) => {
        const a = i.asset,
          hay = [
            a.id,
            a.name,
            i.system,
            a.type,
            a.location,
            a.manufacturer,
            a.model,
            a.serial,
            a.criticality,
            i.primaryName,
            statusOf(i),
            ...a.signals.map((s) => s.name),
          ]
            .join(" ")
            .toLowerCase();
        return (
          t.every((w) => hay.includes(w)) &&
          (!status || statusOf(i).toLowerCase() === status.toLowerCase()) &&
          (!system || i.system === system) &&
          (!type || a.type === type) &&
          (!signal || i.primaryName === signal)
        );
      })
      .sort(
        (a, b) =>
          (val(a) < val(b)
            ? -1
            : val(a) > val(b)
              ? 1
              : a.asset.id.localeCompare(b.asset.id)) * sort.d,
      );
  }, [ins.list, analyses, q, status, system, type, signal, sort]);
  // Back to page 1 whenever the search, a filter or the sort changes; the page also clamps if the record count shrinks.
  const sc = useSearchShortcut(1);
  const pg = usePagination(
      rows,
      [q, status, system, type, signal, sort.k, sort.d].join("|"),
    ),
    visible = pg.rows;
  const filtered = !!(q || status || system || type || signal);
  const clear = () => {
    setQ("");
    setStatus("");
    setSystem("");
    setType("");
    setSignal("");
  };
  return (
    <>
      <PageHeader
        title="Assets"
        meta={
          <>
            <span>{assets.length} monitored</span>
            {filtered && (
              <span>{rows.length.toLocaleString()} match current filters</span>
            )}
          </>
        }
      >
        <Btn to="/assets/new">Add asset</Btn>
      </PageHeader>
      {!assets.length ? (
        <EmptyState art="assets" title="No assets yet">
          Add equipment to start monitoring.
        </EmptyState>
      ) : (
        <>
          <div
            className="mb-5 flex flex-wrap items-center justify-between gap-3"
            role="search"
          >
            {/* Search — far left */}
            <div className="relative">
              <label>
                <span className="sr-only">Search assets</span>
                <AnimatedIcon
                  icon={SearchIcon}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-icon text-icon"
                />
                <input
                  ref={sc.ref}
                  aria-keyshortcuts={sc.keys}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Asset ID, name, system, type"
                  className={`${compactCls} w-full pl-9 pr-14 sm:w-72`}
                />
              </label>
              <ShortcutHint active={sc.active} />
            </div>

            {/* Filters — far right */}
            <div className="flex flex-wrap items-center justify-end gap-4">
              <Sel
                label="Status"
                value={status}
                set={setStatus}
                opts={opts.status}
              />
              <Sel
                label="System"
                value={system}
                set={setSystem}
                opts={opts.system}
              />
              <Sel label="Type" value={type} set={setType} opts={opts.type} />
              <Sel
                label="Signal"
                value={signal}
                set={setSignal}
                opts={opts.signal}
              />
              {filtered && (
                <button onClick={clear} className={btn("ghost", "sm")}>
                  Clear filters
                </button>
              )}
            </div>
          </div>
          <div className="card overflow-hidden">
            <div className="@container overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead className="border-b border-border bg-bg-subtle">
                  <tr>
                    {cols.map(([h, k]) => (
                      <th
                        key={h}
                        scope="col"
                        aria-sort={
                          sort.k === k
                            ? sort.d === 1
                              ? "ascending"
                              : "descending"
                            : undefined
                        }
                        className={thCls}
                      >
                        <button
                          onClick={() =>
                            setSort(
                              sort.k === k
                                ? { k, d: (sort.d * -1) as 1 | -1 }
                                : { k, d: 1 },
                            )
                          }
                          className="flex max-w-full items-center gap-1 overflow-hidden whitespace-nowrap uppercase hover:text-text"
                        >
                          <span className="truncate">{h}</span>
                          {sort.k === k &&
                            (sort.d === 1 ? (
                              <AnimatedIcon
                                icon={ArrowUpIcon}
                                className="size-icon-sm shrink-0"
                              />
                            ) : (
                              <AnimatedIcon
                                icon={ArrowDownIcon}
                                className="size-icon-sm shrink-0"
                              />
                            ))}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visible.map((i) => {
                    const a = i.asset,
                      d = dueState(a, analyses[a.id]);
                    return (
                      <tr
                        key={a.id}
                        onClick={() => nav(`/assets/${a.id}`)}
                        className={`cursor-pointer ${rowHover}`}
                      >
                        <td className={tdCls}>
                          <Link
                            to={`/assets/${a.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="font-semibold text-text"
                          >
                            <Mono>{a.id}</Mono>
                          </Link>
                          <div className="text-xs text-text-muted">
                            {a.name}
                          </div>
                        </td>
                        <td className={tdCls}>
                          {i.system === UNASSIGNED ? (
                            <span className="text-text-muted">
                              {UNASSIGNED}
                            </span>
                          ) : (
                            i.system
                          )}
                        </td>
                        <td className={tdCls}>
                          {a.type}
                          <div className="text-xs text-text-muted">
                            {a.criticality} criticality
                          </div>
                        </td>
                        <td className={tdCls}>
                          {i.analysis ? (
                            <Pill c={i.analysis.status} />
                          ) : (
                            <span className="text-xs text-text-muted">
                              {NONE}
                            </span>
                          )}
                          {a.lifecycle !== "Active" && (
                            <div className="mt-1 text-xs text-text-muted">
                              {a.lifecycle}
                            </div>
                          )}
                        </td>
                        <td className={tdCls}>
                          {i.primaryName || (
                            <span className="text-text-muted">—</span>
                          )}
                        </td>
                        <td className={tdCls}>
                          <TrendCell t={i.trend} />
                        </td>
                        <td
                          className={`${tdCls} text-xs tabular-nums text-text-muted`}
                        >
                          {i.latestAt ? stamp(i.latestAt) : "No readings"}
                        </td>
                        <td className={`${tdCls} text-xs`}>
                          {d.state} · {when(d.at)}
                        </td>
                      </tr>
                    );
                  })}
                  {!rows.length && (
                    <tr>
                      <td colSpan={cols.length} className="p-0">
                        <EmptyState
                          bare
                          art="search"
                          title="No matching assets"
                          className="sticky left-0 w-[100cqw] py-10"
                          action={
                            <button
                              onClick={clear}
                              className={btn("outline", "sm")}
                            >
                              Clear filters
                            </button>
                          }
                        >
                          Adjust the search or filters to widen the results.
                        </EmptyState>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
      <Pager p={pg} />
      <ImportAssets />
    </>
  );
}
