import { cloneElement, useId, type ReactElement } from 'react'
/** Hover/focus tooltip: dark pill, 11/500 white text. The child must be focusable so keyboard users get the same text. */
export default function Tooltip({ text, children }: { text: string; children: ReactElement<{ 'aria-describedby'?: string }> }) {
  const id = useId()
  return (
    <span className="group relative inline-flex">
      {cloneElement(children, { 'aria-describedby': id })}
      <span id={id} role="tooltip" className="pointer-events-none absolute left-0 top-full z-20 mt-1.5 hidden w-60 rounded-lg bg-inverse-surface px-3 py-2 text-xs font-medium text-inverse-text shadow-popover group-focus-within:block group-hover:block">{text}</span>
    </span>)
}
