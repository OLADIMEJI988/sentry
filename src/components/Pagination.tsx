import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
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
 * Footer for a paginated table or list: "Showing 11–15 of 15", Previous / Next, and the page indicator "2 of 2".
 * Renders nothing when everything fits on one page. Put it inside the card, below (not inside) any
 * horizontally scrolling wrapper so it stays visible while the table scrolls sideways.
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
  return (
    <nav
      aria-label="Pagination"
      className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1 py-5 ${className}`}
    >
      <span className="text-xs tabular-nums text-text-secondary">
        Showing {start.toLocaleString()}–{end.toLocaleString()} of{" "}
        {p.total.toLocaleString()}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => p.setPage(p.page - 1)}
          disabled={p.page <= 1}
          aria-label="Previous page"
          className={btn("outline", "sm")}
        >
          <ChevronLeft aria-hidden />
          Previous
        </button>
        <span
          aria-live="polite"
          aria-atomic="true"
          className="min-w-14 text-center text-sm font-medium tabular-nums text-text"
        >{`${p.page} of ${p.pages}`}</span>
        <button
          type="button"
          onClick={() => p.setPage(p.page + 1)}
          disabled={p.page >= p.pages}
          aria-label="Next page"
          className={btn("outline", "sm")}
        >
          Next
          <ChevronRight aria-hidden />
        </button>
      </div>
    </nav>
  );
}
