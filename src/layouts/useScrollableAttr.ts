import { useEffect, type RefObject } from "react";

/**
 * Mirrors "this element currently has something to scroll" onto a `data-scrollable` attribute, so CSS can
 * apply `overscroll-behavior` only while that is true (`data-scrollable:overscroll-y-none`).
 *
 * Plain CSS can't do this. In Chromium, `overscroll-behavior: contain|none` on a scroll container that has
 * nothing to scroll still swallows wheel and touch input instead of handing it to the page, which would turn a
 * non-overflowing sidebar into a dead zone for page scrolling. Containment is only wanted once the element
 * really scrolls on its own, so that its boundary stops there rather than chaining into the document.
 *
 * `deps` should change whenever the element's content set changes; size changes are tracked automatically.
 */
export function useScrollableAttr(ref: RefObject<HTMLElement | null>, deps: readonly unknown[]) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => el.toggleAttribute("data-scrollable", el.scrollHeight > el.clientHeight);
    update();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    for (const child of Array.from(el.children)) ro.observe(child);
    return () => ro.disconnect();
  }, deps);
}
