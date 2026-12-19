import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import { EmptyIllustration, type EmptyArtName } from "./EmptyIllustrations";
import { createPortal } from "react-dom";
import type { CSSProperties, ReactNode } from "react";
import { useTheme } from "../app/theme";
import type { AssetStatus } from "../types";

/* ---------------------------------------------------------------------------
 * Sentry component primitives. Visual language comes from the Paper file
 * "Dashboard design System"; behaviour lives in the pages that use these.
 * ------------------------------------------------------------------------- */

/** Semantic tone. success/warning/error are operational status; info is the brand accent; neutral covers unavailable/inactive. */
export type Tone = "success" | "warning" | "error" | "info" | "neutral";
export const toneClass: Record<Tone, string> = {
  success: "bg-success-surface text-success",
  warning: "bg-warning-surface text-warning",
  error: "bg-error-surface text-error",
  info: "bg-info-surface text-info",
  neutral: "bg-fill text-text-secondary",
};
const toneDot: Record<Tone, string> = {
  success: "bg-success-solid",
  warning: "bg-warning-solid",
  error: "bg-error",
  info: "bg-accent",
  neutral: "bg-text-disabled",
};

/** Button classes. Usable on <button>, <Link> and <a>; keeps each element's native type and semantics. */
export type BtnVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "danger";
export const btn = (
  variant: BtnVariant = "outline",
  size: "md" | "sm" | "xs" = "md",
  icon = false,
) =>
  `btn btn-${variant}${size === "md" ? "" : ` btn-${size}`}${icon ? " btn-icon" : ""}`;

/** Form field classes. Pair with <label className={labelCls}>Text<input className={inputCls} /></label>. */
export const labelCls = "field-label";
export const hintCls = "field-hint";
export const inputCls = "field mt-2 focus:outline-none focus:ring-2 focus:ring-[#735ee9]/20 focus:border-[#735ee9]/50 cursor-pointer";
export const compactCls = "field field-sm focus:outline-none focus:ring-2 focus:ring-[#735ee9]/20 focus:border-[#735ee9]/50 cursor-pointer";

/** Restrained focus treatment for multi-line inputs: the same 2px ring and border tint the global search uses, without its pointer cursor. */
export const textAreaCls = "field focus:outline-none focus:ring-2 focus:ring-[#735ee9]/20 focus:border-[#735ee9]/50";

/** Table classes: panel radius 20, 40px header on bg-subtle, 11/600 uppercase column heads. */
export const thCls =
  "h-10 px-4 text-left align-middle text-xs font-semibold uppercase text-text-secondary";
export const tdCls = "px-4 py-3 align-middle";
export const rowHover = "hover:bg-bg-subtle focus-within:bg-bg-subtle";

/** Tabs: 13/600, 2px underline on the active tab. Segmented: white thumb on a fill track. */
export const tabListCls =
  "mb-4 flex gap-7 overflow-x-auto border-b border-border";
export const tabCls = (on: boolean) =>
  `-mb-px whitespace-nowrap border-b-2 pb-2.5 pt-1 text-sm font-semibold transition-colors ${on ? "border-text text-text" : "border-transparent text-text-secondary hover:text-text"}`;
export const segTrackCls =
  "relative inline-flex items-center gap-0.5 rounded-md bg-fill p-0.5";
export const segCls = (on: boolean) =>
  `h-control-sm rounded-sm border px-2.5 text-sm tabular-nums transition-colors ${on ? "border-border bg-bg font-semibold text-text" : "border-transparent font-medium text-text-secondary hover:text-text"}`;

export const statusMeta: Record<
  AssetStatus,
  { label: string; dot: string; text: string; bg: string; tone: Tone }
> = {
  normal: {
    label: "Normal",
    dot: "bg-success-solid",
    text: "text-success",
    bg: "bg-success-surface",
    tone: "success",
  },
  investigate: {
    label: "Investigate",
    dot: "bg-warning-solid",
    text: "text-warning",
    bg: "bg-warning-surface",
    tone: "warning",
  },
  critical: {
    label: "Critical",
    dot: "bg-error",
    text: "text-error",
    bg: "bg-error-surface",
    tone: "error",
  },
};
export const StatusDot = ({ status }: { status: AssetStatus }) => (
  <span
    aria-hidden
    className={`inline-block size-[7px] shrink-0 rounded-full ${statusMeta[status].dot}`}
  />
);
export const Badge = ({
  tone = "neutral",
  dot = false,
  children,
  className = "",
}: {
  tone?: Tone;
  dot?: boolean;
  children: ReactNode;
  className?: string;
}) => (
  <span className={`badge ${toneClass[tone]} ${className}`}>
    {dot && (
      <span
        aria-hidden
        className={`size-[7px] shrink-0 rounded-full ${toneDot[tone]}`}
      />
    )}
    {children}
  </span>
);
export const StatusBadge = ({
  status,
  label,
}: {
  status: AssetStatus;
  label?: string;
}) => {
  const m = statusMeta[status];
  return (
    <span className={`badge ${m.bg} ${m.text}`}>
      <StatusDot status={status} />
      {label ?? m.label}
    </span>
  );
};

export const PageHeader = ({
  title,
  meta,
  children,
}: {
  title: string;
  meta?: ReactNode;
  children?: ReactNode;
}) => (
  <header className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
    <div className="min-w-0">
      <h1 className="text-lg font-medium text-text">{title}</h1>
      {meta && (
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-secondary">
          {meta}
        </div>
      )}
    </div>
    {children}
  </header>
);
export const Mono = ({ children }: { children: ReactNode }) => (
  <span className="tabular-nums">{children}</span>
);

