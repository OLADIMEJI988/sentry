import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import AnimatedIcon, { type AnimatedIconComponent } from "./AnimatedIcon";
import { FLUID_BG, FluidLayers } from "./FluidGradient";
import { btn } from "./ui";

/**
 * The sidebar's promotional card (Local mode, Sentry AI upgrade): a strip of the brand's fluid gradient (the same
 * animated gradient and film grain as the sign-up page) behind a notched panel, with a corner chip, the title in the
 * panel's tab, the copy, and a bottom row of a glyph on the left and the action on the right.
 *
 * Sized for the 212px sidebar column: the gradient is only a strip (its lower part sits under the panel) and the
 * frame is the same "outer card, inset inner surface" pairing as the Overview metric cards. Surfaces are tokens
 * (`bg-bg` frame, `bg-fill` panel), so light and dark follow the theme; the gradient is the brand's in both.
 */
export default function SidebarPromoCard({
  label,
  chip,
  title,
  children,
  icon,
  to,
  action,
}: {
  /** Accessible name of the group. */
  label: string;
  chip: string;
  title: string;
  children: ReactNode;
  icon: AnimatedIconComponent;
  to: string;
  action: string;
}) {
  return (
    <div role="group" aria-label={label} className="rounded-2xl border border-border bg-bg p-1.5">
      <div className="relative isolate overflow-hidden rounded-xl">
        <div aria-hidden className="absolute inset-x-0 top-0 h-24" style={{ background: FLUID_BG }}>
          <FluidLayers />
        </div>
        <span className="absolute right-2 top-2 rounded-md bg-[#fff]/15 px-2 py-[3px] text-xxs font-medium leading-3.5 text-[#fff] backdrop-blur-sm">
          {chip}
        </span>
        <div className="relative mt-[26px]">
          <div aria-hidden className="absolute inset-x-0 bottom-0 top-4 rounded-tr-xl bg-fill" />
          <div className="promo-tab relative w-fit px-3 pb-0.5 pt-2 text-sm font-medium text-text">{title}</div>
          <div className="relative px-3 pb-3">
            <p className="text-xs text-text-muted">{children}</p>
            <div className="mt-3 flex items-center justify-between gap-2">
              <AnimatedIcon icon={icon} className="size-6 text-text" />
              <Link to={to} className={`${btn("primary", "sm")} min-h-0 border border-border-strong`}>
                {action}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
