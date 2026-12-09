import { flushSync } from 'react-dom'
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'

export type ThemePref = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

const KEY = 'sentinel.theme'
const isPref = (v: unknown): v is ThemePref => v === 'light' || v === 'dark' || v === 'system'
const load = (): ThemePref => { try { const v = localStorage.getItem(KEY); return isPref(v) ? v : 'system' } catch { return 'system' } }
// Guarded: matchMedia is absent in some test/embedded environments. Falls back to light rather than throwing.
const mediaQuery = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null)
const systemPrefersDark = () => mediaQuery()?.matches ?? false
const subscribeSystem = (cb: () => void) => { const mq = mediaQuery(); mq?.addEventListener('change', cb); return () => mq?.removeEventListener('change', cb) }
const resolve = (pref: ThemePref, systemDark: boolean): ResolvedTheme => (pref === 'system' ? (systemDark ? 'dark' : 'light') : pref)

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const LOCK = 'data-theme-switching'

/**
 * Applies a resolved theme to the document. While it changes, the root carries `data-theme-switching`, which (index.css)
 * switches off every element's own colour transition: components used to each ease their borders and fills with their
 * own duration (or not at all), so a few borders trailed the rest. The lock is released after the new theme has painted.
 * The no-flash boot script in index.html sets `data-theme` before first paint; keep it in sync by hand.
 */
export function applyTheme(theme: ResolvedTheme) {
  const root = document.documentElement
  if (root.dataset.theme === theme) return
  root.setAttribute(LOCK, '')
  root.dataset.theme = theme
  requestAnimationFrame(() => requestAnimationFrame(() => root.removeAttribute(LOCK)))
}

type Vt = { finished: Promise<unknown> }
/** Runs `change` as one View Transition (the old frame cross-fades into the new one as a single image, so every border,
 *  shadow, svg and control changes at the same instant) where the browser supports it; otherwise it just switches instantly. */
function switchTheme(change: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => Vt }
  if (typeof doc.startViewTransition !== 'function' || reducedMotion()) return change()
  const root = document.documentElement
  root.setAttribute(LOCK, '')
  const done = () => root.removeAttribute(LOCK)
  try { doc.startViewTransition(change).finished.then(done, done) } catch { change(); done() }
}

interface ThemeCtx { pref: ThemePref; resolved: ResolvedTheme; setPref: (p: ThemePref) => void }
const Ctx = createContext<ThemeCtx>(null!)
export const useTheme = () => useContext(Ctx)

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>(load)
  // Derived during render, not copied into state by an effect, so readers of `resolved` (logos, charts) switch in the same commit.
  const systemDark = useSyncExternalStore(subscribeSystem, systemPrefersDark, () => false)
  const resolved = resolve(pref, systemDark)
  const prev = useRef(resolved)

  // Before paint: the attribute always matches what React rendered (also covers live OS appearance changes).
  useLayoutEffect(() => { prev.current = resolved; applyTheme(resolved) }, [resolved])
  useLayoutEffect(() => { try { localStorage.setItem(KEY, pref) } catch { /* storage unavailable */ } }, [pref])

  const setPref = useCallback((p: ThemePref) => {
    const next = resolve(p, systemPrefersDark())
    if (next === prev.current) return setPrefState(p) // same look (e.g. Dark -> System on a dark OS): nothing to animate
    switchTheme(() => { flushSync(() => setPrefState(p)); applyTheme(next) })
  }, [])
  const value = useMemo(() => ({ pref, resolved, setPref }), [pref, resolved, setPref])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
