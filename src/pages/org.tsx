import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  hintCls,
  Alert,
  Badge,
  btn,
  Card,
  compactCls,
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
  EmptyState,
} from "../components/ui";
import Select, { toOptions } from "../components/Select";
import ImportReadings from "./importReadings";
import { useWorkspace, dueState } from "../app/workspace";
import {
  CRITICALITY_HELP,
  EQUIPMENT,
  EQUIPMENT_TYPES,
  INDUSTRIES,
  recommendInterval,
} from "../data/equipment";
import type { Analysis, Condition, Criticality, SignalConfig } from "../types";
const inp = inputCls;
const lab = `block ${labelCls}`;
const tone = (c: Condition) =>
  c === "Normal"
    ? "bg-success-surface text-success"
    : c === "Monitor"
      ? "bg-info-surface text-info"
      : c === "Critical" || c === "High risk"
        ? "bg-error-surface text-error"
        : "bg-warning-surface text-warning";
export const Pill = ({ c }: { c: Condition }) => (
  <span className={`badge ${tone(c)}`}>{c}</span>
);
import { isValidTimeZone, TIMEZONES, when } from "../utils/time";
export { when };
export const Btn = ({
  to,
  children,
}: {
  to: string;
  children: React.ReactNode;
}) => (
  <Link to={to} className={btn("primary")}>
    {children}
  </Link>
);

export function OrgSetup() {
  const { createOrg, enterDemo, user } = useWorkspace();
  const [f, setF] = useState({
    ownerName: "",
    name: "",
    industry: INDUSTRIES[0],
    location: "",
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  const [tzErr, setTzErr] = useState(false);
  const set =
    (k: string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setF({ ...f, [k]: e.target.value });
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-lg font-medium">Welcome to Sentry</h1>
      <p className="mb-5 text-sm text-text-secondary">
        Let's set up your maintenance monitoring workspace.
      </p>
      <ol className="mb-5 flex flex-wrap gap-x-4 text-xs text-text-muted">
        {[
          "Set up your organization",
          "Add your equipment",
          "Configure monitoring",
          "Record readings",
          "Sentry analyzes",
        ].map((s, i) => (
          <li key={s} className={i === 0 ? "font-semibold text-text" : ""}>
            {i + 1}. {s}
          </li>
        ))}
      </ol>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!isValidTimeZone(f.timezone)) return setTzErr(true);
          createOrg(f);
        }}
        className="space-y-3 card p-5"
      >
        <label className={lab}>
          Your name
          <input
            value={f.ownerName}
            onChange={set("ownerName")}
            className={inp}
          />
        </label>
        <label className={lab}>
          Organization name
          <input
            required
            value={f.name}
            onChange={set("name")}
            className={inp}
          />
        </label>
        <label className={lab}>
          Industry
          <Select
            value={f.industry}
            onChange={(v) => setF({ ...f, industry: v })}
            options={toOptions(INDUSTRIES)}
            className="mt-2 w-full"
          />
        </label>
        <label className={lab}>
          Facility / location
          <input
            required
            value={f.location}
            onChange={set("location")}
            className={inp}
          />
        </label>
        <label className={lab}>
          Timezone
          <input
            required
            list="tz-list"
            value={f.timezone}
            onChange={(e) => {
              setTzErr(false);
              set("timezone")(e);
            }}
            className={inp}
          />
        </label>
        <datalist id="tz-list">
          {TIMEZONES.map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
        {tzErr && (
          <p role="alert" className="text-xs text-error">
            Unknown timezone. Pick one from the list, for example
            America/New_York.
          </p>
        )}
        <button className={btn("primary")}>Create workspace</button>
      </form>
      {!user && (
        <p className="mt-4 text-xs text-text-muted">
          Want your data stored on the server and shared with your team?{" "}
          <Link to="/login" className="underline underline-offset-2">
            Sign in or create an account
          </Link>
          . Without an account, data stays in this browser.
        </p>
      )}
      <p className="mt-4 text-xs text-text-muted">
        Just looking?{" "}
        <button onClick={enterDemo} className="underline underline-offset-2">
          Explore the demo workspace
        </button>{" "}
        (fictional Northfield Energy Complex, 1,248 assets).
      </p>
    </div>
  );
}

