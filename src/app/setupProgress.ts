import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { useWorkspace } from './workspace'
import type { Criticality, OrgAsset, Organization } from '../types'

/**
 * The five onboarding steps. The whole journey runs on the Overview page; this module owns which step a workspace is on.
 *
 * What is stored: one small record per account + organization (localStorage, like the active-organization choice),
 * holding the furthest step reached, the equipment details typed in step 2 (the asset itself is registered when the
 * monitoring plan is saved in step 3), the registered asset id, and whether the user finished with "Go to Overview".
 * What is not stored: whether the organization / asset / readings exist. That always comes from the workspace itself.
 *
 * No record means the workspace predates this flow (or was set up on another device): if it already has assets it is treated
 * as set up and never shown onboarding; if it has none, onboarding resumes at step 2.
 */
export type SetupStepId = 'org' | 'equipment' | 'monitoring' | 'readings' | 'analysis'
export interface SetupStep {
  id: SetupStepId
  title: string
  desc: string
}

export const SETUP_STEPS: SetupStep[] = [
  { id: 'org', title: 'Set up your organization', desc: 'Tell us who you are and where you operate.' },
  { id: 'equipment', title: 'Add your equipment', desc: 'Register the assets you want to keep watch over.' },
  { id: 'monitoring', title: 'Configure monitoring', desc: 'Choose the readings and limits that matter.' },
  { id: 'readings', title: 'Record readings', desc: 'Log measurements by hand, or import a CSV.' },
  { id: 'analysis', title: 'Sentry analyzes', desc: 'Trends and early warnings surface on their own.' },
]
export const LAST_STEP = SETUP_STEPS.length

/** Sidebar caption under the segmented bar: what comes after the current step. */
export const NEXT_CAPTION = ['Next: add your equipment', 'Next: configure monitoring', 'Next: record readings', 'Next: Sentry analyzes', 'Setup complete']

/** Equipment details collected in step 2, kept until the asset is registered in step 3. */
export interface EquipmentDraft {
  name: string
  id: string
  manufacturer: string
  model: string
  serial: string
  location: string
  system: string
  type: string
  criticality: Criticality
}

export interface OnboardingRecord {
  /** Furthest step reached (2–5). Step 1 has no record: it is "no organization yet". */
  step: number
  draft?: EquipmentDraft
  assetId?: string
  /** "Go to Overview" was clicked: onboarding is over for this organization. */
  done?: boolean
}

export interface OnboardingState {
  /** Onboarding is showing (or will resume) for the current workspace. */
  active: boolean
  /** 1-based step the user has reached. */
  step: number
  record?: OnboardingRecord
  asset?: OrgAsset
}

const KEY = 'sentinel.onboarding.v1'
const listeners = new Set<() => void>()
const read = (): string => { try { return localStorage.getItem(KEY) ?? '{}' } catch { return '{}' } }
let memory: string | null = null // used only if storage is unavailable, so the flow still advances within a session
const snapshot = () => memory ?? read()
const parse = (raw: string): Record<string, OnboardingRecord> => { try { return JSON.parse(raw) ?? {} } catch { return {} } }
function write(scope: string, rec: OnboardingRecord | null) {
  const all = parse(snapshot())
  if (rec) all[scope] = rec; else delete all[scope]
  const raw = JSON.stringify(all)
  try { localStorage.setItem(KEY, raw); memory = null } catch { memory = raw }
  listeners.forEach(l => l())
}
const subscribe = (cb: () => void) => {
  listeners.add(cb)
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) cb() }
  window.addEventListener('storage', onStorage)
  return () => { listeners.delete(cb); window.removeEventListener('storage', onStorage) }
}

export interface ResolveInput { org: Pick<Organization, 'id'> | null; assets: { id: string }[]; record?: OnboardingRecord; demo?: boolean }

/** Pure: which step a workspace is on, from its data and its stored record. */
export function resolveOnboarding({ org, assets, record, demo }: ResolveInput): OnboardingState {
  if (demo) return { active: false, step: 0 }
  if (!org) return { active: true, step: 1 }
  if (record?.done) return { active: false, step: 0, record }
  if (!record) return assets.length ? { active: false, step: 0 } : { active: true, step: 2 }
  const asset = assets.find(a => a.id === record.assetId) as OrgAsset | undefined
  let step = Math.min(Math.max(record.step, 2), LAST_STEP)
  // Steps 4–5 need the registered asset; steps 3+ need the equipment details. Fall back to the last step that can render.
  if (step >= 4 && !asset) step = record.draft ? 3 : 2
  if (step === 3 && !record.draft && !asset) step = 2
  return { active: true, step, record, asset }
}

export interface Onboarding extends OnboardingState {
  /** Move to `step` (never backwards: the stored step is the furthest reached) and merge `patch` into the record. */
  advance: (step: number, patch?: Partial<OnboardingRecord>) => void
  /** Merge `patch` into the record without changing the step. */
  update: (patch: Partial<OnboardingRecord>) => void
  /** "Go to Overview": onboarding is complete and never shows again for this organization. */
  finish: () => void
}

export function useOnboarding(): Onboarding {
  const ws = useWorkspace()
  const raw = useSyncExternalStore(subscribe, snapshot, () => '{}')
  const scope = ws.org ? `${ws.user?.id ?? 'local'}:${ws.org.id}` : null
  const record = scope ? parse(raw)[scope] : undefined
  const state = useMemo(
    () => resolveOnboarding({ org: ws.org, assets: ws.assets, record, demo: ws.mode === 'demo' }),
    [ws.org, ws.assets, ws.mode, raw, scope], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const advance = useCallback((step: number, patch: Partial<OnboardingRecord> = {}) => {
    if (!scope) return
    const cur = parse(snapshot())[scope]
    write(scope, { ...cur, ...patch, step: Math.max(cur?.step ?? 2, step) })
  }, [scope])
  const update = useCallback((patch: Partial<OnboardingRecord>) => {
    if (!scope) return
    const cur = parse(snapshot())[scope]
    write(scope, { ...cur, ...patch, step: cur?.step ?? 2 })
  }, [scope])
  const finish = useCallback(() => {
    if (!scope) return
    const cur = parse(snapshot())[scope]
    write(scope, { ...cur, step: LAST_STEP, done: true })
  }, [scope])
  return { ...state, advance, update, finish }
}
