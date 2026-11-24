import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import AnimatedIcon from "../components/AnimatedIcon";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  SearchIcon,
} from "../components/animatedIcons";
import { ArrowDown, ArrowRight, ArrowUp } from "lucide-react"; // static trend indicators: data, not controls
import {
  btn,
  compactCls,
  EmptyState,
  PageHeader,
  rowHover,
  statusMeta,
  tdCls,
  thCls,
  Mono,
} from "../components/ui";
import Select from "../components/Select";
import { Pager, usePagination } from "../components/Pagination";
import { ShortcutHint, useSearchShortcut } from "../hooks/useSearchShortcut";
import { assets } from "../data/assets";
import type { Asset } from "../types";
const uniq = (f: (a: Asset) => string) => [...new Set(assets.map(f))].sort();
const val = (a: Asset, k: string): string | number =>
  k === "status"
    ? order[a.status]
    : k === "system"
      ? a.system
      : k === "signal"
        ? a.primarySignal
        : k === "trend"
          ? (a.signals[0]?.trend ?? "stable")
          : a.id;
const cols: [string, string][] = [
  ["Asset", "asset"],
  ["System", "system"],
  ["Status", "status"],
  ["Primary signal", "signal"],
  ["Trend", "trend"],
  ["Last updated", ""],
];
const order = { critical: 0, investigate: 1, normal: 2 };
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
export default function Assets() {
  const nav = useNavigate(),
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
  const rows = useMemo(
    () =>
      assets
        .filter((a) => {
          const hay =
            `${a.id} ${a.name} ${a.system} ${a.type} ${a.summary ?? ""}`.toLowerCase();
          return (
            (!q || hay.includes(q.toLowerCase())) &&
            (!status || a.status === status) &&
            (!system || a.system === system) &&
            (!type || a.type === type) &&
            (!signal || a.primarySignal === signal)
          );
        })
        .sort(
          (a, b) =>
            (val(a, sort.k) < val(b, sort.k)
              ? -1
              : val(a, sort.k) > val(b, sort.k)
                ? 1
                : a.id.localeCompare(b.id)) * sort.d,
        ),
    [q, status, system, type, signal, sort],
  );
  const sc = useSearchShortcut(1);
  // Back to page 1 whenever the search, a filter or the sort changes; the page also clamps if the record count shrinks.
  const pg = usePagination(
      rows,
      [q, status, system, type, signal, sort.k, sort.d].join("|"),
    ),
    visible = pg.rows;
  const Trend = ({ a }: { a: Asset }) => {
    const t = a.signals[0]?.trend;
    return t === "increasing" ? (
      <span className="flex items-center gap-1 font-medium text-warning">
        <ArrowUp className="size-icon" aria-hidden />
        Increasing
      </span>
    ) : t === "decreasing" ? (
      <span className="flex items-center gap-1">
        <ArrowDown className="size-icon" aria-hidden />
        Decreasing
      </span>
    ) : (
      <span className="flex items-center gap-1 text-text-secondary">
        <ArrowRight className="size-icon" aria-hidden />
        Stable
      </span>
    );
  };
  return (
    <>
      <PageHeader
        title="Assets"
        meta={
          <span>
            {assets.length.toLocaleString()} monitored assets ·{" "}
            {rows.length.toLocaleString()} match current filters
          </span>
        }
      />
      <div
        className="mb-5 flex flex-wrap items-center justify-between gap-3"
        role="search"
      >
        <div className="relative">
          <label>
            <span className="sr-only">Search assets</span>
            <AnimatedIcon
              icon={SearchIcon}
              className="pointer-events-none absolute left-3 top-1/2 size-icon -translate-y-1/2 text-icon"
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
        <div className="flex flex-wrap items-center justify-end gap-4">
          <Sel
            label="Status"
            value={status}
            set={setStatus}
            opts={["normal", "investigate", "critical"]}
          />
          <Sel
            label="System"
            value={system}
            set={setSystem}
            opts={uniq((a) => a.system)}
          />
          <Sel
            label="Type"
            value={type}
            set={setType}
            opts={uniq((a) => a.type)}
          />
          <Sel
            label="Signal"
            value={signal}
            set={setSignal}
            opts={uniq((a) => a.primarySignal)}
          />
        </div>
      </div>
      <div className="card overflow-hidden">
        <div className="@container overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-border bg-bg-subtle">
              <tr>
                {cols.map(([h, k]) => (
                  <th
                    key={h}
                    scope="col"
                    aria-sort={
                      k && sort.k === k
                        ? sort.d === 1
                          ? "ascending"
                          : "descending"
                        : undefined
                    }
                    className={thCls}
                  >
                    {k ? (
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
                    ) : (
                      h
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visible.map((a) => (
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
                    <div className="text-xs text-text-muted">{a.name}</div>
                  </td>
                  <td className={tdCls}>{a.system}</td>
                  <td className={tdCls}>
                    <span
                      className={`badge ${statusMeta[a.status].bg} ${statusMeta[a.status].text}`}
                    >
                      {statusMeta[a.status].label}
                    </span>
                  </td>
                  <td className={tdCls}>{a.primarySignal}</td>
                  <td className={tdCls}>
                    <Trend a={a} />
                  </td>
                  <td
                    className={`${tdCls} text-xs tabular-nums text-text-muted`}
                  >
                    08:42
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={6} className="p-0">
                    <EmptyState
                      bare
                      art="search"
                      title="No matching assets"
                      className="sticky left-0 w-[100cqw] py-10"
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
      <Pager p={pg} />
    </>
  );
}