export function AddAsset() {
  const { addAsset, assets } = useWorkspace(),
    nav = useNavigate();
  const [f, setF] = useState({
    id: "",
    name: "",
    manufacturer: "",
    model: "",
    serial: "",
    location: "",
    system: "",
  });
  const [type, setType] = useState("Pump"),
    [crit, setCrit] = useState<Criticality>("Medium");
  const [sigs, setSigs] = useState<(SignalConfig & { on: boolean })[]>(() =>
    EQUIPMENT.Pump.signals().map((s) => ({ ...s, on: true })),
  );
  const [ov, setOv] = useState<number | null>(null),
    [err, setErr] = useState("");
  const rec = recommendInterval(type, crit),
    interval = ov ?? rec.days;
  const t = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (assets.some((a) => a.id.toLowerCase() === f.id.trim().toLowerCase()))
      return setErr(`An asset with ID ${f.id} already exists.`);
    const signals = sigs.filter((s) => s.on).map(({ on: _o, ...s }) => s);
    if (!signals.length)
      return setErr("Select at least one reading to monitor.");
    try {
      await addAsset({
        ...f,
        id: f.id.trim(),
        type,
        criticality: crit,
        signals,
        intervalDays: interval,
      });
      nav(`/readings/${f.id.trim()}?first=1`);
    } catch {
      /* the error banner shows the reason */
    }
  };
  return (
    <>
      <PageHeader
        title="Add asset"
        meta={
          <span>
            Sentry suggests readings and a schedule from the equipment type and
            criticality.
          </span>
        }
      />
      <form onSubmit={submit} className="grid max-w-3xl gap-4">
        <section className="grid gap-3 card p-5 sm:grid-cols-2">
          <label className={lab}>
            Asset name
            <input
              required
              value={f.name}
              onChange={t("name")}
              className={inp}
              placeholder="Cooling Pump 01"
            />
          </label>
          <label className={lab}>
            Asset ID
            <input
              required
              value={f.id}
              onChange={t("id")}
              className={`${inp} tabular-nums`}
              placeholder="P-204"
            />
          </label>
          <label className={lab}>
            Equipment type
            <Select
              value={type}
              onChange={(v) => {
                setType(v);
                setSigs(
                  EQUIPMENT[v].signals().map((s) => ({ ...s, on: true })),
                );
                setOv(null);
              }}
              options={toOptions(EQUIPMENT_TYPES)}
              className="mt-2 w-full"
            />
          </label>
          <label className={lab}>
            Manufacturer
            <input
              value={f.manufacturer}
              onChange={t("manufacturer")}
              className={inp}
            />
          </label>
          <label className={lab}>
            Model
            <input value={f.model} onChange={t("model")} className={inp} />
          </label>
          <label className={lab}>
            Serial number
            <input value={f.serial} onChange={t("serial")} className={inp} />
          </label>
          <label className={lab}>
            Location
            <input
              value={f.location}
              onChange={t("location")}
              className={inp}
            />
          </label>
          <label className={lab}>
            System / department
            <input value={f.system} onChange={t("system")} className={inp} />
          </label>
          <label className={`${lab} sm:col-span-2`}>
            Criticality
            <Select
              value={crit}
              onChange={(v) => {
                setCrit(v);
                setOv(null);
              }}
              options={toOptions<Criticality>([
                "Low",
                "Medium",
                "High",
                "Critical",
              ])}
              className="mt-2 w-full"
            />
            <span className="mt-1 block">{CRITICALITY_HELP}</span>
          </label>
        </section>
        <section className="card p-5">
          <h2 className="text-md font-medium">Recommended readings</h2>
          <p className="mb-2 text-xs text-text-muted">
            Starting ranges are generic defaults for {type.toLowerCase()}s. Edit
            them to match the manufacturer's specification.
          </p>
          {sigs.map((s, i) => (
            <div
              key={s.name}
              className="grid grid-cols-[1fr_80px_80px] items-center gap-2 py-1 text-sm"
            >
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={s.on}
                  onChange={(e) =>
                    setSigs(
                      sigs.map((x, j) =>
                        j === i ? { ...x, on: e.target.checked } : x,
                      ),
                    )
                  }
                />
                {s.name}{" "}
                <span className="text-xs text-text-muted">{s.unit}</span>
              </label>
              <input
                aria-label={`${s.name} minimum`}
                type="number"
                step="any"
                value={s.lo}
                onChange={(e) =>
                  setSigs(
                    sigs.map((x, j) =>
                      j === i ? { ...x, lo: +e.target.value } : x,
                    ),
                  )
                }
                className={inp}
              />
              <input
                aria-label={`${s.name} maximum`}
                type="number"
                step="any"
                value={s.hi}
                onChange={(e) =>
                  setSigs(
                    sigs.map((x, j) =>
                      j === i ? { ...x, hi: +e.target.value } : x,
                    ),
                  )
                }
                className={inp}
              />
            </div>
          ))}
        </section>
        <section className="card p-5">
          <h2 className="text-md font-medium">
            Recommended reading frequency:{" "}
            {rec.days === 1 ? "every day" : `every ${rec.days} days`}
          </h2>
          <p className="text-xs text-text-muted">{rec.reason}</p>
          <label className={`${lab} mt-3 w-72`}>
            Reading interval
            <Select
              value={String(interval)}
              onChange={(v) => setOv(+v)}
              options={[1, 2, 3, 5, 7, 14].map((d) => ({
                value: String(d),
                label: `${d === 1 ? "Every day" : `Every ${d} days`}${d === rec.days ? " (recommended)" : ""}`,
              }))}
              className="mt-2 w-full"
            />
          </label>
        </section>
        {err && (
          <p role="alert" className="text-sm text-error">
            {err}
          </p>
        )}
        <div>
          <button className={btn("primary")}>Add asset</button>
        </div>
      </form>
    </>
  );
}

