import type { CSSProperties, ReactNode } from "react";
import { tdCls, thCls } from "./ui";

/* ---------------------------------------------------------------------------
 * Skeleton primitives. Every placeholder here copies the box of the thing it stands in for (the same line height,
 * control height, card chrome and grid), so content replaces it without moving anything around it.
 * Styles: `.skeleton` in index.css. Page compositions live in PageSkeletons.tsx.
 * ------------------------------------------------------------------------- */

/** One placeholder block. Size and shape come from the classes (`h-4 w-24 rounded-md`). Decorative: hidden from assistive tech. */
export function Skeleton({
  className = "",
  style,
  onFill = false,
}: {
  className?: string;
  style?: CSSProperties;
  /** For placeholders on a `bg-fill` surface. */
  onFill?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={`skeleton ${onFill ? "skeleton-on-fill" : ""} ${className}`}
      style={style}
    />
  );
}

/**
 * Root of every skeleton that stands in for a whole page or a whole section. One polite status announcement for
 * assistive tech (`label`), with the visual placeholders hidden from it. `name` is a stable hook for tests and for
 * inspecting which skeleton is showing. Nested building blocks never add their own status.
 */
export function SkeletonRegion({
  label,
  name,
  className = "",
  children,
}: {
  label: string;
  name: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      data-skeleton={name}
      className={className}
    >
      <span className="sr-only">{label}</span>
      <div aria-hidden>{children}</div>
    </div>
  );
}

/**
 * A line of text. The wrapper has the line height of the text style it replaces and the bar sits inside it, so a
 * stack of these takes the same vertical space as the real text. Sizes follow the design system's type scale:
 * xs 11/14, sm 13/16, md 16/20, lg 20/24.
 */
type TextSize = "xs" | "sm" | "md" | "lg";
const TEXT: Record<TextSize, { line: string; bar: string }> = {
  xs: { line: "h-3.5", bar: "h-2.5" },
  sm: { line: "h-4", bar: "h-3" },
  md: { line: "h-5", bar: "h-3.5" },
  lg: { line: "h-6", bar: "h-4" },
};
export function SkeletonText({
  w = "w-32",
  size = "sm",
  className = "",
  onFill = false,
}: {
  /** Tailwind width class. */
  w?: string;
  size?: TextSize;
  className?: string;
  onFill?: boolean;
}) {
  const t = TEXT[size];
  return (
    <span aria-hidden className={`flex items-center ${t.line} ${className}`}>
      <Skeleton onFill={onFill} className={`${t.bar} ${w} max-w-full`} />
    </span>
  );
}

/** Several lines of body text; the last is shorter, like a real paragraph. */
export function SkeletonParagraph({
  lines = 2,
  size = "sm",
  className = "",
  last = "w-2/3",
}: {
  lines?: number;
  size?: TextSize;
  className?: string;
  last?: string;
}) {
  return (
    <div aria-hidden className={className}>
      {Array.from({ length: lines }, (_, i) => (
        <SkeletonText
          key={i}
          size={size}
          w={i === lines - 1 && lines > 1 ? last : "w-full"}
        />
      ))}
    </div>
  );
}

/** A button's footprint. `md` is the default 32px control, `sm` 28px, `xs` 22px. */
export function SkeletonButton({
  size = "md",
  w = "w-28",
  className = "",
}: {
  size?: "md" | "sm" | "xs";
  w?: string;
  className?: string;
}) {
  const h = { md: "h-control-md", sm: "h-control-sm", xs: "h-control-xs" }[size];
  return <Skeleton className={`${h} ${w} rounded-md ${className}`} />;
}

/** A pill the size of `.badge` (11/14 text with 3px padding: 20px tall). */
export const SkeletonBadge = ({ w = "w-20" }: { w?: string }) => (
  <Skeleton className={`h-5 ${w} rounded-sm`} />
);

