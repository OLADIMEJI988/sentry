import { useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

/**
 * Resets scroll to the top whenever the route changes. Rendered once in AppShell, which wraps every route,
 * so no page needs its own handler.
 *
 * The scroller is the window: the shell is plain flow layout (sticky sidebar and header, no overflow on
 * html/body or the main container), so there is no inner element to reset.
 *
 * Keyed on pathname, so it covers sidebar links, in-page links, redirects and dynamic routes (/assets/P-1 to
 * /assets/P-2 are different pathnames). Search-string and hash changes (filters, anchors) deliberately do not
 * reset. The first render is skipped so a browser reload can still restore its own scroll position. It runs
 * in a layout effect, before paint, so the new page never flashes at the old offset; lazy routes are covered
 * too, because the reset happens as soon as the route commits, while the Suspense fallback is showing.
 */
export default function ScrollToTop() {
  const { pathname } = useLocation();
  const prev = useRef(pathname);
  useLayoutEffect(() => {
    if (prev.current === pathname) return;
    prev.current = pathname;
    // "instant" so it is never smoothed by a scroll-behavior rule.
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname]);
  return null;
}
