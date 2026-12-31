import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Upload } from "lucide-react";
import AnimatedIcon from "../components/AnimatedIcon";
import { ArrowLeftIcon, ArrowRightIcon } from "../components/animatedIcons";
import Modal from "../components/Modal";
import Select, { toOptions } from "../components/Select";
import { btn, hintCls, inputCls, labelCls } from "../components/ui";
import { useWorkspace } from "../app/workspace";
import {
  LAST_STEP,
  SETUP_STEPS,
  useOnboarding,
  type EquipmentDraft,
  type Onboarding,
} from "../app/setupProgress";
import {
  CRITICALITY_HELP,
  EQUIPMENT,
  EQUIPMENT_TYPES,
  INDUSTRIES,
  recommendInterval,
} from "../data/equipment";
import { isValidTimeZone, TIMEZONES, when } from "../utils/time";
import ImportReadings from "./importReadings";
import { tone } from "./org";
import type {
  Analysis,
  Criticality,
  OrgAsset,
  Reading,
  SignalConfig,
} from "../types";
import { useToast } from "../components/Toast";

const inp = inputCls;
const lab = `block ${labelCls}`;

/** Per-step headline and lead. Step 1 keeps its original wording; 2–5 follow the Paper designs. */
const HEADLINE = [
  "Welcome to Sentry",
  "Add your first equipment",
  "Configure monitoring",
  "Record readings",
  "Sentry analyzes",
];
const every = (d: number) => (d === 1 ? "every day" : `every ${d} days`);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

// Buttons. Paper: 44px tall, radius 8 at 1440; below that the radius the previous layout used is kept.
const radius = "rounded-xl min-[90rem]:rounded-lg";
const PRIMARY = `${btn("primary")} onboarding-primary h-(--spacing-field) gap-2 ${radius}`;
const SECONDARY = `${btn("outline")} h-(--spacing-field) gap-2 px-5 ${radius}`;
// Card: Paper padding 24 at 1440; the previous tighter paddings stay for smaller laptops and short viewports.
const CARD = "card p-6 lg:max-xl:p-5 short:p-5 tight:p-4";

/** Back + primary action row used under the form cards. */
function Actions({
  back,
  children,
}: {
  back?: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-2.5">
      {back && (
        <button type="button" onClick={back} className={SECONDARY}>
          <AnimatedIcon icon={ArrowLeftIcon} aria-hidden />
          Back
        </button>
      )}
      {children}
    </div>
  );
}

