import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Alert, Badge, btn, Card, compactCls, inputCls, labelCls, PageHeader, rowHover, segCls, segTrackCls, tabCls, tabListCls, tdCls, thCls, Mono } from '../components/ui'
import { useWorkspace } from '../app/workspace'
const inp = inputCls, lab = `block ${labelCls}`
export function AuthPage() {
  const ws = useWorkspace(), nav = useNavigate(), [mode, setMode] = useState<'login' | 'register'>('login'), [f, setF] = useState({ name: '', email: '', password: '' }), [busy, setBusy] = useState(false)
  if (ws.user) return <><PageHeader title="Account" /><p className="text-sm">Signed in as <b>{ws.user.name}</b> ({ws.user.email}). <button onClick={ws.logout} className="underline underline-offset-2">Sign out</button></p></>
  const submit = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); const ok = mode === 'login' ? await ws.login(f.email, f.password) : await ws.register(f.name, f.email, f.password); setBusy(false); if (ok) nav('/') }
  return (<div className="mx-auto max-w-sm">
    <h1 className="text-lg font-medium">{mode === 'login' ? 'Sign in to Sentry' : 'Create your account'}</h1>
    <p className="mb-4 text-sm text-text-secondary">Your organization's data is stored on the Sentry server and visible only to its members.</p>
    <form onSubmit={submit} className="space-y-3 card p-5">
      {mode === 'register' && <label className={lab}>Name<input required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} className={inp} /></label>}
      <label className={lab}>Email<input required type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} className={inp} /></label>
      <label className={lab}>Password<input required type="password" minLength={mode === 'register' ? 8 : undefined} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} className={inp} /></label>
      <button disabled={busy} className={btn('primary')}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
    </form>
    <p className="mt-3 text-xs text-text-muted">{mode === 'login' ? 'New to Sentry?' : 'Already have an account?'} <button onClick={() => { ws.clearError(); setMode(mode === 'login' ? 'register' : 'login') }} className="underline underline-offset-2">{mode === 'login' ? 'Create an account' : 'Sign in'}</button></p></div>)
}
