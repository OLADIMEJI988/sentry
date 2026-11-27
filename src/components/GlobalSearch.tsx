import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import AnimatedIcon from "./AnimatedIcon";
import { SearchIcon } from "./animatedIcons";
import { ShortcutHint, useSearchShortcut } from "../hooks/useSearchShortcut";
import { assets } from "../data/assets";
import { StatusDot } from "./ui";
const hay = (a: (typeof assets)[number]) =>
  [
    a.id,
    a.name,
    a.system,
    a.type,
    a.primarySignal,
    a.summary ?? "",
    a.signals.map((s) => `${s.name} ${s.state} ${s.trend}`).join(" "),
  ]
    .join(" ")
    .toLowerCase();
export default function GlobalSearch() {
  const [q, setQ] = useState(""),
    [open, setOpen] = useState(false),
    nav = useNavigate(),
    sc = useSearchShortcut();
  const res = useMemo(() => {
    const t = q.toLowerCase().split(/\s+/).filter(Boolean);
    return t.length
      ? assets
          .filter((a) => t.every((w) => hay(a).includes(w)))
          .sort((a, b) => Number(!!a.background) - Number(!!b.background))
          .slice(0, 6)
      : [];
  }, [q]);
  const go = (id: string) => {
    nav(`/assets/${id}`);
    setQ("");
    setOpen(false);
  };
  return (
    <div
      className="relative order-last w-full sm:order-none sm:ml-auto sm:max-w-sm"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <label>
        <span className="sr-only">Search assets, systems and signals</span>
        <AnimatedIcon
          icon={SearchIcon}
          className="pointer-events-none absolute left-3 top-2.5 size-icon text-icon"
        />
        <input
          ref={sc.ref}
          aria-keyshortcuts={sc.keys}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && res[0]) go(res[0].id);
            if (e.key === "Escape") {
              setQ("");
              setOpen(false);
            }
          }}
          placeholder="Search: P-204, primary cooling, increasing vibration"
          className="field field-sm min-h-0 pl-9 pr-14"
        />
      </label>
      <ShortcutHint active={sc.active} />
      {open && q.trim() && (
        <ul
          role="listbox"
          aria-label="Search results"
          className="absolute left-0 right-0 top-11 z-20 overflow-hidden rounded-xl border border-border bg-bg p-1 shadow-popover"
        >
          {res.length ? (
            res.map((a) => (
              <li key={a.id}>
                <button
                  role="option"
                  aria-selected={false}
                  onClick={() => go(a.id)}
                  className="flex h-control-md w-full items-center gap-2 rounded-sm px-2 text-left text-sm hover:bg-fill focus-visible:bg-fill focus-visible:outline-offset-[-2px]"
                >
                  <StatusDot status={a.status} />
                  <span className="font-semibold tabular-nums text-text">
                    {a.id}
                  </span>
                  <span className="truncate text-text-secondary">
                    {a.name} · {a.system}
                  </span>
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-3 text-xs text-text-secondary">
              No assets match “{q}”.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
