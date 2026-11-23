import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Check, Lock, Plus } from "lucide-react";
import AnimatedIcon from "./AnimatedIcon";
import { ChevronDownIcon } from "./animatedIcons";
import OrgMark from "./OrgMark";
import { Badge, btn } from "./ui";
import { useWorkspace } from "../app/workspace";
import { formatLimit, hasRoom, nextPlan, type Plan } from "../data/plans";

/** "1 of 2" / "3 of Unlimited" with a thin meter that turns amber when the limit is reached. */
function Meter({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number | null;
}) {
  const full = !hasRoom(limit, used);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-xs">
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
          className="mt-1.5 h-1 overflow-hidden rounded-full bg-fill-pressed"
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

/** What a step up buys, in the units the plans are limited by. */
const perk = (p: Plan) =>
  `${p.limits.organizations === null ? "Unlimited" : `Up to ${p.limits.organizations}`} organizations and ${p.limits.members === null ? "unlimited people" : `${p.limits.members} people`} in each.`;

/**
 * Organization switcher in the top bar: current organization and plan, the organizations to switch to, plan usage,
 * and either "New organization" or, when the plan's organization limit is reached, an upgrade prompt that leads to
 * the Billing page. Limits come from the plan config (src/data/plans.ts); nothing here hardcodes a number.
 */
export default function OrgSwitcher() {
  const ws = useWorkspace(),
    nav = useNavigate(),
    loc = useLocation(),
    [open, setOpen] = useState(false),
    root = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    panelId = useId();
  const org = ws.org;
  const close = (refocus = false) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };

  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  if (!org) return null;
  const plan = ws.planInfo,
    next = nextPlan(plan.id),
    { organizations, members, memberPlan } = ws.usage,
    others = ws.orgs.filter((o) => o.id !== org.id);

  return (
    <div
      ref={root}
      className="relative min-w-0"
      onBlur={(e) => {
        // Tabbing out of the switcher closes it.
        if (open && !root.current?.contains(e.relatedTarget as Node | null))
          setOpen(false);
      }}
    >
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          ref={trigger}
          aria-label="Organization"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() => setOpen((o) => !o)}
          className="relative flex h-control-md max-w-[240px] cursor-pointer items-center rounded-md border border-transparent bg-transparent pl-2 pr-6 text-left text-md font-semibold text-text hover:bg-fill sm:max-w-xs"
        >
          <span className="truncate">{org.name}</span>
          <AnimatedIcon
            icon={ChevronDownIcon}
            className={`pointer-events-none absolute right-1.5 top-1/2 size-icon-sm -translate-y-1/2 text-icon transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
        <Badge className="max-sm:hidden">{plan.name}</Badge>
      </div>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Organizations and plan"
          className="z-50 w-80 overflow-hidden rounded-xl font-normal border border-border bg-bg shadow-popover max-sm:fixed max-sm:inset-x-5 max-sm:top-14 max-sm:w-auto sm:absolute sm:left-0 sm:top-full sm:mt-1.5"
        >
          <div className="p-2">
            <div className="px-2 pb-1 pt-1.5 text-xs font-medium text-text-muted">
              Organizations
            </div>
            <div className="flex items-center gap-2.5 rounded-md bg-fill px-2 py-1.5">
              <span
                aria-hidden
                className="grid size-6 shrink-0 place-items-center rounded-[7px] bg-bg"
              >
                <OrgMark name={org.name} className="size-3.5" />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-text">
                {org.name}
              </span>
              <Badge className="bg-bg">{plan.name}</Badge>
              <Check
                aria-label="Current organization"
                role="img"
                className="size-icon-sm shrink-0 text-accent"
              />
            </div>
            {others.length > 0 && (
              <ul
                aria-label="Switch organization"
                className="mt-0.5 max-h-44 overflow-y-auto overscroll-contain"
              >
                {others.map((o) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      onClick={() => {
                        close(true);
                        ws.switchOrg(o.id);
                      }}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm text-text-label hover:bg-fill hover:text-text"
                    >
                      <span
                        aria-hidden
                        className="grid size-6 shrink-0 place-items-center rounded-[7px] bg-fill text-text"
                      >
                        <OrgMark name={o.name} className="size-3.5" />
                      </span>
                      <span className="min-w-0 flex-1 truncate">{o.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-3 border-t border-border px-3.5 py-3">
            <Meter
              label="Organizations"
              used={organizations}
              limit={plan.limits.organizations}
            />
            <Meter
              label="People in this organization"
              used={members}
              limit={memberPlan.limits.members}
            />
          </div>

          <div className="space-y-2 border-t border-border p-2">
            {ws.canCreateOrg ? (
              <button
                type="button"
                onClick={() => {
                  close();
                  ws.newOrg();
                  nav("/");
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm font-medium text-text hover:bg-fill"
              >
                <Plus aria-hidden className="size-icon-lg text-icon" />
                New organization
              </button>
            ) : (
              <div
                aria-disabled="true"
                className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-text-muted"
              >
                <Lock aria-hidden className="size-icon-lg shrink-0" />
                <span className="min-w-0">
                  <span className="block font-medium">New organization</span>
                  <span className="block text-xs">
                    {plan.name} plan limit reached ({organizations} of{" "}
                    {formatLimit(plan.limits.organizations)})
                  </span>
                </span>
              </div>
            )}

            {(next || !ws.canCreateOrg) && (
              <div className="rounded-lg border border-border bg-bg-subtle p-3">
                <div className="text-sm font-medium text-text">
                  {next
                    ? `Upgrade to ${next.name}`
                    : "Organization limit reached"}
                </div>
                <p className="mt-1 text-xs text-text-secondary">
                  {next
                    ? ws.canCreateOrg
                      ? perk(next)
                      : `The ${plan.name} plan includes ${plan.limits.organizations} organization${plan.limits.organizations === 1 ? "" : "s"}. ${perk(next)}`
                    : `The ${plan.name} plan is our largest. Contact us if you need more.`}
                </p>
                {next && (
                  <Link
                    to="/billing"
                    onClick={() => close()}
                    className={`${btn("primary", "sm")} mt-3`}
                  >
                    Upgrade
                  </Link>
                )}
              </div>
            )}

            <Link
              to="/billing"
              onClick={() => close()}
              className="block rounded-md px-2 py-1 text-xs text-text-muted underline-offset-2 hover:text-text hover:underline"
            >
              View plans and billing
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
