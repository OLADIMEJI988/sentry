/**
 * Subscription plans: the single source of truth for what each plan allows.
 *
 * Imported by the web app (billing page, organization switcher, settings) and by the API (server/service.ts), so the
 * limits the UI shows are the limits the server enforces. To change a limit, add a plan or add a new kind of limit,
 * edit this file only:
 *
 *  - Change a number  -> edit the plan's `limits`.
 *  - Add a plan       -> add its id to PLAN_IDS and an entry to PLANS (order = display order = upgrade order).
 *  - Add a new limit  -> add the key to `PlanLimits`, give every plan a value, then add a row to `LIMIT_ROWS`
 *                        (comparison table) and enforce it where the limited thing is created.
 *
 * A limit of `null` means unlimited.
 */
export const PLAN_IDS = ["free", "startup", "growth", "enterprise"] as const;
export type PlanId = (typeof PLAN_IDS)[number];
export const DEFAULT_PLAN: PlanId = "free";

export interface PlanLimits {
  /** Organizations one account can own. */
  organizations: number | null;
  /** People in a single organization, the owner included. */
  members: number | null;
}

/** Capabilities a plan switches on or off (as opposed to `limits`, which are quantities). Enforced by the API, not just hidden in the UI. */
export interface PlanFeatures {
  /** Sentry AI chat assistant. Free: off. */
  aiChat: boolean;
}

export interface Plan {
  id: PlanId;
  name: string;
  /** Price per month in `CURRENCY`. 0 is free. */
  monthlyPrice: number;
  tagline: string;
  limits: PlanLimits;
  features: PlanFeatures;
  /** Benefits beyond the enforced limits (display only: nothing in the app gates on these yet). */
  highlights: string[];
  /** Marks the plan the billing page suggests. */
  recommended?: boolean;
}

export const CURRENCY = "USD";
/** False until a payment provider is wired to PUT /api/plan. While false, the billing page says plan changes are not charged. */
export const PAYMENTS_CONNECTED = false;

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    name: "Free",
    monthlyPrice: 0,
    tagline: "For trying Sentry on one site.",
    limits: { organizations: 1, members: 2 },
    features: { aiChat: false },
    highlights: [
      "Unlimited assets and readings",
      "Alerts and investigations",
      "Community support",
    ],
  },
  startup: {
    id: "startup",
    name: "Startup",
    monthlyPrice: 29,
    tagline: "For a small reliability team.",
    limits: { organizations: 3, members: 3 },
    features: { aiChat: true },
    highlights: [
      "Everything in Free",
      "Up to 3 organizations",
      "Sentry AI chat",
      "Email support",
    ],
    recommended: true,
  },
  growth: {
    id: "growth",
    name: "Growth",
    monthlyPrice: 99,
    tagline: "For companies running several sites.",
    limits: { organizations: 10, members: 15 },
    features: { aiChat: true },
    highlights: [
      "Everything in Startup",
      "Sentry AI chat",
      "Role-based access for the whole team",
      "Priority support",
    ],
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    monthlyPrice: 299,
    tagline: "For large fleets and many teams.",
    limits: { organizations: 50, members: 100 },
    features: { aiChat: true },
    highlights: [
      "Everything in Growth",
      "Sentry AI chat",
      "Dedicated onboarding",
      "Named support contact",
    ],
  },
};

/** Plans in display and upgrade order. */
export const PLAN_LIST: Plan[] = PLAN_IDS.map((id) => PLANS[id]);

export const isPlanId = (v: unknown): v is PlanId =>
  typeof v === "string" && (PLAN_IDS as readonly string[]).includes(v);
export const planOf = (id: unknown): Plan =>
  isPlanId(id) ? PLANS[id] : PLANS[DEFAULT_PLAN];
/** The next plan up, or undefined on the top plan. */
export const nextPlan = (id: PlanId): Plan | undefined =>
  PLAN_LIST[PLAN_IDS.indexOf(id) + 1];

/** Whether the plan includes the Sentry AI chat. The one question both the UI and the API ask; never read `features.aiChat` anywhere else. */
export const planHasAi = (plan: Plan | PlanId | null | undefined): boolean =>
  (typeof plan === "string" ? planOf(plan) : (plan ?? planOf(undefined))).features.aiChat;
/** Why the AI chat was refused. Shared so the API and the UI say the same thing. */
export const aiUnavailableMessage = (plan: Plan) =>
  `Sentry AI chat isn't included in the ${plan.name} plan. Upgrade to use it.`;

/** True when `count` more of a limited thing may be added: `used` already in place, `limit` null = unlimited. */
export const hasRoom = (limit: number | null, used: number, adding = 1) =>
  limit === null || used + adding <= limit;
export const formatLimit = (limit: number | null) =>
  limit === null ? "Unlimited" : String(limit);

/** One row of the plan comparison table; add a row here when you add a limit. */
export interface LimitRow {
  key: keyof PlanLimits;
  label: string;
  detail: (limit: number | null) => string;
}
export const LIMIT_ROWS: LimitRow[] = [
  {
    key: "organizations",
    label: "Organizations",
    detail: (n) =>
      n === null
        ? "Unlimited organizations"
        : n === 1
          ? "1 organization"
          : `${n} organizations`,
  },
  {
    key: "members",
    label: "Team members per organization",
    detail: (n) =>
      n === null ? "Unlimited people" : `${n} people (owner + ${n - 1})`,
  },
];

/** Why a limit stopped something. Shared so the API and the UI say the same thing. */
export const orgLimitMessage = (plan: Plan) =>
  `The ${plan.name} plan includes ${plan.limits.organizations === 1 ? "1 organization" : `${plan.limits.organizations} organizations`}. Upgrade to create another.`;
export const memberLimitMessage = (plan: Plan) =>
  `The ${plan.name} plan allows ${plan.limits.members} ${plan.limits.members === 1 ? "person" : "people"} per organization, including the owner. Upgrade to add more team members.`;

/** Why a plan change would be refused: usage that would no longer fit. Empty when the change is allowed. */
export function downgradeBlockers(
  target: Plan,
  usage: { organizations: number; largestOrgMembers: number },
): string[] {
  const out: string[] = [];
  if (!hasRoom(target.limits.organizations, usage.organizations, 0))
    out.push(
      `You own ${usage.organizations} organizations (${target.name} allows ${target.limits.organizations}).`,
    );
  if (!hasRoom(target.limits.members, usage.largestOrgMembers, 0))
    out.push(
      `One has ${usage.largestOrgMembers} people (${target.name} allows ${target.limits.members}).`,
    );
  return out;
}

export const formatPrice = (n: number) =>
  n === 0
    ? "Free"
    : new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: CURRENCY,
        maximumFractionDigits: 0,
      }).format(n);
