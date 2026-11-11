import { useId } from "react";
import SlidingThumb from "./SlidingThumb";
import { segCls, segTrackCls } from "./ui";

export interface SegmentedTab<T extends string> {
  value: T;
  label: string;
  count?: number;
}

/**
 * Tab list that reuses the Settings → Appearance segmented-control styling (segTrackCls / segCls)
 * with a shared-layout indicator that glides between the options. The indicator carries the
 * "selected" box (border + bg); the button itself only handles text colour so nothing flashes
 * under the moving box.
 */
export default function SegmentedTabs<T extends string>({
  tabs,
  value,
  onChange,
  "aria-label": label,
  countCls = "text-xs text-text-muted",
}: {
  tabs: readonly SegmentedTab<T>[];
  value: T;
  onChange: (v: T) => void;
  "aria-label"?: string;
  countCls?: string;
}) {
  const id = useId();
  return (
    <div
      role="tablist"
      aria-label={label}
      className={`${segTrackCls} mb-4 w-full sm:w-auto`}
    >
      {tabs.map((t) => {
        const on = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.value)}
            className={`${segCls(on)} relative cursor-pointer flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap !border-transparent !bg-transparent sm:flex-initial`}
          >
            {on && (
              <SlidingThumb
                layoutId={id}
                className="rounded-sm border border-border bg-bg"
              />
            )}
            <span className="relative">{t.label}</span>
            {t.count !== undefined && (
              <span className={`relative tabular-nums ${countCls}`}>
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
