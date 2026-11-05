import {
  useEffect,
  useRef,
  type ComponentType,
  type RefAttributes,
} from "react";

/** The imperative handle every @animateicons/react icon exposes through its ref. */
export interface AnimatedIconHandle {
  startAnimation: () => void;
  stopAnimation: () => void;
}
export type AnimatedIconComponent = ComponentType<
  {
    size?: number;
    className?: string;
    duration?: number;
  } & RefAttributes<AnimatedIconHandle>
>;

/** Nearest control the icon lives in. Hovering anywhere on it plays the icon, not just the glyph itself. */
const HOST = 'a,button,label,[role="option"],[data-icon-host]';

/**
 * Drop-in replacement for a static lucide icon. Plays the icon's animation once each time the pointer
 * enters its control (link, button, label…) and resets when the pointer leaves, so the next hover starts
 * from the beginning. Each icon's keyframes are finite, so it never loops while the cursor rests on it.
 * The library itself skips playback when the user prefers reduced motion.
 *
 * Passing a ref to the icon switches off its built-in hover (which only covers the glyph); we drive it
 * from the surrounding control with native listeners instead, so hovering never causes a React re-render.
 *
 * Sizing: pass a `size-*` class as with the old icon. The glyph then fills that box; without one it keeps
 * whatever size the surrounding context gives it (e.g. `.btn svg`), exactly as the static icon did.
 */
export default function AnimatedIcon({
  icon: Icon,
  className = "",
  ...rest
}: {
  icon: AnimatedIconComponent;
  className?: string;
  duration?: number;
  "aria-hidden"?: boolean;
}) {
  const wrap = useRef<HTMLSpanElement>(null),
    handle = useRef<AnimatedIconHandle>(null);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const host = el.closest<HTMLElement>(HOST) ?? el;
    const enter = () => handle.current?.startAnimation(),
      leave = () => handle.current?.stopAnimation();
    host.addEventListener("mouseenter", enter);
    host.addEventListener("mouseleave", leave);
    return () => {
      host.removeEventListener("mouseenter", enter);
      host.removeEventListener("mouseleave", leave);
      handle.current?.stopAnimation();
    };
  }, []);
  const sized = /(^|\s)size-/.test(className);
  return (
    <span
      ref={wrap}
      aria-hidden
      className={`animated-icon inline-flex shrink-0 ${sized ? "[&_svg]:!size-full" : ""} ${className}`}
    >
      <Icon ref={handle} size={14} duration={rest.duration} />
    </span>
  );
}