export function Readings() {
  const { assets, analyses } = useWorkspace();
  const rows = assets.map((a) => ({ a, d: dueState(a, analyses[a.id]) })),
    order = ["Overdue", "Due today", "Upcoming", "Paused"];
  const todayN = rows.filter(
    (r) => r.d.state === "Due today" || r.d.state === "Overdue",
  ).length;
  return (
    <>
      <PageHeader
        title="Reading schedule"
        meta={
          <span>
            {todayN} {todayN === 1 ? "asset requires" : "assets require"}{" "}
            readings today
          </span>
        }
      />
      {!rows.length ? (
        <EmptyState art="schedule" title="No readings scheduled" action={<Btn to="/assets/new">Add first asset</Btn>}>
          Readings are scheduled once you add an asset.
        </EmptyState>
      ) : (
        <ul className="card divide-y divide-border overflow-hidden">
          {[...rows]
            .sort(
              (x, y) =>
                order.indexOf(x.d.state) - order.indexOf(y.d.state) ||
                x.d.at - y.d.at,
            )
            .map(({ a, d }) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div>
                  <Mono>
                    <b>{a.id}</b>
                  </Mono>{" "}
                  <span className="text-text-secondary">{a.name}</span>
                  <div className="text-xs text-text-muted">
                    {a.signals.map((s) => s.name).join(" · ")}
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span
                    className={`badge ${d.state === "Overdue" ? "bg-error-surface text-error" : d.state === "Due today" ? "bg-warning-surface text-warning" : "bg-fill text-text-secondary"}`}
                  >
                    {d.state}
                  </span>
                  <span className="tabular-nums">{when(d.at)}</span>
                  {d.state !== "Paused" ? (
                    <Btn to={`/readings/${a.id}`}>Enter readings</Btn>
                  ) : (
                    <span className="text-text-secondary">{a.lifecycle}</span>
                  )}
                </div>
              </li>
            ))}
        </ul>
      )}
      {rows.length > 0 && <ImportReadings />}
    </>
  );
}