/** Page header: title, a row of meta items and an optional action, in the box `PageHeader` uses. */
export function SkeletonHeader({
  title = "w-44",
  meta = ["w-40", "w-28"],
  children,
}: {
  title?: string;
  meta?: string[];
  children?: ReactNode;
}) {
  return (
    <header
      aria-hidden
      className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3"
    >
      <div className="min-w-0">
        <SkeletonText size="lg" w={title} />
        {meta.length > 0 && (
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            {meta.map((w, i) => (
              <SkeletonText key={i} w={w} />
            ))}
          </div>
        )}
      </div>
      {children}
    </header>
  );
}

/** "← Assets" link above a detail page's header. */
export const SkeletonBackLink = ({ w = "w-16" }: { w?: string }) => (
  <span aria-hidden className="mb-3 flex h-4 items-center gap-1.5">
    <Skeleton className="size-icon rounded-xs" />
    <Skeleton className={`h-3 ${w}`} />
  </span>
);

/**
 * Titled surface: the `Card` chrome (20px radius, hairline, 55px header, 20px body inset) around whatever the
 * caller supplies. With no `title` there is no header, like a Card without one.
 */
export function SkeletonCard({
  title,
  sub,
  actions,
  className = "",
  bodyClassName = "p-5",
  children,
}: {
  /** Width class of the title bar; omit for a card with no header. */
  title?: string;
  /** Width class of the subtitle bar; omit for none. */
  sub?: string;
  actions?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children?: ReactNode;
}) {
  return (
    <div aria-hidden className={`card ${className}`}>
      {title && (
        <div className="flex min-h-[55px] flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border px-5 py-2.5">
          <div className="min-w-0">
            <SkeletonText size="md" w={title} />
            {sub && <SkeletonText w={sub} />}
          </div>
          {actions}
        </div>
      )}
      <div className={bodyClassName}>{children}</div>
    </div>
  );
}

