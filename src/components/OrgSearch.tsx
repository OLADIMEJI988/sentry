import { useId, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import AnimatedIcon from "./AnimatedIcon";
import { SearchIcon } from "./animatedIcons";
import { ShortcutHint, useSearchShortcut } from "../hooks/useSearchShortcut";
import { HealthDot } from "./insight";
import { searchWorkspace, type SearchHit } from "../analysis/insights";
import { useInsights } from "../app/insights";
import { useWorkspace } from "../app/workspace";

const KIND: Record<SearchHit["kind"], string> = {
  asset: "Assets",
  system: "Systems",
  investigation: "Investigations",
};
/**
 * Workspace search for a signed-in organization. Same look and keyboard behavior as the demo's search, but it searches the
 * selected organization's own assets (ID, name, system, type, location, manufacturer, model, serial, signals, condition),
 * its systems and its investigations. Nothing outside the current organization is ever searched.
 */
export default function OrgSearch() {
  const ins = useInsights(),
    { investigations } = useWorkspace(),
    nav = useNavigate(),
    listId = useId(),
    sc = useSearchShortcut();
  const [q, setQ] = useState(""),
    [open, setOpen] = useState(false),
    [cur, setCur] = useState(0);
  const hits = useMemo(
    () => searchWorkspace(ins, investigations, q),
    [ins, investigations, q],
  );
  const go = (h: SearchHit) => {
    nav(h.to);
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
        <span className="sr-only">
          Search assets, systems and investigations
        </span>
        <AnimatedIcon
          icon={SearchIcon}
          className="pointer-events-none absolute left-3 top-1/2 size-icon -translate-y-1/2 text-icon"
        />
        <input
          ref={sc.ref}
          aria-keyshortcuts={sc.keys}
          role="combobox"
          aria-expanded={open && !!q.trim()}
          aria-controls={listId}
          aria-autocomplete="list"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setCur(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && hits.length) {
              e.preventDefault();
              setCur((c) => (c + 1) % hits.length);
            } else if (e.key === "ArrowUp" && hits.length) {
              e.preventDefault();
              setCur((c) => (c - 1 + hits.length) % hits.length);
            } else if (e.key === "Enter" && hits[cur]) go(hits[cur]);
            else if (e.key === "Escape") {
              setQ("");
              setOpen(false);
            }
          }}
          placeholder="Search assets, systems, investigations"
          className="field field-sm min-h-0 pl-9 pr-14 focus:outline-none focus:ring-2 focus:ring-[#735ee9]/20 focus:border-[#735ee9]/50 cursor-pointer"
        />
      </label>
      <ShortcutHint active={sc.active} />
      {open && q.trim() && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Search results"
          className="absolute left-0 right-0 top-11 z-20 max-h-[70vh] overflow-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-xl border border-border bg-bg p-1 shadow-popover"
        >
          {hits.length ? (
            hits.map((h, i) => (
              <li key={h.key} role="presentation">
                {(i === 0 || hits[i - 1].kind !== h.kind) && (
                  <div className="px-2 pb-1 pt-2 text-xs font-semibold uppercase text-text-muted">
                    {KIND[h.kind]}
                  </div>
                )}
                <button
                  role="option"
                  aria-selected={i === cur}
                  onMouseEnter={() => setCur(i)}
                  onClick={() => go(h)}
                  className={`flex h-control-md w-full items-center gap-2 rounded-sm px-2 text-left text-sm focus-visible:bg-fill focus-visible:outline-offset-[-2px] ${i === cur ? "bg-fill" : "hover:bg-fill"}`}
                >
                  {h.health && <HealthDot health={h.health} />}
                  <span className="font-semibold tabular-nums text-text">
                    {h.title}
                  </span>
                  <span className="truncate text-text-secondary">{h.sub}</span>
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-3 text-xs text-text-secondary">
              Nothing in this workspace matches “{q}”.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
