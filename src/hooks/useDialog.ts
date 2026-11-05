import { useEffect, useRef, type RefObject } from 'react'
const FOCUSABLE = 'button:not([disabled]),input:not([readonly]),select,textarea,[href]'
/** Escape to close, Tab trapped inside the dialog, initial focus, and focus restored on close. */
export function useDialog(open: boolean, ref: RefObject<HTMLElement | null>, onClose: () => void, initial: string) {
  const close = useRef(onClose)
  close.current = onClose // latest callback without re-running the effect on every parent render
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const t = setTimeout(() => ref.current?.querySelector<HTMLElement>(initial)?.focus(), 50)
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return close.current()
      if (e.key !== 'Tab' || !ref.current) return
      const f = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
      if (!f.length) return
      const first = f[0], last = f[f.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    window.addEventListener('keydown', k)
    return () => { clearTimeout(t); window.removeEventListener('keydown', k); prev?.focus() }
  }, [open, ref, initial])
}
