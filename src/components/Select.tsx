import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import AnimatedIcon from "./AnimatedIcon";
import { ChevronDownIcon } from "./animatedIcons";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  disabled?: boolean;
}

/** Minimum gap kept between the menu and the viewport edges. */
const EDGE = 8;

export type SelectVariant = "field" | "compact" | "quiet";

/** Turns a plain string array into options whose value and label match — the common case. */
export const toOptions = <T extends string>(
  values: readonly T[],
): SelectOption<T>[] => values.map((v) => ({ value: v, label: v }));

interface SelectProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  variant?: SelectVariant;
  disabled?: boolean;
  placeholder?: string;
  id?: string;
  "aria-label"?: string;
  className?: string;
}

const triggerBox: Record<SelectVariant, string> = {
  field: "field flex items-center justify-between gap-2 pr-9 text-left",
  compact:
    "field field-sm flex items-center justify-between gap-2 pr-7 text-left",
  quiet:
    "flex h-control-md items-center justify-between gap-1.5 rounded-md border border-transparent bg-transparent pl-2 pr-6 text-left text-sm font-medium text-text hover:bg-fill disabled:cursor-not-allowed disabled:opacity-50",
};
const chevronPos: Record<SelectVariant, string> = {
  field: "right-3.5",
  compact: "right-2.5",
  quiet: "right-1.5",
};

/**
 * Custom dropdown that replaces the native <select>, styled to the same field/compact/quiet
 * boxes those selects already used. Follows the WAI-ARIA "select-only combobox" pattern: focus
 * stays on the trigger button the whole time (aria-activedescendant tracks the highlighted
 * option), so it works correctly inside the Modal/Drawer focus trap without any special-casing.
 * The menu itself is portaled to document.body and positioned with fixed coordinates so it's
 * never clipped by a scrolling modal body or an overflow-auto table wrapper, and flips above
 * the trigger when there isn't room below.
 */