export function ReadingEntry() {
  const { assetId = "" } = useParams(),
    { assets, readings, analyses, submitReading } = useWorkspace();
  const a = assets.find((x) => x.id === assetId),
    [vals, setVals] = useState<Record<string, string>>({}),
    [res, setRes] = useState<{
      an: Analysis;
      v: Record<string, number>;
    } | null>(null),
    [busy, setBusy] = useState(false);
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
  const first = !readings.some((r) => r.assetId === a.id),
    hist = readings
      .filter((r) => r.assetId === a.id)
      .slice(-5)
      .reverse();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const v: Record<string, number> = {};
    for (const s of a.signals)
      if (vals[s.name] !== "" && vals[s.name] != null)
        v[s.name] = +vals[s.name];
    if (!Object.keys(v).length) return;
    setBusy(true);
    try {
      setRes({ an: await submitReading(a.id, v), v });
      setVals({});
    } catch {
      /* the error banner shows the reason */
    }
    setBusy(false);
  };
  return (
    <>
      <PageHeader
        title={`${a.id} · ${a.name}`}
        meta={
          <span>
            {a.type} · {a.criticality} criticality · {a.lifecycle}
          </span>
        }
      />
      {a.lifecycle !== "Active" && (
        <p className="mb-4 rounded-xl bg-warning-surface px-4 py-3 text-sm text-warning">
          This asset is {a.lifecycle.toLowerCase()}; scheduled readings are
          paused.
        </p>
      )}
      {res && (
        <section role="status" className="mb-6 card p-5">
          <h2 className="text-md font-medium">Sentry assessment</h2>
          <div className="my-2">
            <Pill c={res.an.status} />{" "}
            <span className="text-xs text-text-muted">
              Risk: {res.an.riskLevel} · {res.an.dataSufficiency}
            </span>
          </div>
          <ul className="mb-2 divide-y divide-border text-sm">
            {a.signals
              .filter((s) => res.v[s.name] != null)
              .map((s) => {
                const v = res.v[s.name],
                  ok = v >= s.lo && v <= s.hi;
                return (
                  <li key={s.name} className="flex justify-between py-1">
                    <span>
                      {s.name}{" "}
                      <span className="tabular-nums">
                        {v} {s.unit}
                      </span>
                    </span>
                    <span className={ok ? "text-success" : "text-warning"}>
                      {ok ? "Within" : "Outside"} expected range ({s.lo}–{s.hi})
                    </span>
                  </li>
                );
              })}
          </ul>
          <ul className="list-disc pl-5 text-sm">
            {res.an.findings.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          <p className="mt-2 text-sm">
            <b>Recommended:</b> {res.an.recommendedAction}
          </p>
          <p className="mt-1 text-xs text-text-muted">
            Next reading recommended {when(res.an.nextReadingDue)}.{" "}
            {res.an.dataSufficiency === "Insufficient history" &&
              "Trend analysis starts once a few readings are recorded."}
          </p>
        </section>
      )}
      <form onSubmit={submit} className="max-w-xl card p-5">
        <h2 className="mb-3 text-md font-medium">
          {first && !res ? "Your first reading is ready." : "Enter readings"}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {a.signals.map((s) => (
            <label key={s.name} className={lab}>
              <span>
                {s.name} ({s.unit})
              </span>
              <input
                type="number"
                step="any"
                value={vals[s.name] ?? ""}
                onChange={(e) => setVals({ ...vals, [s.name]: e.target.value })}
                className={`${inp} tabular-nums`}
              />
              <span className={hintCls}>
                Expected {s.lo}–{s.hi}
              </span>
            </label>
          ))}
        </div>
        <button
          disabled={busy || a.lifecycle !== "Active"}
          className={`${btn("primary")} mt-5`}
        >
          {busy ? "Analyzing…" : "Submit readings"}
        </button>
      </form>
      {hist.length > 0 && (
        <section className="mt-6 max-w-xl">
          <h2 className="mb-2 text-md font-medium">Recent readings</h2>
          <ul className="card divide-y divide-border overflow-hidden text-xs">
            {hist.map((r) => (
              <li key={r.id} className="flex justify-between gap-3 px-4 py-3">
                <span className="tabular-nums text-text-secondary">
                  {when(r.at)}
                </span>
                <span className="tabular-nums">
                  {Object.entries(r.values)
                    .map(([k, v]) => `${k} ${v}`)
                    .join(" · ")}
                </span>
              </li>
            ))}
          </ul>
          {analyses[a.id] && (
            <p className="mt-2 text-xs text-text-muted">
              Latest condition: {analyses[a.id].status}
            </p>
          )}
        </section>
      )}
    </>
  );
}
