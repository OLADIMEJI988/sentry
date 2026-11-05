import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTheme } from "../app/theme";

/**
 * Overview metric card: an outer card surface holding a recessed inner panel.
 * The Sentry mark sits beside the metric label, with the headline value
 * directly beneath the label.
 *
 * Surfaces, borders and text use theme tokens, so both themes adapt automatically.
 * Pass `to` to make the whole card a link.
 */
export default function MetricCard({
  label,
  value,
  tone = "text-text",
  to,
}: {
  label: string;
  value: ReactNode;
  tone?: string;
  to?: string;
}) {
  const { resolved } = useTheme();

  const body = (
    <div className="h-full rounded-2xl bg-fill/70 px-4 pb-4 pt-3.5">
      <div className="flex items-center gap-2">
        <span
          aria-hidden
          className="grid size-6.5 shrink-0 place-items-center rounded-md border border-border bg-bg"
        >
          <img
            src={resolved === "dark" ? "/logo_light.png" : "/logo_dark.png"}
            alt=""
            className="size-3.5 object-contain"
          />
        </span>

        <div className="min-w-0 flex-1 truncate text-sm font-medium text-text-secondary">
          {label}
        </div>
      </div>

      <div className={`ml-8 mt-3 text-lg font-medium tabular-nums ${tone}`}>
        {value}
      </div>
    </div>
  );

  const cls = "card block h-full rounded-3xl p-1.5";

  return to ? (
    <Link to={to} className={`${cls} transition-colors hover:bg-bg-subtle`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
