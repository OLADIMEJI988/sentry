import { useSyncExternalStore } from "react";

/**
 * True below Tailwind's `md` breakpoint (48rem), the width at which AppShell already switches from the tablet
 * layout to the phone layout. Keep this in step with `md:`. Width only: no user-agent or touch detection.
 */
export const TABLET_UP = "(min-width: 48rem)";

// matchMedia is absent in some test/embedded environments: treat those as a supported screen.
const query = () => (typeof window.matchMedia === "function" ? window.matchMedia(TABLET_UP) : null);
const subscribe = (onChange: () => void) => {
  const mq = query();
  mq?.addEventListener("change", onChange);
  return () => mq?.removeEventListener("change", onChange);
};
const isMobile = () => query()?.matches === false;

/** Read during render (no effect), so a phone never paints a frame of the dashboard first. */
export const useIsMobile = () => useSyncExternalStore(subscribe, isMobile, () => false);
