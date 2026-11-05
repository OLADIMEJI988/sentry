import { motion, useReducedMotion } from 'framer-motion'

/**
 * The gliding "selected" box shared by every segmented control. Render it inside the selected
 * option (which must be `relative`) with the control's own `layoutId` and thumb styling; Framer
 * Motion animates it between options instead of re-mounting it. 240ms ease-in-out, instant when
 * the user prefers reduced motion.
 */
export default function SlidingThumb({ layoutId, className }: { layoutId: string; className: string }) {
  const reduce = useReducedMotion()
  return <motion.span layoutId={layoutId} aria-hidden className={`absolute inset-0 ${className}`}
    transition={reduce ? { duration: 0 } : { duration: 0.24, ease: [0.4, 0, 0.2, 1] }} />
}
