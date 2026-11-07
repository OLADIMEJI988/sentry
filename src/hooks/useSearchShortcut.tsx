import { useEffect, useId, useRef, useSyncExternalStore } from 'react'

/**
 * ⌘K (macOS) / Ctrl+K (Windows, Linux) focuses the relevant search field.
 *
 * Several search fields can exist at once (the header search is always mounted; a page such as Assets adds its own).
 * Each field registers here and the shortcut goes to exactly one of them: the highest `priority`, then the most
 * recently mounted. Page-level fields use priority 1 so they win over the header search while they are on screen,
 * and the header search takes the shortcut back as soon as they unmount. Only the field that currently owns the
 * shortcut shows the "⌘K" hint, so the hint never promises a shortcut that would go somewhere else.
 *
 * One document-level keydown listener is shared by all fields. It is added when the first field mounts and removed
 * when the last one unmounts, so navigating between pages (or React StrictMode's double effects) never leaves
 * duplicate listeners behind.
 */
type Entry = { id: string; priority: number; ref: { current: HTMLInputElement | null } }
const entries: Entry[] = []
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(l => l())

export const isMac = (): boolean => {
  if (typeof navigator === 'undefined') return false
  const p = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || ''
  return /mac|iphone|ipad|ipod/i.test(p)
}
/** Label shown inside the field: "⌘K" on macOS, "Ctrl K" elsewhere. */
export const shortcutLabel = () => (isMac() ? '⌘K' : 'Ctrl K')

const owner = (): Entry | undefined =>
  entries.reduce<Entry | undefined>((best, e) => (!best || e.priority >= best.priority ? e : best), undefined)

// Inputs whose focus is not "typing", so the shortcut may still fire from them.
const NON_TEXT = new Set(['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'color', 'file', 'image'])
const isTypingTarget = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null
  if (!el || !el.tagName) return false
  if (el.isContentEditable) return true
  if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true
  return el.tagName === 'INPUT' && !NON_TEXT.has((el as HTMLInputElement).type)
}

function onKeyDown(e: KeyboardEvent) {
  if (e.defaultPrevented || e.isComposing || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return
  // ⌘K on macOS, Ctrl+K elsewhere; the other modifier alone is not our shortcut (Ctrl+K is "kill line" on macOS).
  if (isMac() ? !(e.metaKey && !e.ctrlKey) : !(e.ctrlKey && !e.metaKey)) return
  const input = owner()?.ref.current
  if (!input) return
  if (document.activeElement === input) { e.preventDefault(); return } // already here: just keep the browser from stealing it
  if (isTypingTarget(e.target)) return // never hijack typing in another field
  if (document.querySelector('[role="dialog"][aria-modal="true"]')) return // a dialog or drawer is open
  e.preventDefault()
  input.focus()
  input.select()
}

function register(e: Entry) {
  if (!entries.length) document.addEventListener('keydown', onKeyDown)
  entries.push(e)
  emit()
  return () => {
    const i = entries.indexOf(e)
    if (i >= 0) entries.splice(i, 1)
    if (!entries.length) document.removeEventListener('keydown', onKeyDown)
    emit()
  }
}

/** Registers a search input for the shortcut. Spread `ref` and `keys` onto the <input>; render <ShortcutHint active={active} />. */
export function useSearchShortcut(priority = 0) {
  const id = useId()
  const ref = useRef<HTMLInputElement | null>(null)
  useEffect(() => register({ id, priority, ref }), [id, priority])
  const active = useSyncExternalStore(
    cb => { listeners.add(cb); return () => { listeners.delete(cb) } },
    () => owner()?.id === id,
    () => false,
  )
  return { ref, active, keys: isMac() ? 'Meta+K' : 'Control+K' }
}

/**
 * The "⌘K" indicator, pinned to the far right inside a `relative` field wrapper. Give the input `pr-14` so typed
 * text never runs underneath it. It ignores the pointer, and is hidden on narrow and touch screens (no keyboard).
 */
export function ShortcutHint({ active }: { active: boolean }) {
  if (!active) return null
  return (
    <kbd aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-sans text-xs font-semibold tracking-wide text-text-muted max-sm:hidden pointer-coarse:hidden">
      {shortcutLabel()}
    </kbd>
  )
}
