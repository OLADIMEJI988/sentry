import { useCallback, useSyncExternalStore } from "react";
import { useIsMobile } from "./useIsMobile";

/**
 * Sidebar display state.
 *
 * - Phone (< md): the sidebar is an off-canvas drawer. Never compact.
 * - Tablet (md to lg): always the icon rail (width has no room for labels). The user's choice does not apply.
 * - Desktop (>= lg): expanded by default; the user can minimize it to the same icon rail.
 *
 * The desktop choice is stored the same way the theme is (one localStorage key, read guarded), so it survives
 * navigation (the shell stays mounted) and refresh.
 */
const KEY = "sentinel.sidebar";
const DESKTOP_UP = "(min-width: 64rem)";

const read = (): boolean => {
  try {
    return localStorage.getItem(KEY) === "collapsed";
  } catch {
    return false;
  }
};

// Module-level store so every reader (shell, tests, future consumers) sees one value.
let collapsed = read();
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
const setCollapsed = (next: boolean) => {
  if (next === collapsed) return;
  collapsed = next;
  try {
    localStorage.setItem(KEY, next ? "collapsed" : "expanded");
  } catch {
    /* storage unavailable: the choice then lasts for this session only */
  }
  listeners.forEach((l) => l());
};
/** Re-read storage (used by tests that seed localStorage before rendering). */
export const syncSidebarFromStorage = () => {
  collapsed = read();
  listeners.forEach((l) => l());
};

const desktopQuery = () =>
  typeof window.matchMedia === "function" ? window.matchMedia(DESKTOP_UP) : null;
const subscribeDesktop = (cb: () => void) => {
  const mq = desktopQuery();
  mq?.addEventListener("change", cb);
  return () => mq?.removeEventListener("change", cb);
};
// Environments without matchMedia (tests, embeds) are treated as desktop, like useIsMobile treats them as supported.
const isDesktop = () => desktopQuery()?.matches ?? true;

export function useSidebar() {
  const stored = useSyncExternalStore(subscribe, () => collapsed, () => false);
  const desktop = useSyncExternalStore(subscribeDesktop, isDesktop, () => true);
  const mobile = useIsMobile();
  const toggle = useCallback(() => setCollapsed(!collapsed), []);
  return {
    /** True when the sidebar is drawn as the icon-only rail. */
    compact: !mobile && (!desktop || stored),
    /** True when the user may switch states (desktop only; the tablet rail is fixed). */
    canToggle: !mobile && desktop,
    toggle,
  };
}
