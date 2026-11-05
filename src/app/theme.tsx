import { createContext, useContext, useEffect, useState } from 'react'

export type ThemePref = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

const KEY = 'sentinel.theme'
const isPref = (v: unknown): v is ThemePref => v === 'light' || v === 'dark' || v === 'system'
const load = (): ThemePref => { try { const v = localStorage.getItem(KEY); return isPref(v) ? v : 'system' } catch { return 'system' } }
// Guarded: matchMedia is absent in some test/embedded environments. Falls back to light rather than throwing.
const mediaQuery = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null)
const systemPrefersDark = () => mediaQuery()?.matches ?? false
const resolve = (pref: ThemePref): ResolvedTheme => (pref === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : pref)

/** Applies the resolved theme to the document. Also used by the no-flash boot script in index.html, kept in sync by hand since that copy runs before any JS module loads. */
export function applyTheme(pref: ThemePref) { document.documentElement.dataset.theme = resolve(pref) }

interface ThemeCtx { pref: ThemePref; resolved: ResolvedTheme; setPref: (p: ThemePref) => void }
const Ctx = createContext<ThemeCtx>(null!)
export const useTheme = () => useContext(Ctx)

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [pref, setPref] = useState<ThemePref>(load)
  const [resolved, setResolved] = useState<ResolvedTheme>(() => resolve(pref))

  useEffect(() => {
    applyTheme(pref)
    setResolved(resolve(pref))
    try { localStorage.setItem(KEY, pref) } catch { /* storage unavailable */ }
    if (pref !== 'system') return
    // Follow OS-level changes live while "system" is selected (e.g. switching macOS appearance at night).
    const mq = mediaQuery()
    if (!mq) return
    const onChange = () => { applyTheme('system'); setResolved(resolve('system')) }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [pref])

  return <Ctx.Provider value={{ pref, resolved, setPref }}>{children}</Ctx.Provider>
}