function Frame({
  step,
  lead,
  summaries,
  children,
}: {
  step: number;
  lead: string;
  /** What each finished step produced, shown under its title in the step list. */
  summaries: (string | undefined)[];
  children: React.ReactNode;
}) {
  const first = step === 1;
  return (
    <div className="mx-auto w-full max-w-[69rem] min-[1400px]:max-w-[66.5rem] px-4 pt-4 md:pt-10 lg:pt-14 lg:max-[1339px]:px-4 short:pt-7 tight:pt-3">
      <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:gap-x-[clamp(3rem,calc(7vw-1.4rem),4.5rem)] min-[1400px]:!grid-cols-[minmax(0,440px)_minmax(0,1fr)] min-[1400px]:!gap-x-18 lg:grid-rows-[auto_1fr] lg:items-start short:gap-y-6">
        <div className="lg:col-start-1 lg:row-start-1">
          {/* <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.08em] text-accent lg:max-[1339px]:text-xxs min-[90rem]:font-semibold min-[90rem]:tracking-[0.06em]">
            <span
              aria-hidden
              className="size-1.5 shrink-0 rounded-full bg-accent"
            />
            Step {step} of {LAST_STEP} · {SETUP_STEPS[step - 1].title}
          </p> */}
          <h1 className="mt-4 text-[2.25rem] font-medium leading-[1.05] tracking-[-0.035em] text-text sm:text-[2.75rem] lg:max-[1399px]:text-[2.2rem] min-[90rem]:mt-5 min-[90rem]:text-[2.75rem] min-[90rem]:leading-[52px] short:mt-3">
            {HEADLINE[step - 1]}
          </h1>
          <p className="mt-5 max-w-110 text-md leading-6 text-text-secondary max-[1339px]:text-sm short:mt-4">
            {lead}
          </p>
        </div>

        <ol
          aria-label="Setup steps"
          className="order-3 lg:col-start-1 lg:row-start-2 lg:mt-4 min-[90rem]:mt-0 short:mt-0"
        >
          {SETUP_STEPS.map((s, i) => {
            const n = i + 1,
              isCurrent = n === step,
              done = n < step;
            return (
              <li
                key={s.id}
                aria-current={isCurrent ? "step" : undefined}
                className="relative flex gap-4 pb-7 last:pb-0 min-[90rem]:pb-[22px] min-[90rem]:last:pb-0 short:pb-5 tight:pb-4"
              >
                {i < SETUP_STEPS.length - 1 && (
                  <span
                    aria-hidden
                    className={`absolute bottom-0 left-3 top-2 w-px -translate-x-1/2 min-[90rem]:bottom-0 min-[90rem]:!top-[30px] ${done ? "bg-[#735ee9]" : "bg-border"}`}
                  />
                )}
                <span
                  className={`relative grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold ${isCurrent ? "border-text bg-text text-bg" : done ? "border-fill bg-fill text-text" : "border-border-strong bg-bg text-text-secondary"}`}
                >
                  {done ? (
                    <Check aria-hidden className="size-3" strokeWidth={2.5} />
                  ) : (
                    n
                  )}
                </span>
                <div className="min-w-0 pt-0.5 min-[90rem]:pt-0">
                  <div
                    className={`text-sm min-[90rem]:leading-6 ${isCurrent ? "font-medium text-text" : done ? "font-medium text-text-secondary" : "font-medium text-text-label"}`}
                  >
                    {s.title}
                  </div>
                  <div className="mt-1.5 text-sm text-text-secondary min-[90rem]:mt-0.5 min-[90rem]:leading-4 min-[90rem]:text-text-muted">
                    {(done && summaries[i]) || s.desc}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="order-2 grid gap-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 short:[--spacing-field:2.5rem]">
          {children}
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- Step 1 */

function OrgStep({
  editing,
  onDone,
}: {
  editing: boolean;
  onDone: () => void;
}) {
  const { createOrg, updateOrg, enterDemo, user, org, memberships } =
    useWorkspace();
  // First-time setup only: someone who already owns another organization has been through this.
  const accountName =
    user && !memberships.some((m) => m.role === "Owner" && m.orgId !== org?.id)
      ? user.name
      : "";
  const [f, setF] = useState(() => ({
    // Undefined until typed in, so the account name can arrive late without ever replacing what was typed.
    ownerName: org?.ownerName as string | undefined,
    name: org?.name ?? "",
    industry: org?.industry ?? INDUSTRIES[0],
    location: org?.location ?? "",
    timezone: org?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  }));
  const [tzErr, setTzErr] = useState(false);
  const ownerName = f.ownerName ?? accountName;
  const set =
    (k: string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setF({ ...f, [k]: e.target.value });
  return (
    <div className={CARD}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!isValidTimeZone(f.timezone)) return setTzErr(true);
          if (editing && org) {
            updateOrg({ ...org, ...f, ownerName });
            onDone();
          } else createOrg({ ...f, ownerName });
        }}
        className="space-y-4.5 short:space-y-3.5 tight:space-y-3"
      >
        <label className={lab}>
          Your name
          <input
            value={ownerName}
            onChange={set("ownerName")}
            placeholder="Amara Okafor"
            autoComplete="name"
            className={inp}
          />
        </label>
        <label className={lab}>
          Organization name
          <input
            required
            value={f.name}
            onChange={set("name")}
            placeholder="Calder Valley Utilities"
            autoComplete="organization"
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
            placeholder="Plant 2, Ikeja, Lagos"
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
            aria-invalid={tzErr || undefined}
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
        <button className={`${PRIMARY} w-full min-[90rem]:mt-1`}>
          {editing ? "Save and continue" : "Create workspace"}
          <AnimatedIcon icon={ArrowRightIcon} aria-hidden />
        </button>
      </form>
      {!editing && (
        <div className="mt-6 space-y-2 border-t border-border pt-5 min-[90rem]:mt-[18px] min-[90rem]:space-y-2.5 min-[90rem]:pt-[18px] short:mt-4 short:pt-4 tight:mt-3 tight:space-y-1.5 tight:pt-3">
          <p className="text-sm text-text-secondary">
            Just looking?{" "}
            <button
              type="button"
              onClick={enterDemo}
              title="Fictional Northfield Energy Complex, 1,248 assets"
              className="font-semibold text-text cursor-pointer underline underline-offset-2"
            >
              Explore the demo workspace
            </button>{" "}
            first.
          </p>
          {!user && (
            <p className="text-xs text-text-muted">
              Want your data stored on the server and shared with your team?{" "}
              <Link to="/login" className="underline underline-offset-2">
                Sign in or create an account
              </Link>
              . Without one, data stays in this browser.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- Step 2 */

const BLANK: EquipmentDraft = {
  name: "",
  id: "",
  manufacturer: "",
  model: "",
  serial: "",
  location: "",
  system: "",
  type: "Pump",
  criticality: "Medium",
};

function EquipmentStep({
  ob,
  draft,
  back,
  next,
}: {
  ob: Onboarding;
  draft?: EquipmentDraft;
  back: () => void;
  next: () => void;
}) {
  const { assets } = useWorkspace();
  const [f, setF] = useState<EquipmentDraft>(draft ?? BLANK);
  const toast = useToast();
  const t =
    (k: keyof EquipmentDraft) => (e: React.ChangeEvent<HTMLInputElement>) =>
      setF({ ...f, [k]: e.target.value });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const id = f.id.trim();
    if (assets.some((a) => a.id.toLowerCase() === id.toLowerCase()))
      return void toast.error(`An asset with ID ${id} already exists.`);
    // The asset itself is registered with its monitoring plan in step 3; keep what was typed until then.
    ob.advance(3, { draft: { ...f, id, name: f.name.trim() } });
    next();
  };
  return (
    <form
      onSubmit={submit}
      className={`${CARD} grid gap-[18px] sm:grid-cols-2`}
    >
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
          value={f.type}
          onChange={(v) => setF({ ...f, type: v })}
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
          placeholder="Grundfos"
        />
      </label>
      <label className={lab}>
        Model
        <input
          value={f.model}
          onChange={t("model")}
          className={inp}
          placeholder="CR 32-4"
        />
      </label>
      <label className={lab}>
        Serial number
        <input
          value={f.serial}
          onChange={t("serial")}
          className={inp}
          placeholder="SN-482913"
        />
      </label>
      <label className={lab}>
        Location
        <input
          value={f.location}
          onChange={t("location")}
          className={inp}
          placeholder="Plant 2, Bay 3"
        />
      </label>
      <label className={lab}>
        System / department
        <input
          value={f.system}
          onChange={t("system")}
          className={inp}
          placeholder="Cooling water"
        />
      </label>
      <label className={`${lab} sm:col-span-2`}>
        Criticality
        <Select
          value={f.criticality}
          onChange={(v) => setF({ ...f, criticality: v })}
          options={toOptions<Criticality>([
            "Low",
            "Medium",
            "High",
            "Critical",
          ])}
          className="mt-2 w-full"
        />
        <span className={`${hintCls} mt-2 block`}>{CRITICALITY_HELP}</span>
      </label>
      <div className="border-t border-border pt-[18px] sm:col-span-2">
        <Actions back={back}>
          <button className={`${PRIMARY} flex-1`}>
            Add asset
            <AnimatedIcon icon={ArrowRightIcon} aria-hidden />
          </button>
        </Actions>
      </div>
    </form>
  );
}

/* ----------------------------------------------------------------- Step 3 */

type Sig = SignalConfig & { on: boolean };

function MonitoringStep({
  ob,
  draft,
  asset,
  back,
  next,
}: {
  ob: Onboarding;
  draft?: EquipmentDraft;
  asset?: OrgAsset;
  back: () => void;
  next: () => void;
}) {
  const ws = useWorkspace();
  const type = asset?.type ?? draft!.type,
    crit = asset?.criticality ?? draft!.criticality;
  const [sigs, setSigs] = useState<Sig[]>(() => {
    const defaults = EQUIPMENT[type].signals();
    if (!asset) return defaults.map((s) => ({ ...s, on: true }));
    // Revisiting the plan after the asset exists: its current readings are on, the other defaults are offered off.
    return [
      ...asset.signals.map((s) => ({ ...s, on: true })),
      ...defaults
        .filter((d) => !asset.signals.some((s) => s.name === d.name))
        .map((s) => ({ ...s, on: false })),
    ];
  });
  const rec = recommendInterval(type, crit);
  const [ov, setOv] = useState<number | null>(null),
    toast = useToast(),
    [busy, setBusy] = useState(false);
  const interval = asset ? asset.intervalDays : (ov ?? rec.days);
  const patch = (i: number, p: Partial<Sig>) =>
    setSigs(sigs.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const signals = sigs.filter((s) => s.on).map(({ on: _o, ...s }) => s);
    if (!signals.length)
      return void toast.error("Select at least one reading to monitor.");
    setBusy(true);
    try {
      if (asset) await ws.updateSignals(asset.id, signals);
      else {
        const d = draft!;
        await ws.addAsset({
          id: d.id,
          name: d.name,
          manufacturer: d.manufacturer,
          model: d.model,
          serial: d.serial,
          location: d.location,
          system: d.system,
          type: d.type,
          criticality: d.criticality,
          signals,
          intervalDays: interval,
        });
        ob.advance(4, { assetId: d.id });
      }
      next();
    } catch {
      /* the error banner shows the reason; stay on this step */
    }
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <section className={CARD}>
        <h2 className="text-[15px] font-medium leading-5 text-text">
          Recommended readings
        </h2>
        <p className="mt-1 text-xs text-text-muted">
          Starting ranges are generic defaults for {type.toLowerCase()}s. Edit
          them to match the manufacturer's specification.
        </p>
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_96px_96px] gap-x-2.5 min-[90rem]:mt-[15px] text-xs font-medium uppercase tracking-[0.04em] text-text-muted">
          <span>Reading</span>
          <span>Min</span>
          <span>Max</span>
        </div>
        <div className="mt-2 grid gap-2.5 min-[90rem]:mt-3.5">
          {sigs.map((s, i) => (
            <div
              key={s.name}
              className="grid grid-cols-[minmax(0,1fr)_96px_96px] items-center gap-x-2.5 text-sm"
            >
              <label className="flex items-center gap-2.5 text-text">
                <input
                  type="checkbox"
                  checked={s.on}
                  onChange={(e) => patch(i, { on: e.target.checked })}
                />
                <span className="font-medium">{s.name}</span>
                <span className="text-xs text-text-muted">{s.unit}</span>
              </label>
              <input
                aria-label={`${s.name} minimum`}
                type="number"
                step="any"
                value={s.lo}
                onChange={(e) => patch(i, { lo: +e.target.value })}
                className="field tabular-nums"
              />
              <input
                aria-label={`${s.name} maximum`}
                type="number"
                step="any"
                value={s.hi}
                onChange={(e) => patch(i, { hi: +e.target.value })}
                className="field tabular-nums"
              />
            </div>
          ))}
        </div>
      </section>
      <section className={CARD}>
        <h2 className="text-[15px] font-medium leading-5 text-text">
          Recommended reading frequency: {every(rec.days)}
        </h2>
        <p className="mt-1 text-xs text-text-muted">{rec.reason}</p>
        <label className={`${lab} mt-4 max-w-[300px]`}>
          Reading interval
          <Select
            value={String(interval)}
            onChange={(v) => setOv(+v)}
            disabled={!!asset}
            options={[1, 2, 3, 5, 7, 14].map((d) => ({
              value: String(d),
              label: `${d === 1 ? "Every day" : `Every ${d} days`}${d === rec.days ? " (recommended)" : ""}`,
            }))}
            className="mt-2 w-full"
          />
          {asset && (
            <span className={`${hintCls} mt-2 block`}>
              The reading frequency was set when the asset was added.
            </span>
          )}
        </label>
      </section>
      <Actions back={back}>
        <button disabled={busy} className={`${PRIMARY} flex-1`}>
          Save monitoring plan
          <AnimatedIcon icon={ArrowRightIcon} aria-hidden />
        </button>
      </Actions>
    </form>
  );
}

/* ----------------------------------------------------------------- Step 4 */

function ReadingsStep({
  ob,
  asset,
  readings,
  back,
  next,
}: {
  ob: Onboarding;
  asset: OrgAsset;
  readings: Reading[];
  back: () => void;
  next: () => void;
}) {
  const { submitReading } = useWorkspace();
  const [vals, setVals] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false),
    [importing, setImporting] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const v: Record<string, number> = {};
    for (const s of asset.signals)
      if (vals[s.name] !== "" && vals[s.name] != null)
        v[s.name] = +vals[s.name];
    if (!Object.keys(v).length) return;
    setBusy(true);
    try {
      await submitReading(asset.id, v);
      ob.advance(5);
      next();
    } catch {
      /* the error banner shows the reason */
    }
    setBusy(false);
  };
  const entered = Object.values(vals).some((x) => x !== "");
  return (
    <>
      <form onSubmit={submit} className={CARD}>
        <h2 className="text-[15px] font-medium leading-5 text-text">
          Your first reading is ready.
        </h2>
        <p className="mt-1 text-xs text-text-muted">
          {asset.id} · {asset.name} · {asset.type} · {asset.criticality}{" "}
          criticality · {asset.lifecycle}
        </p>
        <div className="mt-4 grid gap-x-4 gap-y-[18px] min-[90rem]:mt-[19px] sm:grid-cols-2">
          {asset.signals.map((s) => (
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
              <span className={`${hintCls} mt-2 block`}>
                Expected {s.lo}–{s.hi}
              </span>
            </label>
          ))}
        </div>
        <button
          disabled={busy || !entered || asset.lifecycle !== "Active"}
          className={`${PRIMARY} mt-5 w-full`}
        >
          {busy ? "Analyzing…" : "Submit readings"}
          {!busy && <AnimatedIcon icon={ArrowRightIcon} aria-hidden />}
        </button>
      </form>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[20px] border border-dashed border-border-strong bg-bg p-5">
        <span
          aria-hidden
          className="grid size-10 shrink-0 place-items-center rounded-lg bg-fill text-icon"
        >
          <Upload className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-text">
            Have past measurements?
          </div>
          <div className="mt-0.5 text-xs text-text-muted">
            Import a CSV to give Sentry history to learn from.
          </div>
        </div>
        <button
          type="button"
          onClick={() => setImporting(true)}
          className={`${btn("outline")} h-control-md`}
        >
          Import CSV
        </button>
      </div>
      <Modal
        open={importing}
        title="Import readings (CSV)"
        onClose={() => setImporting(false)}
      >
        <ImportReadings defaultOpen />
      </Modal>
      <Actions back={back}>
        {readings.length > 0 && (
          <button
            type="button"
            onClick={() => {
              ob.advance(5);
              next();
            }}
            className={`${PRIMARY} flex-1`}
          >
            Continue to Sentry analysis ({plural(readings.length, "reading")}{" "}
            recorded)
            <AnimatedIcon icon={ArrowRightIcon} aria-hidden />
          </button>
        )}
      </Actions>
    </>
  );
}

/* ----------------------------------------------------------------- Step 5 */

const DOT: Record<string, string> = {
  Normal: "bg-success-solid",
  Monitor: "bg-accent",
  "Investigation recommended": "bg-warning-solid",
  "Maintenance recommended": "bg-warning-solid",
  "High risk": "bg-error",
  Critical: "bg-error",
};

/** The first assessment, from the same analysis the Readings page shows after a submission (see ReadingEntry). */
function AnalysisStep({
  asset,
  an,
  last,
  again,
  finish,
}: {
  asset: OrgAsset;
  an?: Analysis;
  last?: Reading;
  again: () => void;
  finish: () => void;
}) {
  const days = an ? Math.round((an.nextReadingDue - Date.now()) / 864e5) : 0;
  return (
    <>
      <section role="status" className={`${CARD} grid gap-4 short:gap-3`}>
        {an && last ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <h2 className="text-[15px] font-medium leading-5 text-text">
                Sentry assessment
              </h2>
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`badge h-6 gap-1.5 rounded-full px-2.5 ${tone(an.status)}`}
                >
                  <span
                    aria-hidden
                    className={`size-1.5 rounded-full ${DOT[an.status] ?? "bg-accent"}`}
                  />
                  {an.status}
                </span>
                <span className="text-xs text-text-muted">
                  Risk: {an.riskLevel} · {an.dataSufficiency}
                </span>
              </div>
            </div>
            <ul className="divide-y divide-border border-y border-border text-sm">
              {asset.signals
                .filter((s) => last.values[s.name] != null)
                .map((s) => {
                  const v = last.values[s.name],
                    ok = v >= s.lo && v <= s.hi;
                  return (
                    <li
                      key={s.name}
                      className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3"
                    >
                      <span className="flex items-baseline gap-2">
                        <span className="font-medium text-text">{s.name}</span>
                        <span className="tabular-nums text-text-secondary">
                          {v} {s.unit}
                        </span>
                      </span>
                      <span
                        className={`text-xs ${ok ? "text-success" : "text-warning"}`}
                      >
                        {ok ? "Within" : "Outside"} expected range ({s.lo}–
                        {s.hi})
                      </span>
                    </li>
                  );
                })}
            </ul>
            <div className="space-y-1.5 text-sm leading-5 text-text">
              {an.findings.map((f) => (
                <p key={f}>• {f}</p>
              ))}
              <p>
                <b className="font-semibold">Recommended:</b>{" "}
                {an.recommendedAction}
              </p>
            </div>
            <p className="text-xs text-text-muted">
              Next reading recommended{" "}
              {days >= 1
                ? `in ${plural(days, "day")}`
                : when(an.nextReadingDue)}
              .{" "}
              {an.dataSufficiency === "Insufficient history" &&
                "Trend analysis starts once a few readings are recorded."}
            </p>
          </>
        ) : (
          <p className="text-sm text-text-secondary">
            Record a reading to see Sentry's first assessment.
          </p>
        )}
      </section>
      <Actions>
        <button type="button" onClick={again} className={SECONDARY}>
          Record another reading
        </button>
        <button type="button" onClick={finish} className={`${PRIMARY} flex-1`}>
          Go to Overview
          <AnimatedIcon icon={ArrowRightIcon} aria-hidden />
        </button>
      </Actions>
    </>
  );
}

/* ------------------------------------------------------------------- Flow */

/**
 * The five-step first-run experience, rendered by the Overview page until the user clicks "Go to Overview" on step 5.
 * `ob.step` is how far the workspace has got (persisted); `view` only lets Back / "Record another reading" revisit
 * an earlier screen without losing that progress.
 */
export function OnboardingFlow() {
  const ws = useWorkspace(),
    ob = useOnboarding(),
    [view, setView] = useState<number | null>(null);
  const shown = view ?? ob.step,
    draft = ob.record?.draft,
    asset = ob.asset,
    mine = asset ? ws.readings.filter((r) => r.assetId === asset.id) : [];
  const nm = asset?.name ?? draft?.name ?? "your equipment";
  const go = (n: number | null) => {
    setView(n);
    window.scrollTo({ top: 0 });
  };
  const summaries: (string | undefined)[] = [
    ws.org ? `${ws.org.name} · ${ws.org.timezone}` : undefined,
    asset || draft
      ? `${asset?.name ?? draft!.name} · ${asset?.id ?? draft!.id}`
      : undefined,
    asset
      ? `${plural(asset.signals.length, "reading")} · ${every(asset.intervalDays)}`
      : undefined,
    mine.length ? `${plural(mine.length, "reading")} recorded` : undefined,
  ];
  const leads = [
    "Let's set up your maintenance monitoring workspace. It takes about two minutes, and you can change everything later.",
    "Register the first asset you want to keep watch over. Sentry suggests readings and a schedule from its type and criticality.",
    `Choose which readings Sentry watches for ${nm} and how often you'll record them. Defaults are a starting point; adjust them to the manufacturer's specification.`,
    `Enter your first measurements for ${nm}. You can leave any reading blank, or import a CSV to bring in history.`,
    `Your first reading is in. Here is Sentry's first assessment of ${nm}. Trends and early warnings surface as more readings arrive.`,
  ];
  // Keyed by step so each screen starts with fresh form state.
  return (
    <Frame
      key={shown}
      step={shown}
      lead={leads[shown - 1]}
      summaries={summaries}
    >
      {shown === 1 && <OrgStep editing={!!ws.org} onDone={() => go(null)} />}
      {shown === 2 && (
        <EquipmentStep
          ob={ob}
          draft={draft}
          back={() => go(1)}
          next={() => go(null)}
        />
      )}
      {shown === 3 && (draft || asset) && (
        <MonitoringStep
          ob={ob}
          draft={draft}
          asset={asset}
          back={() => go(2)}
          next={() => go(null)}
        />
      )}
      {shown === 4 && asset && (
        <ReadingsStep
          ob={ob}
          asset={asset}
          readings={mine}
          back={() => go(3)}
          next={() => go(null)}
        />
      )}
      {shown === 5 && asset && (
        <AnalysisStep
          asset={asset}
          an={ws.analyses[asset.id]}
          last={mine[mine.length - 1]}
          again={() => go(4)}
          finish={() => {
            ob.finish();
            window.scrollTo({ top: 0 });
          }}
        />
      )}
    </Frame>
  );
}
