import type { Asset, AssetStatus, AssetType, ChangeEvent } from '../types'
const s = (name: string, state: string, trend: Asset['signals'][0]['trend'] = 'stable', change?: number) => ({ name, state, trend, change })
export const featuredAssets: Asset[] = [
  { id: 'P-204', name: 'Primary Cooling Pump', type: 'Pump', system: 'Primary Cooling', location: 'Cooling Building / Bay 2', status: 'investigate', lastMaintenance: '41 days ago', primarySignal: 'Vibration', startedDaysAgo: 14,
    summary: 'Vibration has increased 47% over the last 14 days and is now outside its expected operating pattern.',
    signals: [s('Vibration', 'Elevated', 'increasing', 47), s('Motor current', 'Slightly elevated', 'increasing', 9), s('Temperature', 'Normal')] },
  { id: 'M-031', name: 'Turbine Auxiliary Motor', type: 'Motor', system: 'Turbine Auxiliary', location: 'Turbine Hall / Level 1', status: 'critical', lastMaintenance: '88 days ago', primarySignal: 'Temperature', startedDaysAgo: 3,
    summary: 'Winding temperature is 18% above its seasonal baseline and still rising. Prompt review recommended.',
    signals: [s('Temperature', 'Anomalous', 'increasing', 18), s('Vibration', 'Normal'), s('Motor current', 'Normal')] },
  { id: 'V-112', name: 'Secondary Loop Isolation Valve', type: 'Valve', system: 'Turbine Auxiliary', location: 'Turbine Hall / Level 2', status: 'investigate', lastMaintenance: '120 days ago', primarySignal: 'Response time', startedDaysAgo: 9,
    summary: 'Actuation response time has lengthened by 22% across the last nine days.',
    signals: [s('Response time', 'Elevated', 'increasing', 22), s('Pressure', 'Normal'), s('Temperature', 'Normal')] },
  { id: 'P-203', name: 'Primary Cooling Pump', type: 'Pump', system: 'Primary Cooling', location: 'Cooling Building / Bay 1', status: 'normal', lastMaintenance: '52 days ago', primarySignal: 'Vibration', signals: [s('Vibration', 'Normal')] },
  { id: 'P-205', name: 'Primary Cooling Pump', type: 'Pump', system: 'Primary Cooling', location: 'Cooling Building / Bay 3', status: 'normal', lastMaintenance: '47 days ago', primarySignal: 'Vibration', signals: [s('Vibration', 'Normal')] },
  { id: 'P-117', name: 'Water Treatment Feed Pump', type: 'Pump', system: 'Water Treatment', location: 'Treatment Annex', status: 'normal', lastMaintenance: '19 days ago', primarySignal: 'Pressure', signals: [s('Pressure', 'Normal')] },
  { id: 'M-042', name: 'Secondary Cooling Fan Motor', type: 'Motor', system: 'Secondary Cooling', location: 'Cooling Building / Roof', status: 'investigate', lastMaintenance: '63 days ago', primarySignal: 'Vibration', signals: [s('Vibration', 'Low confidence')] },
  { id: 'V-118', name: 'Secondary Cooling Control Valve', type: 'Valve', system: 'Secondary Cooling', location: 'Cooling Building / Bay 4', status: 'normal', lastMaintenance: '30 days ago', primarySignal: 'Response time', signals: [s('Response time', 'Normal')] },
  { id: 'G-014', name: 'Emergency Diesel Generator', type: 'Generator', system: 'Emergency Power', location: 'Power Building', status: 'normal', lastMaintenance: '12 days ago', primarySignal: 'Temperature', signals: [s('Temperature', 'Normal')] },
  { id: 'T-021', name: 'Auxiliary Turbine', type: 'Turbine', system: 'Turbine Auxiliary', location: 'Turbine Hall / Level 1', status: 'normal', lastMaintenance: '70 days ago', primarySignal: 'Vibration', signals: [s('Vibration', 'Normal')] },
]
export const systems = [
  { name: 'Primary Cooling', status: 'normal' }, { name: 'Secondary Cooling', status: 'normal' },
  { name: 'Emergency Power', status: 'normal' }, { name: 'Turbine Auxiliary', status: 'investigate' },
  { name: 'Water Treatment', status: 'normal' },
] as const
export const todayEvents: ChangeEvent[] = [
  { time: '08:32', assetId: 'P-204', text: 'Vibration deviation increased.' },
  { time: '07:48', assetId: 'V-112', text: 'Response behavior changed.' },
  { time: '06:51', assetId: 'M-031', text: 'Temperature anomaly detected.' },
]
/** Priority = severity + rate of change + duration + supporting signals, scaled by sensor confidence (0–1). */
export function priorityScore(a: Asset, confidence = 1) {
  const sev = a.status === 'critical' ? 60 : a.status === 'investigate' ? 20 : 0
  const rate = Math.min(a.signals[0]?.change ?? 0, 50) * 0.4
  const dur = Math.min(a.startedDaysAgo ?? 0, 14)
  const support = a.signals.filter(x => x.trend === 'increasing').length * 5
  return Math.round((sev + rate + dur + support) * confidence)
}
export const attentionAssets = () => assets.filter(a => a.summary && !a.background).sort((a, b) => priorityScore(b) - priorityScore(a))