/** Overview metric cards: the `MetricCard` outer surface, recessed panel, logo tile, label and headline figure. */
export function SkeletonMetricGrid({
  count = 4,
  className = "mb-8",
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div
      aria-hidden
      className={`grid grid-cols-2 gap-4 lg:grid-cols-4 ${className}`}
    >
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card block h-full rounded-3xl p-1.5">
          <div className="h-full rounded-2xl bg-fill/70 px-4 pb-4 pt-3.5">
            <div className="flex items-center gap-2">
              <Skeleton onFill className="size-6.5 shrink-0 rounded-md" />
              <SkeletonText onFill w="w-24" />
            </div>
            <SkeletonText onFill size="lg" w="w-12" className="ml-8 mt-3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export interface SkeletonColumn {
  /** Header label width class. */
  head: string;
  /** Cell content width class. */
  w: string;
  /** Second, smaller line under the cell content (an asset's name under its ID). */
  sub?: string;
  /** Render the cell as a badge instead of text. */
  badge?: boolean;
}

/**
 * Data table in the real table's box: bordered 20px card, 40px `bg-bg-subtle` header with the same cell classes,
 * rows with the same padding. `minWidth` is the real table's `min-w-*` so it scrolls the same way on narrow screens.
 * Pass `bare` when it sits inside a Card that already has the surface.
 */
export function SkeletonTable({
  columns,
  rows = 8,
  minWidth = "min-w-[760px]",
  bare = false,
}: {
  columns: SkeletonColumn[];
  rows?: number;
  minWidth?: string;
  bare?: boolean;
}) {
  const table = (
    <div className="overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <table className={`w-full ${minWidth} text-left text-sm`}>
        <thead className="border-b border-border bg-bg-subtle">
          <tr>
            {columns.map((c, i) => (
              <th key={i} scope="col" className={thCls}>
                <SkeletonText size="xs" w={c.head} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {Array.from({ length: rows }, (_, r) => (
            <tr key={r}>
              {columns.map((c, i) => (
                <td key={i} className={tdCls}>
                  {c.badge ? (
                    <SkeletonBadge w={c.w} />
                  ) : (
                    <SkeletonText w={c.w} />
                  )}
                  {c.sub && <SkeletonText size="xs" w={c.sub} />}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return bare ? (
    <div aria-hidden>{table}</div>
  ) : (
    <div aria-hidden className="card overflow-hidden">
      {table}
    </div>
  );
}

/** A bordered card holding a divided list; `row` draws one row's content and the wrapper supplies the dividers. */
export function SkeletonList({
  rows = 6,
  row,
  bare = false,
  className = "",
}: {
  rows?: number;
  row: (index: number) => ReactNode;
  bare?: boolean;
  className?: string;
}) {
  const list = (
    <ul className="divide-y divide-border">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i}>{row(i)}</li>
      ))}
    </ul>
  );
  return bare ? (
    <div aria-hidden className={className}>
      {list}
    </div>
  ) : (
    <div aria-hidden className={`card overflow-hidden ${className}`}>
      {list}
    </div>
  );
}

/**
 * Chart area: faint grid lines, y and x axis labels, and a soft silhouette of a series, inside the same box the
 * real chart gets (`height` is the chart's own, 320px on the telemetry card and 240px on the readings card; the plot
 * is inset like the real one: a 44px y-axis, 24px right margin, 16px top).
 */
const SILHOUETTE =
  "polygon(0% 62%, 8% 55%, 16% 60%, 25% 47%, 34% 52%, 43% 38%, 52% 45%, 61% 33%, 70% 41%, 79% 30%, 88% 37%, 100% 28%, 100% 100%, 0% 100%)";
export function SkeletonChart({ height = "h-[320px]" }: { height?: string }) {
  return (
    <div aria-hidden className={`relative w-full ${height}`}>
      <div className="absolute bottom-7 left-11 right-6 top-4">
        {[0, 25, 50, 75, 100].map((p) => (
          <span
            key={p}
            className="absolute inset-x-0 border-t border-border"
            style={{ top: `${p}%` }}
          />
        ))}
        <Skeleton
          className="absolute inset-0 rounded-none opacity-70"
          style={{ clipPath: SILHOUETTE }}
        />
      </div>
      <div className="absolute bottom-7 left-0 top-4 flex w-11 flex-col items-end justify-between pr-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-2.5 w-6" />
        ))}
      </div>
      <div className="absolute bottom-0 left-11 right-6 flex h-4 items-center justify-between">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-2.5 w-10" />
        ))}
      </div>
    </div>
  );
}

/** Segmented tab/range control: the fill track with a raised first tab, in the `SegmentedTabs` / `segTrackCls` box. */
export function SkeletonSegmented({
  widths = ["w-16", "w-24", "w-20", "w-12"],
  className = "mb-4",
}: {
  widths?: string[];
  className?: string;
}) {
  return (
    <div
      aria-hidden
      className={`inline-flex w-fit items-center gap-0.5 rounded-md bg-fill p-0.5 ${className}`}
    >
      {widths.map((w, i) => (
        <span
          key={i}
          className={`flex h-control-sm items-center justify-center rounded-sm border px-2.5 ${i === 0 ? "border-border bg-bg" : "border-transparent"}`}
        >
          <SkeletonText size="xs" w={w} onFill={i !== 0} />
        </span>
      ))}
    </div>
  );
}

/** A labelled form field: label line, the 44px input and an optional hint. */
export function SkeletonField({
  label = "w-28",
  hint,
  className = "",
}: {
  label?: string;
  hint?: string;
  className?: string;
}) {
  return (
    <div aria-hidden className={className}>
      <SkeletonText w={label} />
      <Skeleton className="mt-2 h-field w-full rounded-xl" />
      {hint && <SkeletonText size="xs" w={hint} className="mt-1" />}
    </div>
  );
}

/** Vertical timeline ("What changed today"): a rail with a dot, a time line and a sentence per entry. */
export function SkeletonTimeline({ items = 4 }: { items?: number }) {
  return (
    <ol aria-hidden className="space-y-3 border-l border-border pl-4">
      {Array.from({ length: items }, (_, i) => (
        <li key={i} className="relative">
          <span className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-fill-hover ring-4 ring-bg" />
          <SkeletonText size="xs" w="w-14" />
          <SkeletonText w={i % 2 ? "w-4/5" : "w-11/12"} />
        </li>
      ))}
    </ol>
  );
}