/** Titled surface. 20px radius, 45px header with a hairline, body inset 20px. */
export function Card({
  title,
  titleId,
  sub,
  actions,
  children,
  className = "",
  bodyClassName = "p-5",
}: {
  title?: ReactNode;
  titleId?: string;
  sub?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      aria-labelledby={title && titleId ? titleId : undefined}
      className={`card ${className}`}
    >
      {title && (
        <header className="flex min-h-[55px] flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border px-5 py-2.5">
          <div className="min-w-0">
            <h2 id={titleId} className="text-md font-medium text-text">
              {title}
            </h2>
            {sub && <p className="text-sm text-text-secondary">{sub}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

/** Headline figure: Heading 2 (16/20/500) with tabular figures, per the design system's number rule. */
export const Stat = ({
  value,
  label,
  tone = "text-text",
}: {
  value: ReactNode;
  label: string;
  tone?: string;
}) => (
  <>
    <div className="text-sm font-medium text-text-secondary">{label}</div>
    <div className={`mt-1 text-md font-medium tabular-nums ${tone}`}>
      {value}
    </div>
  </>
);

export const alertIcon = {
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
  info: Info,
  neutral: Info,
};
/** Inline alert: radius 12, tinted surface, text and icon in the matching tone. Status never relies on colour alone. */
export function Alert({
  tone = "info",
  title,
  children,
  role,
  className = "",
}: {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  role?: "alert" | "status";
  className?: string;
}) {
  const Icon = alertIcon[tone];
  return (
    <div
      role={role}
      className={`flex gap-3 rounded-xl px-4 py-3 text-sm ${toneClass[tone]} ${className}`}
    >
      <Icon className="mt-px size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        {title && <div className="font-semibold">{title}</div>}
        {children && <div>{children}</div>}
      </div>
    </div>
  );
}

/**
 * Shared empty state: illustration, then heading, then description (and an optional action), centred.
 * `size="sm"` is for empty areas inside a card or table; `bare` drops the card chrome for those cases.
 * Card (non-bare) states `grow`: as a direct child of a page they fill the height left under the header (AppShell's page slot turns flex for them; siblings below, e.g. import panels, keep their place). In grids/blocks `grow` is inert.
 * Without `art` it falls back to the text-only layout. Pass `className="lg:self-stretch"`-style grid
 * classes (or just omit self-start) and the card centres its content in whatever height it is given.
 */
export const EmptyState = ({
  title,
  children,
  className = "",
  art,
  size = "md",
  bare = false,
  action,
}: {
  title: string;
  children?: ReactNode;
  className?: string;
  art?: EmptyArtName;
  size?: "md" | "sm";
  bare?: boolean;
  action?: ReactNode;
}) => (
  <div
    data-empty-state={bare ? undefined : ""}
    className={`${bare ? "" : "card grow"} flex flex-col items-center justify-center px-6 text-center ${size === "sm" ? "py-6" : "py-10"} ${className}`}
  >
    {art && (
      <EmptyIllustration
        name={art}
        className={`${size === "sm" ? "w-40" : "w-48 sm:w-56"} max-w-full mb-2`}
      />
    )}
    <div className="text-md font-medium text-text">{title}</div>
    {children && (
      <div className="mt-1 max-w-md text-sm text-text-secondary">
        {children}
      </div>
    )}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

/**
 * Brand loading state, reserved for authentication: signing in, a new account's automatic sign-in and restoring a
 * stored session (the gate in app/App.tsx). Loading inside the signed-in app, Local Mode included, uses page and
 * section skeletons instead (components/Skeleton.tsx, components/PageSkeletons.tsx).
 *
 * The Sentry mark held perfectly still while a soft band of light sweeps across it
 * (styles: `.logo-sweep` in index.css). Rendered through a portal into <body> so it centres on the viewport
 * even when the caller sits inside a transformed ancestor (AppShell's animated <main>).
 * - `fullPage`: opaque, blocks the app. Used while the workspace itself is loading.
 * - default: transparent and click-through, so the sidebar stays usable during route-level Suspense.
 * `label` is exposed to assistive tech only; the visual is the logo alone.
 */
export const LoadingState = ({
  label = "Loading equipment telemetry...",
  fullPage = false,
}: {
  label?: string;
  fullPage?: boolean;
}) => {
  const resolved = useTheme()?.resolved ?? "light";
  const src = resolved === "dark" ? "/logo_light_svg.svg" : "/logo_dark_svg.svg";
  return createPortal(
    <div
      role="status"
      className={`fixed inset-0 flex items-center justify-center ${fullPage ? "z-50 bg-bg" : "pointer-events-none z-20"}`}
    >
      <div
        className="logo-sweep"
        style={{ "--logo-sweep-src": `url(${src})` } as CSSProperties}
      >
        <img src={src} alt="" draggable={false} />
        <span className="logo-sweep__shine" aria-hidden>
          <span />
        </span>
      </div>
      <span className="sr-only">{label}</span>
    </div>,
    document.body,
  );
};
export const ErrorState = ({
  title = "Telemetry unavailable",
  detail = "Recent readings could not be retrieved. Reload the page, or check sensor connectivity for this asset.",
  children,
}: {
  title?: string;
  detail?: string;
  children?: ReactNode;
}) => (
  <div
    role="alert"
    className="flex gap-3 rounded-2xl bg-error-surface p-4 text-error"
  >
    <XCircle className="mt-px size-4 shrink-0" aria-hidden />
    <div>
      <div className="font-semibold">{title}</div>
      <p className="mt-1 text-sm">{detail}</p>
      {children && <div className="mt-3">{children}</div>}
    </div>
  </div>
);