// ---- Monitored fleet -------------------------------------------------------
// The named assets above are the engineering scenarios. The rest of the fleet is generated
// deterministically so facility totals (1,248 / 1,187 / 43 / 18) are counted, not hard-coded.
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
const TYPES: [AssetType, string, number][] = [['Pump', 'P', 0.35], ['Motor', 'M', 0.25], ['Valve', 'V', 0.25], ['Generator', 'G', 0.05], ['Turbine', 'T', 0.1]]
const SYS = ['Primary Cooling', 'Secondary Cooling', 'Emergency Power', 'Turbine Auxiliary', 'Water Treatment']
const SIG = ['Vibration', 'Temperature', 'Pressure', 'Motor current']
function buildFleet(): Asset[] {
  const rand = rng(2026), N = 1238
  const statuses: AssetStatus[] = [...Array(17).fill('critical'), ...Array(40).fill('investigate'), ...Array(N - 57).fill('normal')]
  for (let i = N - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [statuses[i], statuses[j]] = [statuses[j], statuses[i]] }
  const counters: Record<string, number> = {}
  return statuses.map(status => {
    let r = rand(), pick = TYPES[0]
    for (const t of TYPES) { if (r < t[2]) { pick = t; break } r -= t[2] }
    const [type, pre] = pick, n = (counters[pre] = (counters[pre] ?? 299) + 1)
    const system = SYS[Math.floor(rand() * SYS.length)], primary = SIG[Math.floor(rand() * SIG.length)]
    const days = status === 'critical' ? 1 + Math.floor(rand() * 2) : 3 + Math.floor(rand() * 10)
    const change = status === 'critical' ? 18 + Math.floor(rand() * 8) : 16 + Math.floor(rand() * 20)
    const a: Asset = { id: `${pre}-${n}`, name: `${system} ${type}`, type, system, location: `${system.split(' ')[0]} Building / Bay ${1 + Math.floor(rand() * 8)}`, status, lastMaintenance: `${10 + Math.floor(rand() * 110)} days ago`, primarySignal: primary, background: true, signals: [s(primary, 'Normal')] }
    if (status !== 'normal') {
      a.startedDaysAgo = days
      a.summary = `${primary} has increased ${change}% over the last ${days} day${days > 1 ? 's' : ''} and is outside its expected operating pattern.${status === 'critical' ? ' Prompt review recommended.' : ''}`
      a.signals = [s(primary, status === 'critical' ? 'Anomalous' : 'Elevated', 'increasing', change), s(SIG[(SIG.indexOf(primary) + 1) % 4], 'Normal')]
    }
    return a
  })
}
export const assets: Asset[] = [...featuredAssets, ...buildFleet()]
export const facilitySummary = {
  monitored: assets.length,
  normal: assets.filter(a => a.status === 'normal').length,
  investigate: assets.filter(a => a.status === 'investigate').length,
  critical: assets.filter(a => a.status === 'critical').length,
}