export default function Select<T extends string = string>({
  value,
  onChange,
  options,
  variant = "field",
  disabled,
  placeholder,
  id,
  className = "",
  ...aria
}: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{
    top: number;
    left: number;
    width: number;
    placement: "top" | "bottom";
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const typeAhead = useRef({ buf: "", t: 0 });
  const listboxId = useId();
  const selectedIndex = options.findIndex((o) => o.value === value);
  const current = options[selectedIndex];

  const place = () => {
    const r = triggerRef.current?.getBoundingClientRect();
    if (!r) return;
    const menuH = Math.min(options.length * 32 + 8, 280);
    const below = window.innerHeight - r.bottom;
    const placement = below < menuH && r.top > below ? "top" : "bottom";
    // Match the rendered menu width (min 160, capped at 320 and the viewport) and keep it inside the
    // viewport horizontally: shift left when it would overflow the right edge, never past the left edge.
    const width = Math.min(
      Math.max(r.width, 160),
      320,
      window.innerWidth - EDGE * 2,
    );

    const left =
      r.right + width > window.innerWidth - EDGE
        ? Math.max(EDGE, r.right - width)
        : r.left;
    setPos({
      top: placement === "bottom" ? r.bottom + 4 : r.top - 4,
      left,
      width,
      placement,
    });
  };

  const openMenu = () => {
    if (disabled || !options.length) return;
    place();
    setActive(
      selectedIndex >= 0
        ? selectedIndex
        : options.findIndex((o) => !o.disabled),
    );
    setOpen(true);
  };
  const closeMenu = () => setOpen(false);
  const choose = (i: number) => {
    const o = options[i];
    if (!o || o.disabled) return;
    onChange(o.value);
    closeMenu();
  };

  // Reposition on scroll (capture catches nested scroll containers too) and resize; close rather
  // than track continuously, which keeps this simple and avoids ever rendering a stale position.
  useEffect(() => {
    if (!open) return;
    // Scrolling the menu's own option list must not dismiss it. Scroll events don't bubble, but this
    // capture listener on window still receives them from nested elements, so filter by target.
    const onScroll = (e: Event) => {
      if (
        listRef.current &&
        e.target instanceof Node &&
        listRef.current.contains(e.target)
      )
        return;
      closeMenu();
    };
    const onResize = () => closeMenu();
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || listRef.current?.contains(t))
        return;
      closeMenu();
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  // Keep the active option in view when navigating by keyboard. scrollIntoView is absent in some
  // test/embedded environments (e.g. jsdom), so this degrades to a no-op rather than throwing.
  useLayoutEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-idx="${active}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [open, active]);

  const step = (from: number, dir: 1 | -1) => {
    if (!options.length) return from;
    let i = from;
    for (let n = 0; n < options.length; n++) {
      i = (i + dir + options.length) % options.length;
      if (!options[i].disabled) return i;
    }
    return from;
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openMenu();
      }
      return;
    }
    switch (e.key) {
      case "Escape":
        e.preventDefault();
        closeMenu();
        break;
      case "ArrowDown":
        e.preventDefault();
        setActive((i) => step(i, 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActive((i) => step(i, -1));
        break;
      case "Home":
        e.preventDefault();
        setActive(options.findIndex((o) => !o.disabled));
        break;
      case "End":
        e.preventDefault();
        setActive(
          [...options]
            .map((o, i) => (o.disabled ? -1 : i))
            .filter((i) => i >= 0)
            .pop() ?? 0,
        );
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        choose(active);
        break;
      case "Tab":
        closeMenu();
        break;
      default:
        if (e.key.length === 1 && /\S/.test(e.key)) {
          const now = Date.now();
          typeAhead.current.buf =
            now - typeAhead.current.t < 600
              ? typeAhead.current.buf + e.key
              : e.key;
          typeAhead.current.t = now;
          const q = typeAhead.current.buf.toLowerCase();
          const hit = options.findIndex(
            (o) => !o.disabled && o.label.toLowerCase().startsWith(q),
          );
          if (hit >= 0) setActive(hit);
        }
    }
  };

  const activeId =
    open && options[active] ? `${listboxId}-${active}` : undefined;

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        id={id}
        disabled={disabled}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeId}
        {...aria}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={onKeyDown}
        className={`${triggerBox[variant]} relative cursor-pointer ${className}`}
        style={
          variant === "field"
            ? { height: 40, minHeight: 40 }
            : variant === "compact"
              ? { height: 32, minHeight: 32 }
              : undefined
        }
      >
        <span className={`truncate ${!current ? "text-text-muted" : ""}`}>
          {current?.label ?? placeholder ?? ""}
        </span>
        <AnimatedIcon
          icon={ChevronDownIcon}
          className={`pointer-events-none absolute ${chevronPos[variant]} top-1/2 size-icon-sm -translate-y-1/2 text-icon transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open &&
        pos &&
        createPortal(
          <ul
            ref={listRef}
            role="listbox"
            id={listboxId}
            aria-label={aria["aria-label"]}
            style={{
              position: "fixed",
              top: pos.placement === "bottom" ? pos.top : undefined,
              bottom:
                pos.placement === "top"
                  ? window.innerHeight - pos.top
                  : undefined,
              left: pos.left,
              width: pos.width,
              maxWidth: 320,
              maxHeight: 230,
            }}
            className="z-[60] overflow-y-auto overscroll-contain rounded-xl border border-border bg-bg p-1 shadow-popover [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {options.map((o, i) => (
              <li
                key={o.value}
                id={`${listboxId}-${i}`}
                data-idx={i}
                role="option"
                aria-selected={o.value === value}
                aria-disabled={o.disabled}
                onMouseEnter={() => !o.disabled && setActive(i)}
                onClick={() => choose(i)}
                className={`flex h-control-md cursor-pointer items-center justify-between gap-2 rounded-sm px-2 text-sm ${o.disabled ? "cursor-not-allowed text-text-disabled" : i === active ? "bg-fill text-text" : "text-text-label"} ${o.value === value ? "font-medium" : ""}`}
              >
                <span className="truncate">{o.label}</span>
                {o.value === value && (
                  <Check
                    aria-hidden
                    className="size-icon-sm shrink-0 text-accent"
                  />
                )}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </>
  );
}
