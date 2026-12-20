/**
 * Sentry's fluid brand gradient: the static base gradient, the four slowly drifting glows (`.brand-flow`) and the
 * fine film grain (`.brand-grain`), exactly as the sign-up page's right-hand panel draws them (pages/auth.tsx
 * BrandPanel). Shared so any surface can wear the same treatment instead of copying it.
 *
 * Every measurement here is a percentage of the box it is placed in, so it keeps its character at any size: the tall
 * sign-up panel and a short sidebar banner draw the same composition. Reduced motion is handled in index.css
 * (`.brand-flow` is only displayed under `prefers-reduced-motion: no-preference`), leaving the static gradient.
 */

/** The panel's base gradient (the layer under the glows). Apply as `background` on the box that holds <FluidLayers />. */
export const FLUID_BG = [
  // top-right violet glow
  "radial-gradient(ellipse 80% 30% at 95% 15%, rgba(80,68,172,.82) 0%, rgba(62,52,142,.45) 48%, transparent 100%)",
  // top-left deep indigo corner
  "radial-gradient(ellipse 75% 24% at 0% 0%, rgba(42,34,110,.75) 0%, transparent 100%)",
  // bottom-left bright lavender glow
  "radial-gradient(ellipse 95% 30% at 16% 100%, rgba(116,102,218,.96) 0%, rgba(88,72,192,.55) 46%, transparent 100%)",
  // bottom-right saturated indigo
  "radial-gradient(ellipse 70% 26% at 100% 100%, rgba(72,50,176,.92) 0%, transparent 100%)",
  // near-black band through the middle, fading into indigo at both ends
  "linear-gradient(180deg, #1b1650 0%, #0d0a20 40%, #0e0b24 54%, #171243 74%, #2c2278 100%)",
].join(",");

/**
 * The animated glows and the grain. Both fill their nearest positioned ancestor, so render them inside the box that
 * carries FLUID_BG (which must be `position: relative` or absolute). Decorative: hidden from assistive tech.
 */
export function FluidLayers() {
  return (
    <>
      <div aria-hidden className="brand-flow">
        <i />
        <i />
        <i />
        <i />
      </div>
      <div aria-hidden className="brand-grain" />
    </>
  );
}
