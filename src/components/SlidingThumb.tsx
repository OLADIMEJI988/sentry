import { useLayoutEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'

/**
 * The gliding "selected" box shared by every segmented control. Render it as a direct child of the control's track
 * (which must be `position: relative`, see segTrackCls) and mark the selected option with `aria-checked="true"` or
 * `aria-selected="true"`; the thumb sits under that option. 240ms ease-in-out, instant when the user prefers reduced motion.
 *
 * Why this is not a Framer Motion `layoutId` thumb: shared-layout animation measures the thumb's position on the
 * *screen* before and after a render and animates the difference. Anything that shifts the control without the
 * selection changing (the sidebar footer above the theme switcher gaining or losing the setup card, the layout
 * settling after a refresh or sign-in, a route change) was therefore read as "the thumb moved" and played back as
 * a vertical drop-in or rise. Here the thumb is always mounted and positioned from the selected option's offset
 * *inside the track*, so only a change of selection can move it, and the first paint is placed with no animation.
 *
 * `hold` is for a control that changes shape while it stays mounted (the sidebar footer's theme switcher, a row of
 * three when the sidebar is expanded and a column when it is the icon rail). While it is true the thumb is kept
 * glued to its option with no glide: otherwise the resize observer reads the new layout as "the selection moved" and
 * the thumb slides across it (a vertical drop or rise) while the container is still resizing.
 */
export default function SlidingThumb({ className, hold = false }: { className: string; hold?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [ready, setReady] = useState(false)
  const reduce = useReducedMotion()

  const measure = () => {
    const track = ref.current?.parentElement
    const on = track?.querySelector<HTMLElement>('[aria-checked="true"],[aria-selected="true"]')
    if (!on) return setBox(null)
    const next = { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight }
    setBox(b => (b && b.x === next.x && b.y === next.y && b.w === next.w && b.h === next.h ? b : next))
  }
  // After every render of this control (selection changes re-render it), before paint.
  useLayoutEffect(measure)
  // Track or option resized: re-place the thumb. This must NOT turn the slide off: choosing an option can itself change
  // widths (the selected label turns bold), and that resize is part of the glide, not a reason to jump.
  useLayoutEffect(() => {
    const track = ref.current?.parentElement
    if (!track || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(track)
    track.querySelectorAll('[role=radio],[role=tab]').forEach(el => ro.observe(el))
    // A real viewport resize re-places the thumb without animating it.
    const onResize = () => { setReady(false); measure() }
    window.addEventListener('resize', onResize)
    return () => { ro.disconnect(); window.removeEventListener('resize', onResize) }
  }, [])
  // Enable the slide only once the thumb has been placed, so mount and resize never animate.
  useLayoutEffect(() => {
    if (!box || ready) return
    const id = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(id)
  }, [box, ready])

  return <span ref={ref} aria-hidden data-slide className={`pointer-events-none absolute left-0 top-0 ${className}`}
    style={{
      width: box?.w ?? 0, height: box?.h ?? 0, opacity: box ? 1 : 0,
      transform: `translate3d(${box?.x ?? 0}px, ${box?.y ?? 0}px, 0)`,
      transition: ready && !reduce && !hold ? 'transform 240ms cubic-bezier(0.4, 0, 0.2, 1), width 240ms cubic-bezier(0.4, 0, 0.2, 1)' : 'none',
    }} />
}
