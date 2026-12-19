import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const GAP = 10; // space between the anchor edge and the bubble (the pointer sits in this gap)
const EDGE = 8; // minimum distance kept from the viewport edge

/**
 * Side tooltip for the icon-only sidebar. Same surface as <Tooltip> (inverse surface, 11/500 text, radius, popover
 * shadow) but rendered in a portal with fixed positioning: the sidebar's scroll container and the shell's clipping
 * would cut an absolutely positioned bubble. It opens to the right of the wrapped control, is vertically centred on it,
 * and is clamped to the viewport. It is inert (pointer-events: none), so it never intercepts clicks.
 *
 * `enabled={false}` renders the children untouched, so callers can leave the wrapper in place for the expanded state.
 * Hover and keyboard focus (focus-visible only, so a mouse click doesn't leave it stuck) both open it.
 */
export default function RailTooltip({
  text,
  enabled = true,
  children,
  className = "",
}: {
  text: string;
  enabled?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  const [anchor, setAnchor] = useState<{ top: number; height: number; right: number } | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const tip = useRef<HTMLSpanElement>(null);

  // In the icon rail the pointer points at the rail's edge (the bubble floats just outside it, over the page), not at the
  // icon's own edge, as in the reference. Elsewhere (e.g. the minimize button) it sits against the control itself.
  const show = useCallback((el: Element | null) => {
    if (!el) return;
    const r = el.getBoundingClientRect();
    const rail = el.closest("[data-rail]");
    setAnchor({ top: r.top, height: r.height, right: rail ? rail.getBoundingClientRect().right : r.right });
  }, []);
  const hide = useCallback(() => {
    setAnchor(null);
    setPos(null);
  }, []);

  // Close when the sidebar stops being a rail, and whenever something scrolls under the pointer.
  useEffect(() => {
    if (!enabled) hide();
  }, [enabled, hide]);
  useEffect(() => {
    if (!anchor) return;
    const close = () => hide();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && hide();
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", esc);
    };
  }, [anchor, hide]);

  // Place after the bubble has a size, before paint.
  useLayoutEffect(() => {
    if (!anchor || !tip.current) return;
    const { width, height } = tip.current.getBoundingClientRect();
    const left = Math.min(anchor.right + GAP, window.innerWidth - width - EDGE);
    const centred = anchor.top + anchor.height / 2 - height / 2;
    const top = Math.max(EDGE, Math.min(centred, window.innerHeight - height - EDGE));
    setPos({ left: Math.max(EDGE, left), top });
  }, [anchor, text]);

  if (!enabled) return <div className={className}>{children}</div>;
  return (
    <div
      className={className}
      onMouseEnter={(e) => show(e.currentTarget.firstElementChild ?? e.currentTarget)}
      onMouseLeave={hide}
      onFocus={(e) => {
        if ((e.target as Element).matches(":focus-visible")) show(e.currentTarget.firstElementChild ?? e.currentTarget);
      }}
      onBlur={hide}
      onClick={hide}
    >
      {children}
      {anchor &&
        createPortal(
          <span
            ref={tip}
            id={id}
            role="tooltip"
            data-rail-tooltip
            style={{
              position: "fixed",
              left: pos?.left ?? anchor.right + GAP,
              top: pos?.top ?? anchor.top,
              visibility: pos ? "visible" : "hidden",
            }}
            className="rail-tooltip pointer-events-none z-50 w-max max-w-60 rounded-xl bg-inverse-surface px-3 py-1.5 text-sm font-medium text-inverse-text shadow-popover"
          >
            {text}
          </span>,
          document.body,
        )}
    </div>
  );
}
