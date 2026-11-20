import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { btn } from "./ui";

/** Every table or record list in Sentry shows at most this many rows per page. */
export const PAGE_SIZE = 10;

export interface Pagination<T> {
  /** Current page, 1-based, always within 1..pages. */
  page: number;
  pages: number;
  total: number;
  /** The rows to render on the current page. */
  rows: T[];
  setPage: (page: number) => void;
}

/**
 * Splits `items` into pages of PAGE_SIZE.
 *
 * Pass everything that changes *which* records are shown (search text, filters, sort, tab) as `resetKey`:
 * when it changes the list returns to page 1. Independently, the page is clamped whenever the record count
 * shrinks (a deletion, a status change moving a row out of the list), so you can never land on an empty page.
 */
export function usePagination<T>(
  items: T[],
  resetKey: string = "",
): Pagination<T> {
  const [state, setState] = useState({ page: 1, key: resetKey });
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const requested = state.key === resetKey ? state.page : 1;
  const page = Math.min(Math.max(1, requested), pages);
  return {
    page,
    pages,
    total,
    rows: items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    setPage: (p) =>
      setState({ page: Math.min(Math.max(1, p), pages), key: resetKey }),
  };
}

/**
 * Page numbers to show: the first and last page plus the current page and one neighbour either side, with
 * "ellipsis" standing in for each gap (page 1 of 7 -> 1 2 … 7; page 4 of 9 -> 1 … 3 4 5 … 9). A gap that
 * would hide just one page shows that page instead, and short ranges (5 pages or fewer) show every page.
 */
export function pageItems(page: number, pages: number): (number | "ellipsis")[] {
  if (pages <= 5) return Array.from({ length: pages }, (_, i) => i + 1);
  const nums = [...new Set([1, page - 1, page, page + 1, pages])]
    .filter((n) => n >= 1 && n <= pages)
    .sort((a, b) => a - b);
  const out: (number | "ellipsis")[] = [];
  nums.forEach((n, i) => {
    const prev = nums[i - 1];
    if (i && n - prev === 2) out.push(prev + 1);
    else if (i && n - prev > 2) out.push("ellipsis");
    out.push(n);
  });
  return out;
}

const pageBtn =
  "inline-flex size-control-md cursor-pointer shrink-0 items-center justify-center rounded-lg border text-sm font-medium tabular-nums transition-colors disabled:cursor-not-allowed";
const navBtn = `${pageBtn} border-border bg-bg text-text-label hover:bg-fill-hover active:bg-fill-pressed disabled:bg-bg-subtle disabled:text-text-disabled disabled:hover:bg-bg-subtle [&_svg]:size-4`;

/**
 * Footer for a paginated table or list: "Showing 11–15 of 15" on the left; first / previous, numbered pages
 * (current page filled) and next / last on the right. Renders nothing when everything fits on one page.
 * Put it below the card that holds the rows, not inside it.
 */
export function Pager<T>({
  p,
  className = "",
}: {
  p: Pagination<T>;
  className?: string;
}) {
  if (p.pages <= 1) return null;
  const start = (p.page - 1) * PAGE_SIZE + 1,
    end = Math.min(p.page * PAGE_SIZE, p.total);
  const atStart = p.page <= 1,
    atEnd = p.page >= p.pages;
  return (
    <nav
      aria-label="Pagination"
      className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-5 ${className}`}
    >
      <span className="text-sm tabular-nums text-text-secondary">
        Showing {start.toLocaleString()}–{end.toLocaleString()} of{" "}
        {p.total.toLocaleString()}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => p.setPage(1)}
          disabled={atStart}
          aria-label="First page"
          className={navBtn}
        >
          <ChevronsLeft aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => p.setPage(p.page - 1)}
          disabled={atStart}
          aria-label="Previous page"
          className={navBtn}
        >
          <ChevronLeft aria-hidden />
        </button>
        {/* Numbered pages are hidden on very narrow screens, where the "1 of 3" indicator takes over. */}
        <ol className="hidden items-center gap-1.5 sm:flex">
          {pageItems(p.page, p.pages).map((it, i) =>
            it === "ellipsis" ? (
              <li
                key={`e${i}`}
                aria-hidden
                className="w-5 select-none text-center text-xs text-text-muted"
              >
                …
              </li>
            ) : (
              <li key={it}>
                <button
                  type="button"
                  onClick={() => p.setPage(it)}
                  aria-label={`Page ${it}`}
                  aria-current={it === p.page ? "page" : undefined}
                  className={
                    it === p.page
                      ? `${pageBtn} border-primary bg-primary text-inverse-text`
                      : `${pageBtn} border-border bg-bg text-text-label hover:bg-fill-hover active:bg-fill-pressed`
                  }
                >
                  {it}
                </button>
              </li>
            ),
          )}
        </ol>
        <span
          aria-live="polite"
          aria-atomic="true"
          className="min-w-14 text-center text-sm font-medium tabular-nums text-text sm:sr-only"
        >{`${p.page} of ${p.pages}`}</span>
        <button
          type="button"
          onClick={() => p.setPage(p.page + 1)}
          disabled={atEnd}
          aria-label="Next page"
          className={navBtn}
        >
          <ChevronRight aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => p.setPage(p.pages)}
          disabled={atEnd}
          aria-label="Last page"
          className={navBtn}
        >
          <ChevronsRight aria-hidden />
        </button>
      </div>
    </nav>
  );
}
