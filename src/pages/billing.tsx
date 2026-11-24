import { useState } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { Alert, Badge, btn, Card, PageHeader, thCls, tdCls } from "../components/ui";
import Modal, { ModalFooter } from "../components/Modal";
import { ModalIllustration } from "../components/ModalIllustration";
import { useWorkspace } from "../app/workspace";
import {
  formatLimit,
  formatPrice,
  hasRoom,
  LIMIT_ROWS,
  PAYMENTS_CONNECTED,
  PLAN_IDS,
  PLAN_LIST,
  type Plan,
} from "../data/plans";

const rank = (p: Plan) => PLAN_IDS.indexOf(p.id);

function Usage({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const full = !hasRoom(limit, used);
  return (
    <div className="min-w-[200px] flex-1">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-text-secondary">{label}</span>
        <span className="font-medium tabular-nums text-text">
          {used} of {formatLimit(limit)}
        </span>
      </div>
      {limit !== null && (
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={Math.min(used, limit)}
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-fill-pressed"
        >
          <div
            className={`h-full rounded-full ${full ? "bg-fill" : "bg-fill"}`}
            style={{ width: `${Math.min(100, (used / limit) * 100)}%` }}
          />
        </div>
      )}
    </div>
  );
}

function PlanCard({
  plan,
  current,
  onChoose,
}: {
  plan: Plan;
  current: Plan;
  onChoose: (p: Plan) => void;
}) {
  const isCurrent = plan.id === current.id,
    up = rank(plan) > rank(current);
  return (
    <section
      aria-labelledby={`plan-${plan.id}`}
      className={`card flex flex-col p-5 ${isCurrent ? "border-border-strong bg-bg-subtle" : ""}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id={`plan-${plan.id}`} className="text-md font-medium text-text">
          {plan.name}
        </h3>
        {isCurrent ? (
          <Badge tone="success">Current</Badge>
        ) : plan.recommended ? (
          <Badge tone="info">Popular</Badge>
        ) : null}
      </div>
      <div className="mt-3 flex items-baseline gap-1">
        <span className="text-lg font-medium tabular-nums text-text">
          {formatPrice(plan.monthlyPrice)}
        </span>
        {plan.monthlyPrice > 0 && (
          <span className="text-sm text-text-secondary">/month</span>
        )}
      </div>
      <p className="mt-1 text-sm text-text-secondary">{plan.tagline}</p>

      <ul className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
        {LIMIT_ROWS.map((r) => (
          <li key={r.key} className="flex items-start gap-2 font-medium text-text">
            <Check aria-hidden className="mt-px size-icon-lg shrink-0 text-accent" />
            {r.detail(plan.limits[r.key])}
          </li>
        ))}
        {plan.highlights.map((h) => (
          <li key={h} className="flex items-start gap-2 text-text-secondary">
            <Check aria-hidden className="mt-px size-icon-lg shrink-0 text-icon" />
            {h}
          </li>
        ))}
      </ul>

      <div className="mt-auto pt-5">
        <button
          type="button"
          disabled={isCurrent}
          onClick={() => onChoose(plan)}
          className={`${btn(up && plan.recommended ? "primary" : "outline")} w-full`}
        >
          {isCurrent
            ? "Current plan"
            : up
              ? `Upgrade to ${plan.name}`
              : `Switch to ${plan.name}`}
        </button>
      </div>
    </section>
  );
}

export function Billing() {
  const ws = useWorkspace(),
    current = ws.planInfo,
    [target, setTarget] = useState<Plan | null>(null),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState(""),
    [done, setDone] = useState("");

  const confirm = async () => {
    if (!target) return;
    setBusy(true);
    setErr("");
    const msg = await ws.setPlan(target.id);
    setBusy(false);
    if (msg) return setErr(msg);
    setDone(`You're now on the ${target.name} plan.`);
    setTarget(null);
  };
  const choose = (p: Plan) => {
    setErr("");
    setDone("");
    setTarget(p);
  };
  const going = target ? (rank(target) > rank(current) ? "Upgrade" : "Change") : "";

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title="Billing" meta={<span>Plans, limits and usage</span>} />

      {done && (
        <Alert tone="success" role="status" className="mb-4">
          {done}
        </Alert>
      )}
      {!ws.user && (
        <Alert tone="info" className="mb-4">
          You're in local mode, so this plan is stored in this browser only.{" "}
          <Link to="/login" className="underline underline-offset-2">
            Sign in
          </Link>{" "}
          to keep it with your account.
        </Alert>
      )}

      <Card
        title="Current plan"
        titleId="current-plan"
        sub={`${current.name}: ${current.tagline}`}
        actions={<Badge tone="success">{current.name}</Badge>}
        className="mb-6"
      >
        <div className="flex flex-wrap gap-x-10 gap-y-4">
          <Usage
            label="Organizations you own"
            used={ws.usage.organizations}
            limit={current.limits.organizations}
          />
          {ws.org && (
            <Usage
              label={`People in ${ws.org.name}`}
              used={ws.usage.members}
              limit={ws.usage.memberPlan.limits.members}
            />
          )}
        </div>
      </Card>

      <h2 className="text-md font-medium text-text">Plans</h2>
      <p className="mb-3 text-sm text-text-secondary">
        Priced by the month. Limits apply to the organizations you own.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {PLAN_LIST.map((p) => (
          <PlanCard key={p.id} plan={p} current={current} onChoose={choose} />
        ))}
      </div>

      {/* <h2 className="mt-8 text-md font-medium text-text">Compare plans</h2>
      <p className="mb-3 text-sm text-text-secondary">
        What each plan lets you create.
      </p>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr className="bg-bg-subtle">
              <th scope="col" className={thCls}>
                <span className="sr-only">Feature</span>
              </th>
              {PLAN_LIST.map((p) => (
                <th key={p.id} scope="col" className={thCls}>
                  {p.name}
                  {p.id === current.id && " (current)"}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            <tr>
              <th scope="row" className={`${tdCls} text-left font-medium text-text`}>
                Price per month
              </th>
              {PLAN_LIST.map((p) => (
                <td key={p.id} className={`${tdCls} tabular-nums text-text`}>
                  {formatPrice(p.monthlyPrice)}
                </td>
              ))}
            </tr>
            {LIMIT_ROWS.map((r) => (
              <tr key={r.key}>
                <th scope="row" className={`${tdCls} text-left font-medium text-text`}>
                  {r.label}
                </th>
                {PLAN_LIST.map((p) => (
                  <td key={p.id} className={`${tdCls} text-text`}>
                    <span className="tabular-nums">{formatLimit(p.limits[r.key])}</span>
                    {r.key === "members" && p.limits.members !== null && (
                      <span className="block text-xs text-text-muted">
                        Owner + {p.limits.members - 1} more
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div> */}

      <Modal
        open={!!target}
        title={target ? `${going} to ${target.name}` : ""}
        onClose={() => !busy && setTarget(null)}
      >
        {target && (
          <>
            <ModalIllustration name={`plan-${target.id}`} className="mb-3" />
            <p className="text-sm text-text-secondary max-w-[340px] text-center mx-auto">
              {target.name} is {formatPrice(target.monthlyPrice)}
              {target.monthlyPrice > 0 && " per month"}. It includes{" "}
              {LIMIT_ROWS.map((r) => r.detail(target.limits[r.key]).toLowerCase()).join(" and ")}
            </p>
            {!PAYMENTS_CONNECTED && (
              <Alert tone="neutral" className="mt-3">
                Payments aren't connected yet, so this changes your plan right
                away and nothing is charged.
              </Alert>
            )}
            {err && (
              <Alert tone="error" role="alert" className="mt-3">
                {err}
              </Alert>
            )}
            <ModalFooter>
              <button
                type="button"
                disabled={busy}
                onClick={() => setTarget(null)}
                className={btn("outline")}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={confirm}
                className={btn("primary")}
              >
                {busy ? "Working..." : `Confirm ${target.name}`}
              </button>
            </ModalFooter>
          </>
        )}
      </Modal>
    </div>
  );
}
